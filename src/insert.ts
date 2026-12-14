// Pure helpers behind the editor commands. DOM-free and editor-free: main.ts reads the
// document text and selection, these functions decide, and main.ts applies the result.
//
// The scanner checks several interpretations of HTML blocks and indentation.
// An embed counts only when every reading finds it (see READINGS).

/** Callout header plus one empty quoted line, ready for the first embed. */
export function galleryScaffold(type: string): string {
	return `> [!${type}]\n> `;
}

/** Obsidian's accepted image-embed formats. */
const IMAGE_EXT = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;

/** True when a wiki embed target names an image file, after dropping any `|display`
 *  and `#anchor` suffix. Notes, PDFs and extensionless targets are not images. */
export function isImageTarget(target: string): boolean {
	const path = target.split(/[|#]/)[0] ?? "";
	return IMAGE_EXT.test(path.trim());
}

/** Markdown destinations: an image file, a `data:image/` URI, or a URL whose last path
 *  segment has no extension. Relative extensionless paths are notes. */
function isImageDestination(destination: string): boolean {
	if (/^data:image\//i.test(destination)) return true;
	const path = destination.split(/[?#]/)[0] ?? "";
	const url = /^[a-z][a-z0-9+.-]*:\/\/[^/]*(.*)$/i.exec(path);
	if (url) {
		const segment = (url[1] ?? "").split("/").pop() ?? "";
		if (!segment.includes(".")) return true;
	}
	return isImageTarget(path);
}

/** One embed the scanner found, with offsets into the scanned text. */
interface EmbedSpan {
	start: number;
	end: number;
	text: string;
	eligible: boolean;
}

interface Line {
	start: number;
	/** Content end, before any `\r\n` or `\n`. */
	end: number;
	text: string;
}

function splitLines(doc: string): Line[] {
	const lines: Line[] = [];
	let start = 0;
	for (;;) {
		const nl = doc.indexOf("\n", start);
		const rawEnd = nl === -1 ? doc.length : nl;
		const end = rawEnd > start && doc[rawEnd - 1] === "\r" ? rawEnd - 1 : rawEnd;
		lines.push({ start, end, text: doc.slice(start, end) });
		if (nl === -1) return lines;
		start = nl + 1;
	}
}

const isBlank = (text: string): boolean => text.trim() === "";

const LIST_MARKER = /^ {0,3}(?:[-+*]|(\d{1,9})[.)])(?: +|$)/;
const QUOTE_MARKER = /^ {0,3}> ?/;
const REFERENCE_LABEL_ONLY = /^ {0,3}\[(?:\\.|[^[\]\\])+\]:[ \t]*$/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const DIVIDER = /^ {0,3}(?:(?:=+|-+)[ \t]*|(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;

/** A list contributes its content indent, a quote requires another marker. */
type Container = number | ">";

function containerPrefix(text: string, parent: Container[] = []) {
	const continuation = parent.length ? blockContent(text, parent) : null;
	let rest = continuation ?? text;
	const owner: Container[] = continuation === null ? [] : [...parent];
	let depth = owner.filter((part) => part === ">").length;
	// Quotes after a list marker on this line open on this line.
	let continued: number | null = null;
	for (;;) {
		const quote = QUOTE_MARKER.exec(rest);
		if (quote) {
			depth++;
			owner.push(">");
			rest = rest.slice(quote[0].length);
			continue;
		}
		const list = LIST_MARKER.exec(rest);
		if (list) {
			continued ??= depth;
			// Combine adjacent indents so blank lines cost nothing per nested list.
			const indent = owner.at(-1);
			if (typeof indent === "number") owner[owner.length - 1] = indent + list[0].length;
			else owner.push(list[0].length);
			rest = rest.slice(list[0].length);
			continue;
		}
		return { depth, rest, owner, continued: continued ?? depth };
	}
}

/** A list may consume part of a tab. Count from column zero through quote
 *  markers, keeping the original line for source offsets. */
function expandListIndent(text: string): string {
	const prefix = /^[ >\t]*\t/.exec(text)?.[0];
	if (!prefix) return text;
	let expanded = "";
	for (const c of prefix) expanded += c === "\t" ? " ".repeat(4 - expanded.length % 4) : c;
	return expanded + text.slice(prefix.length);
}

/** A block ends when its enclosing list item or quote ends. Blank lines within
 *  a list need no indentation. A quote still needs its marker. */
function blockContent(text: string, owner: Container[]): string | null {
	let rest = text;
	for (const part of owner) {
		if (part === ">") {
			const quote = QUOTE_MARKER.exec(rest);
			if (!quote) return null;
			rest = rest.slice(quote[0].length);
		} else {
			if (!isBlank(rest.slice(0, part))) return null;
			rest = rest.slice(part);
		}
	}
	return rest;
}

function quoteDepth(text: string): number {
	let depth = 0;
	let rest = text;
	let quote: RegExpExecArray | null;
	while ((quote = QUOTE_MARKER.exec(rest))) {
		depth++;
		rest = rest.slice(quote[0].length);
	}
	return depth;
}

/** Strip up to `depth` quote markers; null when the line has fewer. */
function stripQuotes(text: string, depth: number): string | null {
	let rest = text;
	for (let i = 0; i < depth; i++) {
		const quote = QUOTE_MARKER.exec(rest);
		if (!quote) return null;
		rest = rest.slice(quote[0].length);
	}
	return rest;
}

const isQuoteLine = (text: string): boolean => QUOTE_MARKER.test(text);

/** An angle-bracket destination on its own line looks like HTML. Only keep it
 *  in the paragraph when a reference label precedes it and a title follows. */
function referenceDestinationLine(lines: Line[], n: number, rest: string): boolean {
	// A bare tag can still open an HTML block. The non-HTML reading checks the reference.
	if (/^ {0,3}<\/?[a-z][a-z0-9-]*[ \t]*\/?>/i.test(rest)) return false;
	const destination = /^ {0,3}<[^<>]*>(.*)$/.exec(rest);
	if (!destination || !REFERENCE_LABEL_ONLY.test(containerPrefix(lines[n - 1]?.text ?? "").rest)) return false;
	const suffix = destination[1] ?? "";
	return isBlank(suffix)
		? /^[ \t]*["'(]/.test(containerPrefix(lines[n + 1]?.text ?? "").rest)
		: /^[ \t]+["'(]/.test(suffix);
}

/** How a view closes single-dollar math. Reading view takes the first valid closer in
 *  the paragraph. Live Preview tries only the next unescaped dollar on the same line. */
type InlineMath = "paragraph" | "line";

/** One way to read Markdown the scanner cannot settle on its own. */
interface Reading {
	/** A line starting with `<` opens an HTML block (else it may be an autolink or text). */
	html: boolean;
	/** Indentation and possible list markers can continue the previous paragraph. */
	lazyIndent: boolean;
	math: InlineMath;
}

/** Where single-dollar math may start and end inside a chunk, chunk-relative.
 *  `starts` holds each line's content start after its container markers: a closer
 *  there follows a line break. Math never reaches past an offset in `stops`. */
interface MathBounds {
	starts: Set<number>;
	stops: Set<number>;
}

/** Offsets of the pipes that separate table cells. A backslash escapes a pipe. */
function cellPipes(text: string): number[] {
	const pipes: number[] = [];
	for (let k = 0; k < text.length; k++) {
		if (text[k] === "\\") k++;
		else if (text[k] === "|") pipes.push(k);
	}
	return pipes;
}

/** A table row has a cell pipe after its first character. A lone leading pipe
 *  ends the table in Reading view. */
function tableRow(rest: string): number[] | null {
	const pipes = cellPipes(rest);
	const first = rest.search(/\S/);
	return pipes.some((k) => k > first) ? pipes : null;
}

/** Source offset of the content in `rest`. A tab the container prefix consumes in part
 *  counts as prefix, so a closer right after it starts the line's content. */
function contentStart(text: string, structure: string, rest: string): number {
	const width = structure.length - rest.length;
	if (structure === text) return width;
	let column = 0;
	for (let k = 0; k < text.length; k++) {
		if (column >= width) return k;
		column += text[k] === "\t" ? 4 - (column % 4) : 1;
	}
	return text.length;
}

/** A callout title is the first line of a quote. Obsidian parses it apart from the body.
 *  An optional fold marker, then a space, a tab or the line end follows the type. */
const CALLOUT_TITLE = /^\[![^\]\n]+\][+-]?(?=[ \t]|$)/;

const TABLE_DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/** Every combination of the ambiguous choices. */
const READINGS: Reading[] = [true, false].flatMap((html) =>
	[false, true].flatMap((lazyIndent) =>
		(["paragraph", "line"] as const).map((math) => ({ html, lazyIndent, math }))
	)
);

/** Scan each chunk of prose before deciding whether the next line opens a block.
 *  A fence or HTML tag inside an open comment is just part of the comment. */
function scanReading(doc: string, lines: Line[], reading: Reading): EmbedSpan[] {
	const spans: EmbedSpan[] = [];
	let region: string | null = null;
	let start: number | null = null;
	let paragraphDepth = 0;
	const commentBlocks = new Map<number, { line: number; depth: number }>();
	const referenceStarts = new Set<number>();
	// Absolute offsets, turned into chunk-relative MathBounds on flush.
	const mathStarts: number[] = [];
	const mathStops: number[] = [];
	// A table needs its header as the first line of a paragraph, then a delimiter row.
	let header: { line: number; lead: boolean; pipes: number[] } | null = null;
	// Whether the table's rows start with a pipe, or null outside a table. In both views
	// a delimiter or row whose leading pipe differs from the header's ends the table.
	let tableLead: boolean | null = null;

	// Only the inline scanner can tell whether a line-leading <!-- is literal
	// code. Once accepted, a block comment cannot take lazy continuation lines.
	function blockEnd(offset: number, before: number, inLabel: boolean): number | null {
		const block = commentBlocks.get(offset);
		if (!block) return null;
		for (let n = block.line; n < before; n++) {
			const line = lines[n];
			if (!line) break;
			if (n > block.line && stripQuotes(line.text, block.depth) === null) {
				// A label cannot use a closer outside the comment's quote.
				if (inLabel) return -1;
				paragraphDepth = quoteDepth(line.text);
				return line.start;
			}
			const close = line.text.indexOf("-->", n === block.line ? offset + 4 - line.start : 0);
			if (close !== -1) {
				if (!inLabel) {
					// The next paragraph can begin on the closing line itself.
					const next = isBlank(line.text.slice(close + 3)) ? lines[n + 1] : line;
					paragraphDepth = quoteDepth(next?.text ?? "");
				}
				return line.start + close + 3;
			}
		}
		if (!inLabel) paragraphDepth = block.depth;
		return -1;
	}

	function flush(before: number): void {
		if (start === null) return;
		const base = start;
		const chunk = doc.slice(base, lines[before - 1]?.end ?? base);
		const bounds: MathBounds = {
			starts: new Set(mathStarts.map((n) => n - base)),
			stops: new Set(mathStops.map((n) => n - base)),
		};
		region = scanChunk(chunk, base, region, spans, referenceStarts, bounds, reading.math, (open, inLabel) => {
			const end = blockEnd(base + open, before, inLabel);
			if (end !== null) return end === -1 ? -1 : end - base;
			const close = chunk.indexOf("-->", open + 4);
			return close === -1 ? -1 : close + 3;
		});
		commentBlocks.clear();
		referenceStarts.clear();
		mathStarts.length = 0;
		mathStops.length = 0;
		header = null;
		tableLead = null;
		start = null;
	}

	let block: { owner: Container[]; close: RegExp } | null = null;
	let listOwner: Container[] = [];
	let html = false;
	// Quote depth of the last line that went through containerPrefix, and its index.
	let parsedLine = -1;
	let parsedDepth = 0;
	let i = 0;
	if (lines[0]?.text.trimEnd() === "---") {
		const close = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l.text));
		i = close === -1 ? lines.length : close + 1;
	}
	for (; i < lines.length; i++) {
		const text = lines[i]?.text ?? "";
		const structure = listOwner.length ? expandListIndent(text) : text;
		if (block) {
			const rest = blockContent(structure, block.owner);
			if (rest !== null) {
				if (block.close.test(rest)) block = null;
				continue;
			}
			block = null;
		}
		if (html) {
			if (isBlank(text)) html = false;
			continue;
		}
		const quotes = quoteDepth(structure);
		const content = stripQuotes(structure, quotes) ?? structure;
		const continues = reading.lazyIndent && start !== null;
		const marker = LIST_MARKER.exec(content);
		// Empty items and ordered markers other than 1 cannot interrupt prose.
		// Keep the marker when testing for blank lines, headings and other blocks.
		const literalMarker = continues && quotes <= paragraphDepth && marker &&
			((marker[1] !== undefined && Number(marker[1]) !== 1) || isBlank(content.slice(marker[0].length)));
		const { depth, rest, owner, continued } = literalMarker
			? { depth: quotes, rest: content, owner: [], continued: quotes }
			: containerPrefix(structure, listOwner);
		// A list indent hides the previous line's quote markers from quoteDepth.
		const previousDepth = Math.max(
			quoteDepth(lines[i - 1]?.text ?? ""),
			parsedLine === i - 1 ? parsedDepth : 0
		);
		parsedLine = i;
		parsedDepth = depth;
		listOwner = owner.length > depth ? owner : [];
		const blank = isBlank(rest);
		const heading = HEADING.test(rest);
		const divider = DIVIDER.test(rest);
		const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(rest);
		const run = open?.[1];
		const opensFence = run && !(run[0] === "`" && (open?.[2] ?? "").includes("`"));
		const indented = /^(?: {4}|\t| {0,3}\t)/.test(content) && !continues;
		const rawTag = /^ {0,3}<(pre|script|style|textarea)(?=[ \t>]|$)/i.exec(rest)?.[1];
		const opensHtml = reading.html && /^ {0,3}(?!<!--)<[A-Za-z/!?]/.test(content) &&
			!(start !== null && referenceDestinationLine(lines, i, rest));
		// A deeper quote starts a block. Fewer markers can still be lazy continuation
		// lines of the same paragraph, including its code spans and link labels.
		const list = marker && !reading.lazyIndent;
		const startsBlock = opensFence || indented || rawTag || opensHtml;
		if (blank || heading || divider || startsBlock || depth > paragraphDepth || list) {
			flush(i);
		}
		// After a block boundary a comment requires its enclosing quote markers.
		// A deeper marker inside the comment does not change the owner.
		if (start === null && region === "-->" && depth < paragraphDepth) region = null;
		if (blank || divider) continue;
		if (start === null && region === "-->") {
			const close = text.indexOf("-->");
			if (close === -1) continue;
			region = null;
			if (isBlank(text.slice(close + 3))) continue;
			paragraphDepth = depth;
			start = (lines[i]?.start ?? 0) + close + 3;
			continue;
		}
		if (startsBlock && !region) {
			if (opensFence) {
				block = { owner, close: new RegExp(`^ {0,3}${run[0]}{${run.length},}\\s*$`) };
			} else if (rawTag) {
				const close = new RegExp(`</${rawTag}[ \\t]*>`, "i");
				if (!close.test(rest)) block = { owner, close };
			} else html = opensHtml;
			continue;
		}
		const offset = lines[i]?.start ?? 0;
		if (/^ {0,3}<!--/.test(rest)) {
			commentBlocks.set(offset + text.indexOf("<!--"), { line: i, depth });
		}
		if (/^ {0,3}\[/.test(rest)) referenceStarts.add(offset + text.indexOf("["));
		mathStarts.push(offset + contentStart(text, structure, rest));
		// Only this reading keeps a list item in the paragraph. It ends the paragraph in both views.
		if (start !== null && marker && !literalMarker) mathStops.push(offset);
		// Tabs widen the prefix in `structure`, so count cell pipes from the line end.
		const cells = offset + text.length - rest.length;
		const row = tableRow(rest);
		const lead = rest.startsWith("|");
		if (tableLead !== null) {
			// A line that is no row ends the table and starts a paragraph.
			mathStops.push(offset);
			if (row && lead === tableLead) for (const k of row) mathStops.push(cells + k);
			else tableLead = null;
		} else if (header && header.line === i - 1 && header.lead === lead &&
			TABLE_DELIMITER.test(rest) && rest.includes("|")) {
			tableLead = lead;
			for (const pipe of header.pipes) mathStops.push(pipe);
			mathStops.push(offset);
		}
		// Live Preview draws tables only outside quotes and lists. A callout is drawn
		// like Reading view, but the scanner cannot tell it from a plain quote.
		header = start === null && row && (reading.math === "paragraph" || owner.length === 0)
			? { line: i, lead, pipes: row.map((k) => cells + k) }
			: null;
		const title = start === null && depth > Math.min(continued, previousDepth) && CALLOUT_TITLE.test(rest);
		if (start === null) paragraphDepth = depth;
		start ??= offset;
		if (heading || title) flush(i + 1);
	}
	flush(lines.length);
	return spans;
}

const ASCII_PUNCT = /[!-/:-@[-`{-~]/;

/** Chunk-relative end, or -1. Label lookahead leaves paragraph state untouched. */
type CommentEnd = (open: number, inLabel: boolean) => number;

/** Brackets in comments or code cannot close a label. Remember nested matches
 *  and misses so a run of unmatched brackets scans the chunk only once. */
function labelEnd(
	s: string,
	open: number,
	ends: Map<number, number>,
	code: Map<number, number>,
	commentEnd: CommentEnd
): number {
	const known = ends.get(open);
	if (known !== undefined) return known;
	const stack: number[] = [];
	for (let j = open; j < s.length; j++) {
		const c = s[j];
		if (c === "\\" && ASCII_PUNCT.test(s[j + 1] ?? "")) j++;
		else if (c === "`") j = (code.get(j) ?? j + 1) - 1;
		else if (s.startsWith("<!--", j)) {
			const end = commentEnd(j, true);
			if (end === -1) break;
			j = end - 1;
		} else if (c === "[") stack.push(j);
		else if (c === "]") {
			const start = stack.pop();
			if (!stack.length) return j + 1;
			if (start !== undefined) ends.set(start, j + 1);
		}
	}
	for (const start of stack) ends.set(start, -1);
	return -1;
}

const isSpace = (c: string | undefined): boolean =>
	c === " " || c === "\t" || c === "\n" || c === "\r";

/** Inline `(destination "title")` or reference `: destination "title"`. A title may
 *  span lines of the chunk, which holds no blank line. */
function parseDestination(
	s: string,
	open: number,
	failedTitles: Map<string, number>
): { end: number; destination: string } | null {
	const reference = s[open] === ":";
	let j = open + 1;
	function skipSpace(): boolean {
		let continuation = false;
		while (isSpace(s[j]) || (reference && continuation && s[j] === ">")) {
			if (s[j] === "\n") continuation = true;
			j++;
		}
		return continuation;
	}
	skipSpace();
	let destination: string;
	if (s[j] === "<") {
		const close = s.slice(j + 1).search(/[<>\n]/);
		if (close === -1 || s[j + 1 + close] !== ">") return null;
		destination = s.slice(j + 1, j + 1 + close);
		j += close + 2;
	} else {
		const start = j;
		let depth = 0;
		for (; j < s.length; j++) {
			const c = s[j] ?? "";
			if (c === "\\" && ASCII_PUNCT.test(s[j + 1] ?? "")) j++;
			else if (c <= " ") break;
			else if (c === "(") depth++;
			else if (c === ")" && depth-- === 0) break;
		}
		if (depth > 0) return null;
		destination = s.slice(start, j);
	}
	const end = j;
	const nextLine = skipSpace();
	const quote = s[j];
	if (j > end && (quote === '"' || quote === "'" || quote === "(")) {
		const closer = quote === "(" ? ")" : quote;
		// The same closer can fail the inline suffix and still end a definition.
		const key = reference ? ":" + closer : closer;
		if (j < (failedTitles.get(key) ?? 0)) return null;
		for (j++; j < s.length && s[j] !== closer; j++) {
			if (s[j] === "\\") j++;
		}
		const close = j;
		j++;
		if (reference) {
			while (s[j] === " " || s[j] === "\t") j++;
			if (j === s.length || s[j] === "\n" || s[j] === "\r") return { end: j, destination };
		} else {
			skipSpace();
			if (s[j] === ")") return { end: j + 1, destination };
		}
		failedTitles.set(key, close);
		return null;
	}
	// A titleless definition must end on the destination line. Otherwise the
	// apparent destination may contain an inline opener, such as a backtick.
	if (reference) return nextLine || j === s.length ? { end, destination } : null;
	return s[j] === ")" ? { end: j + 1, destination } : null;
}

/** Each run skips to the next equally long run, or just past itself.
 *  Work backwards so unmatched lengths never rescan the rest of the chunk. */
function codeSpanEnds(s: string): Map<number, number> {
	const ends = new Map<number, number>();
	if (!s.includes("`")) return ends;
	const next = new Map<number, number>();
	for (let i = s.length; i > 0;) {
		if (s[--i] !== "`") continue;
		const end = i + 1;
		while (s[i - 1] === "`") i--;
		const length = end - i;
		ends.set(i, next.get(length) ?? end);
		// A backslash can escape the first backtick of the opening run.
		if (length > 1 && s[i - 1] === "\\") ends.set(i + 1, next.get(length - 1) ?? end);
		next.set(length, end);
	}
	return ends;
}

/** Only line-leading math can span lines. In prose, an unmatched dollar pair is literal. */
function opensMath(s: string, i: number): boolean {
	const close = s.indexOf("$$", i + 2);
	if (close !== -1 && !s.slice(i + 2, close).includes("\n")) return true;
	return isBlank(containerPrefix(s.slice(lineStart(s, i), i)).rest);
}

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= "0" && c <= "9";

/** A dollar closes math before a non-digit, and after a character other than a space
 *  or at the start of a line's content. Container markers do not count as spaces. */
const validCloser = (s: string, j: number, bounds: MathBounds): boolean =>
	(bounds.starts.has(j) || !isSpace(s[j - 1])) && !isDigit(s[j + 1]);

/** For each offset, the first dollar at or after it that can close Reading view math:
 *  valid, after an even run of backslashes, and with no stop in between. -1 when there
 *  is none. Built backwards in one pass, so openers without a closer never rescan. */
function paragraphClosers(s: string, bounds: MathBounds): Int32Array {
	const next = new Int32Array(s.length + 1).fill(-1);
	for (let j = s.length - 1; j >= 0; j--) {
		let closer = bounds.stops.has(j + 1) ? -1 : next[j + 1] ?? -1;
		if (s[j] === "$" && validCloser(s, j, bounds)) {
			let slashes = 0;
			while (s[j - 1 - slashes] === "\\") slashes++;
			if (slashes % 2 === 0) closer = j;
		}
		next[j] = closer;
	}
	return next;
}

/** End of the single-dollar math opened at `i`, or null when the dollar is text. An
 *  opener needs a following character that is neither a space nor another dollar. A
 *  line break counts as neither. */
function inlineMathEnd(
	s: string,
	i: number,
	math: InlineMath,
	bounds: MathBounds,
	closers: () => Int32Array
): number | null {
	const next = s[i + 1];
	if (next === undefined || next === "$" || next === " " || next === "\t") return null;
	if (bounds.stops.has(i + 1)) return null;
	if (math === "paragraph") {
		// s[i + 1] is no dollar, so the first closer from there starts at i + 2.
		const close = closers()[i + 1] ?? -1;
		return close === -1 ? null : close + 1;
	}
	for (let j = i + 2; j < s.length && s[j] !== "\n" && !bounds.stops.has(j); j++) {
		if (s[j] !== "$" || s[j - 1] === "\\") continue;
		return validCloser(s, j, bounds) ? j + 1 : null;
	}
	return null;
}

/** End of an autolink such as `<https://x>` or `<a@b.c>` at `i`, or null. Its text is
 *  literal, so a dollar inside it opens no math. Only URI forms that both views link
 *  count: other schemes and URIs without `//` can still hold math. Live Preview reads
 *  a dollar right after the bracket as math, so an email starting with one is no link. */
function autolinkEnd(s: string, i: number): number | null {
	AUTOLINK.lastIndex = i;
	return AUTOLINK.exec(s) ? AUTOLINK.lastIndex : null;
}

const AUTOLINK = new RegExp(
	"<(?:(?:https?|ftp|file)://[^\\x00-\\x20<>]*|" +
		"(?!\\$)[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?" +
		"(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*)>",
	"iy"
);

/** Return the closing delimiter of any comment or math region still open at chunk end. */
function scanChunk(
	s: string,
	base: number,
	region: string | null,
	out: EmbedSpan[],
	referenceStarts: Set<number>,
	bounds: MathBounds,
	math: InlineMath,
	commentEnd: CommentEnd
): string | null {
	const failedTitles = new Map<string, number>();
	const labels = new Map<number, number>();
	const code = codeSpanEnds(s);
	let closers: Int32Array | null = null;
	let i = 0;
	while (i < s.length) {
		if (region) {
			const close = s.indexOf(region, i);
			if (close === -1) return region;
			i = close + region.length;
			region = null;
			continue;
		}
		const c = s[i];
		if (c === "\\") {
			i += ASCII_PUNCT.test(s[i + 1] ?? "") ? 2 : 1;
		} else if (c === "`") {
			i = code.get(i) ?? i + 1;
		} else if (s.startsWith("%%", i) || (s.startsWith("$$", i) && opensMath(s, i))) {
			region = s.slice(i, i + 2);
			i += 2;
		} else if (c === "$") {
			i = inlineMathEnd(s, i, math, bounds, () => (closers ??= paragraphClosers(s, bounds))) ?? i + 1;
		} else if (s.startsWith("<!--", i)) {
			const end = commentEnd(i, false);
			if (end === -1) return "-->";
			i = end;
		} else if (c === "<") {
			i = autolinkEnd(s, i) ?? i + 1;
		} else if (s.startsWith("![", i)) {
			const wiki = /^!\[\[([^\][\n]*)\]\]/.exec(s.slice(i));
			if (wiki) {
				const end = i + wiki[0].length;
				const eligible = isImageTarget(wiki[1] ?? "");
				out.push({ start: base + i, end: base + end, text: wiki[0], eligible });
				i = end;
				continue;
			}
			const label = labelEnd(s, i + 1, labels, code, commentEnd);
			if (label === -1) {
				i++;
				continue;
			}
			const dest = s[label] === "(" ? parseDestination(s, label, failedTitles) : null;
			if (dest) {
				out.push({
					start: base + i,
					end: base + dest.end,
					text: s.slice(i, dest.end),
					eligible: isImageDestination(dest.destination),
				});
				i = dest.end;
			} else {
				i = label; // Not an image we understand: skip its label as a whole.
			}
		} else if (c === "[") {
			// Link labels (and wiki links) enclose whatever is inside them.
			const label = labelEnd(s, i, labels, code, commentEnd);
			if (label === -1) {
				i++;
				continue;
			}
			const reference = s[label] === ":" && referenceStarts.has(base + i);
			const dest = reference || s[label] === "(" ? parseDestination(s, label, failedTitles) : null;
			i = dest?.end ?? label;
		} else {
			i++;
		}
	}
	return region;
}

/** All embeds of `doc`. A span is eligible only when every reading finds it eligible.
 *  The math readings differ only when the document has a dollar. */
function scanDocument(doc: string): { lines: Line[]; spans: EmbedSpan[] } {
	const lines = splitLines(doc);
	const readings = doc.includes("$") ? READINGS : READINGS.filter((r) => r.math === "paragraph");
	const [spans = [], ...others] = readings.map((reading) => scanReading(doc, lines, reading));
	const key = (span: EmbedSpan): string => `${span.start}:${span.end}`;
	const agreed = others.map((list) => new Set(list.filter((s) => s.eligible).map(key)));
	for (const span of spans) span.eligible &&= agreed.every((set) => set.has(key(span)));
	return { lines, spans };
}

/** Image embeds found in `text`, verbatim and in order: the whole-text case of the
 *  selection scanner. Embeds in code, comments or link labels are skipped. */
export function extractImageEmbeds(text: string): string[] {
	return scanDocument(text)
		.spans.filter((span) => span.eligible)
		.map((span) => span.text);
}

/** A gallery callout of `type` with one quoted line per embed. */
export function buildGalleryCallout(embeds: string[], type: string, eol = "\n"): string {
	return [`> [!${type}]`, ...embeds.map((embed) => `> ${embed}`)].join(eol);
}

/** The first line ending in `text`, `\n` when there is none. */
export function detectLineEnding(text: string): "\r\n" | "\n" {
	const nl = text.indexOf("\n");
	return nl > 0 && text[nl - 1] === "\r" ? "\r\n" : "\n";
}

/** Offset of an editor position (0-based line, column without `\r`), or null when the
 *  position does not exist in `doc`. */
export function positionToOffset(doc: string, line: number, ch: number): number | null {
	const target = splitLines(doc)[line];
	if (!target || ch < 0 || target.start + ch > target.end) return null;
	return target.start + ch;
}

/** Editor position of an offset. An offset between `\r` and `\n` maps to the line end. */
export function offsetToPosition(doc: string, offset: number): { line: number; ch: number } {
	const lines = splitLines(doc);
	let line = 0;
	while (line + 1 < lines.length && (lines[line + 1]?.start ?? 0) <= offset) line++;
	const current = lines[line] ?? { start: 0, end: 0 };
	return { line, ch: Math.min(offset, current.end) - current.start };
}

export type SelectionKind = "images" | "mixed" | "none";

export interface SelectionClass {
	/** `images`: whole lines with one eligible embed each, safe to convert in place.
	 *  `mixed`: intact eligible embeds among other content, only for copying.
	 *  `none`: no intact eligible embed. */
	kind: SelectionKind;
	/** Eligible embeds fully inside the selection, verbatim and in order. */
	embeds: string[];
}

/** Classifies the selection `[from, to)` of `doc` (either order) by scanning the whole
 *  document, so fences, code spans and links outside the selection still count. */
export function classifySelection(doc: string, from: number, to: number): SelectionClass {
	if (from > to) [from, to] = [to, from];
	if (from < 0 || to > doc.length) return { kind: "none", embeds: [] };
	const { lines, spans } = scanDocument(doc);
	const inside = spans.filter((span) => span.eligible && span.start >= from && span.end <= to);
	const embeds = inside.map((span) => span.text);
	if (embeds.length === 0) return { kind: "none", embeds };
	return { kind: isWholeImageLines(doc, from, to, lines, inside) ? "images" : "mixed", embeds };
}

function isWholeImageLines(
	doc: string,
	from: number,
	to: number,
	lines: Line[],
	inside: EmbedSpan[]
): boolean {
	if (from > 0 && doc[from - 1] !== "\n") return false;
	const consumedNewline = doc[to - 1] === "\n";
	const atLineEnd = to === doc.length || doc.startsWith("\n", to) || doc.startsWith("\r\n", to);
	if (!consumedNewline && !atLineEnd) return false;
	let inList = false;
	let cursor = 0;
	for (const line of lines) {
		if (line.start >= to) break;
		if (line.end > to) return false; // Guard: never accept a partly selected line.
		if (isBlank(line.text)) {
			inList = false;
			continue;
		}
		// An indented or list line before the selection can own the rest of the paragraph.
		if (line.start < from) {
			const text = line.text;
			inList ||= /^\s/.test(text) || LIST_MARKER.test(stripQuotes(text, quoteDepth(text)) ?? text);
			continue;
		}
		// Spans are ordered. Only whitespace may follow the one embed on this line.
		const span = inside[cursor++];
		if (inList || !span || span.start !== line.start || span.end > line.end) return false;
		if (!isBlank(doc.slice(span.end, line.end))) return false;
	}
	return cursor === inside.length;
}

/** A replacement of `[from, to)` in the document. */
export interface TextEdit {
	from: number;
	to: number;
	text: string;
}

/** The edit that turns an `images` selection into a gallery callout of `type`, or null
 *  for any other selection. The callout replaces exactly the selection. A boundary
 *  newline, selected or not, ends the callout once, and a blank line separates it from
 *  nonblank following content (and from a quote right above it). */
export function buildSelectionReplacement(
	doc: string,
	from: number,
	to: number,
	type: string
): TextEdit | null {
	if (from > to) [from, to] = [to, from];
	const selection = classifySelection(doc, from, to);
	if (selection.kind !== "images") return null;
	const selected = doc.slice(from, to);
	const after = doc.slice(to);
	const sample = selected.includes("\n") ? selected : after.includes("\n") ? after : doc;
	const eol = detectLineEnding(sample);
	let text = buildGalleryCallout(selection.embeds, type, eol);
	let following: string | null;
	if (doc[to - 1] === "\n") {
		text += eol;
		following = to < doc.length ? lineAt(doc, to) : null;
	} else {
		const nl = doc.indexOf("\n", to);
		following = nl === -1 ? null : lineAt(doc, nl + 1);
	}
	if (following !== null && !isBlank(following)) text += eol;
	if (from > 0 && isQuoteLine(lineAt(doc, lineStart(doc, from - 1)))) text = eol + text;
	return { from, to, text };
}

function lineStart(doc: string, offset: number): number {
	return doc.lastIndexOf("\n", offset - 1) + 1;
}

/** Text of the line starting at `start`, without its line ending. */
function lineAt(doc: string, start: number): string {
	const nl = doc.indexOf("\n", start);
	return doc.slice(start, nl === -1 ? doc.length : nl).replace(/\r$/, "");
}

export interface ScaffoldPlan {
	/** Replacement for the whole cursor line. */
	text: string;
	/** Cursor line after the edit, relative to the original cursor line. */
	cursorLine: number;
	cursorCh: number;
}

/** Plans "Insert gallery" on the cursor line split into `prefix` and `suffix`. Both
 *  halves stay verbatim on their own lines, the scaffold goes between them, and a blank
 *  line separates it from following content: the suffix, or the next line when the
 *  suffix is empty (`followingLine` null at EOF). A quote line right above the scaffold
 *  (the prefix, else `previousLine`) also gets a blank line so the callout stays its
 *  own block. */
export function planScaffoldInsert(
	prefix: string,
	suffix: string,
	followingLine: string | null,
	type: string,
	options: { previousLine?: string | null; eol?: string } = {}
): ScaffoldPlan {
	const lines: string[] = [];
	if (prefix !== "") lines.push(prefix);
	const above = prefix !== "" ? prefix : options.previousLine;
	if (above != null && isQuoteLine(above)) lines.push("");
	const cursorLine = lines.length + 1;
	lines.push(`> [!${type}]`, "> ");
	if (suffix !== "") lines.push("", suffix);
	else if (followingLine !== null && !isBlank(followingLine)) lines.push("");
	return { text: lines.join(options.eol ?? "\n"), cursorLine, cursorCh: 2 };
}
