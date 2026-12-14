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
const HEADING = /^ {0,3}#{1,6}(?:[ \t]|$)/;
const DIVIDER = /^ {0,3}(?:(?:=+|-+)[ \t]*|(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;

/** Quote depth and the rest of the line after list and quote markers. */
function containerPrefix(text: string): { depth: number; rest: string } {
	let depth = 0;
	let rest = text;
	for (;;) {
		const quote = /^ {0,3}> ?/.exec(rest);
		if (quote) {
			depth++;
			rest = rest.slice(quote[0].length);
			continue;
		}
		const list = LIST_MARKER.exec(rest);
		if (list) {
			rest = rest.slice(list[0].length);
			continue;
		}
		return { depth, rest };
	}
}

function quoteDepth(text: string): number {
	let depth = 0;
	let rest = text;
	let quote: RegExpExecArray | null;
	while ((quote = /^ {0,3}> ?/.exec(rest))) {
		depth++;
		rest = rest.slice(quote[0].length);
	}
	return depth;
}

/** Strip up to `depth` quote markers; null when the line has fewer. */
function stripQuotes(text: string, depth: number): string | null {
	let rest = text;
	for (let i = 0; i < depth; i++) {
		const quote = /^ {0,3}> ?/.exec(rest);
		if (!quote) return null;
		rest = rest.slice(quote[0].length);
	}
	return rest;
}

const isQuoteLine = (text: string): boolean => /^ {0,3}>/.test(text);

/** One way to read block structure the scanner cannot settle on its own. */
interface Reading {
	/** A line starting with `<` opens an HTML block (else it may be an autolink or text). */
	html: boolean;
	/** Indentation and possible list markers can continue the previous paragraph. */
	lazyIndent: boolean;
}

/** Every combination of the ambiguous choices. */
const READINGS: Reading[] = [true, false].flatMap((html) =>
	[false, true].map((lazyIndent) => ({ html, lazyIndent }))
);

/** Scan each chunk of prose before deciding whether the next line opens a block.
 *  A fence or HTML tag inside an open comment is just part of the comment. */
function scanReading(doc: string, lines: Line[], reading: Reading): EmbedSpan[] {
	const spans: EmbedSpan[] = [];
	let region: string | null = null;
	let start: number | null = null;
	let paragraphDepth = 0;
	const commentBlocks = new Map<number, { line: number; depth: number }>();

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
		region = scanChunk(chunk, base, region, spans, (open, inLabel) => {
			const end = blockEnd(base + open, before, inLabel);
			if (end !== null) return end === -1 ? -1 : end - base;
			const close = chunk.indexOf("-->", open + 4);
			return close === -1 ? -1 : close + 3;
		});
		commentBlocks.clear();
		start = null;
	}

	let fence: { char: string; length: number; depth: number } | null = null;
	let html = false;
	let i = 0;
	if (lines[0]?.text.trimEnd() === "---") {
		const close = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l.text));
		i = close === -1 ? lines.length : close + 1;
	}
	for (; i < lines.length; i++) {
		const text = lines[i]?.text ?? "";
		if (fence) {
			const rest = stripQuotes(text, fence.depth);
			if (rest !== null && quoteDepth(text) >= fence.depth) {
				const close = /^ {0,3}(`+|~+)\s*$/.exec(rest);
				const run = close?.[1];
				if (run && run[0] === fence.char && run.length >= fence.length) fence = null;
				continue;
			}
			fence = null; // The enclosing quote ended, and the fence with it.
		}
		if (html) {
			if (isBlank(text)) html = false;
			continue;
		}
		const quotes = quoteDepth(text);
		const content = stripQuotes(text, quotes) ?? text;
		const continues = reading.lazyIndent && start !== null;
		const marker = LIST_MARKER.exec(content);
		// Empty items and ordered markers other than 1 cannot interrupt prose.
		// Keep the marker when testing for blank lines, headings and other blocks.
		const literalMarker = continues && quotes <= paragraphDepth && marker &&
			((marker[1] !== undefined && Number(marker[1]) !== 1) || isBlank(content.slice(marker[0].length)));
		const { depth, rest } = literalMarker ? { depth: quotes, rest: content } : containerPrefix(text);
		const blank = isBlank(rest);
		const heading = HEADING.test(rest);
		const divider = DIVIDER.test(rest);
		const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(rest);
		const run = open?.[1];
		const opensFence = run && !(run[0] === "`" && (open?.[2] ?? "").includes("`"));
		const indented = /^(?: {4}|\t| {0,3}\t)/.test(content) && !continues;
		const opensHtml = reading.html && /^ {0,3}(?!<!--)<[A-Za-z/!?]/.test(content);
		// A deeper quote starts a block. Fewer markers can still be lazy continuation
		// lines of the same paragraph, including its code spans and link labels.
		const list = marker && !reading.lazyIndent;
		const startsBlock = opensFence || indented || opensHtml;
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
		if (startsBlock) {
			if (opensFence) fence = { char: run[0] ?? "`", length: run.length, depth };
			else html = opensHtml;
			continue;
		}
		const offset = lines[i]?.start ?? 0;
		if (/^ {0,3}<!--/.test(rest)) {
			commentBlocks.set(offset + text.indexOf("<!--"), { line: i, depth });
		}
		if (start === null) paragraphDepth = depth;
		start ??= offset;
		if (heading) flush(i + 1);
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

/** A `(destination "title")` starting at `open`. Whitespace and the title may span lines
 *  of the chunk, which holds no blank line. */
function parseDestination(
	s: string,
	open: number,
	failedTitles: Map<string, number>
): { end: number; destination: string } | null {
	let j = open + 1;
	while (isSpace(s[j])) j++;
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
	const spaced = isSpace(s[j]);
	while (isSpace(s[j])) j++;
	const quote = s[j];
	if (spaced && (quote === '"' || quote === "'" || quote === "(")) {
		const closer = quote === "(" ? ")" : quote;
		// Later openers before the same unescaped closer or EOF share the failure.
		if (j < (failedTitles.get(closer) ?? 0)) return null;
		for (j++; j < s.length && s[j] !== closer; j++) {
			if (s[j] === "\\") j++;
		}
		const close = j;
		j++;
		while (isSpace(s[j])) j++;
		if (s[j] !== ")") {
			failedTitles.set(closer, close);
			return null;
		}
	}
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

/** Return the closing delimiter of any comment or math region still open at chunk end. */
function scanChunk(
	s: string,
	base: number,
	region: string | null,
	out: EmbedSpan[],
	commentEnd: CommentEnd
): string | null {
	const failedTitles = new Map<string, number>();
	const labels = new Map<number, number>();
	const code = codeSpanEnds(s);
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
		} else if (s.startsWith("<!--", i)) {
			const end = commentEnd(i, false);
			if (end === -1) return "-->";
			i = end;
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
			i = label;
			const dest = s[i] === "(" ? parseDestination(s, i, failedTitles) : null;
			if (dest) i = dest.end;
		} else {
			i++;
		}
	}
	return region;
}

/** All embeds of `doc`. A span is eligible only when every reading finds it eligible. */
function scanDocument(doc: string): { lines: Line[]; spans: EmbedSpan[] } {
	const lines = splitLines(doc);
	const [spans = [], ...others] = READINGS.map((reading) => scanReading(doc, lines, reading));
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
	for (const [n, line] of lines.entries()) {
		if (line.start < from) continue;
		if (line.start >= to) break;
		if (line.end > to) return false; // Guard: never accept a partly selected line.
		const own = inside.filter((span) => span.start >= line.start && span.end <= line.end);
		if (own.length === 0) {
			if (!isBlank(line.text)) return false;
			continue;
		}
		const span = own[0];
		if (own.length > 1 || !span) return false;
		// Leading whitespace may nest the line in a list item; trailing whitespace is fine.
		if (span.start !== line.start || !isBlank(doc.slice(span.end, line.end))) return false;
		if (inListParagraph(lines, n)) return false;
	}
	return true;
}

/** True when line `n` may continue a list item: an earlier line of its paragraph, back to
 *  the last blank line, is indented or starts with a list marker (after quote markers). */
function inListParagraph(lines: Line[], n: number): boolean {
	for (let k = n - 1; k >= 0; k--) {
		const text = lines[k]?.text ?? "";
		if (isBlank(text)) return false;
		if (/^\s/.test(text) || LIST_MARKER.test(stripQuotes(text, quoteDepth(text)) ?? text)) {
			return true;
		}
	}
	return false;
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
