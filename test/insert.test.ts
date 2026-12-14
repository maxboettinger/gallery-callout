import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	buildGalleryCallout,
	buildSelectionReplacement,
	classifySelection,
	detectLineEnding,
	extractImageEmbeds,
	galleryScaffold,
	isImageTarget,
	offsetToPosition,
	planScaffoldInsert,
	positionToOffset,
} from "../src/insert";

/** Offset of `[line, ch]` with a 0-based line, as the editor reports it. */
function at(doc: string, line: number, ch: number): number {
	const offset = positionToOffset(doc, line, ch);
	if (offset === null) throw new Error(`no position ${line}:${ch}`);
	return offset;
}

/** Offsets of the whole 0-based line `n`, without its line ending. */
function lineRange(doc: string, n: number): [number, number] {
	const text = doc.split("\n")[n]?.replace(/\r$/, "") ?? "";
	return [at(doc, n, 0), at(doc, n, text.length)];
}

function convert(doc: string, from: number, to: number, type = "gallery"): string | null {
	const edit = buildSelectionReplacement(doc, from, to, type);
	return edit ? doc.slice(0, edit.from) + edit.text + doc.slice(edit.to) : null;
}

/** Count indexed reads, search distances and trims across document and paragraph slices. */
function countedText(doc: string) {
	const counts = { reads: 0, searched: 0, trims: 0 };
	const wrap = (text: string): string => new Proxy(new String(text), {
		get(target, key): unknown {
			if (key === Symbol.toPrimitive) return () => text;
			if (key === "trim") return () => { counts.trims++; return text.trim(); };
			if (key === "slice") return (start: number, end?: number) => wrap(text.slice(start, end));
			if (key === "indexOf") return (needle: string, start = 0) => {
				const end = text.indexOf(needle, start);
				counts.searched += (end === -1 ? text.length : end) - start;
				return end;
			};
			if (typeof key === "string" && /^\d+$/.test(key)) counts.reads++;
			return Reflect.get(target, key);
		},
	}) as string;
	return { text: wrap(doc), counts };
}

describe("galleryScaffold", () => {
	it("is a callout header plus one empty quoted line", () => {
		expect(galleryScaffold("gallery")).toBe("> [!gallery]\n> ");
	});

	it("uses the given callout type", () => {
		expect(galleryScaffold("photo-gallery")).toBe("> [!photo-gallery]\n> ");
	});
});

describe("isImageTarget", () => {
	it("accepts image extensions in any case", () => {
		expect(isImageTarget("photo.png")).toBe(true);
		expect(isImageTarget("dir/SHOT.JPEG")).toBe(true);
		expect(isImageTarget("a.avif")).toBe(true);
	});

	it("ignores display and anchor suffixes", () => {
		expect(isImageTarget("photo.png|A caption")).toBe(true);
		expect(isImageTarget("photo.png#anchor")).toBe(true);
		expect(isImageTarget("note|alias.png")).toBe(false);
	});

	it("rejects notes, PDFs and extensionless targets", () => {
		expect(isImageTarget("Some note")).toBe(false);
		expect(isImageTarget("document.pdf")).toBe(false);
		expect(isImageTarget("note.md")).toBe(false);
		expect(isImageTarget("")).toBe(false);
	});
});

describe("extractImageEmbeds", () => {
	it("returns an empty array for empty or image-free text", () => {
		expect(extractImageEmbeds("")).toEqual([]);
		expect(extractImageEmbeds("just some prose")).toEqual([]);
		expect(extractImageEmbeds("[[a link]] and [not an embed](x.png)")).toEqual([]);
	});

	it("extracts wiki image embeds verbatim", () => {
		expect(extractImageEmbeds("![[photo.png]]")).toEqual(["![[photo.png]]"]);
		expect(extractImageEmbeds("![[dir/photo.jpeg]]")).toEqual(["![[dir/photo.jpeg]]"]);
	});

	it("keeps display text in wiki embeds", () => {
		expect(extractImageEmbeds("![[photo.png|My caption]]")).toEqual(["![[photo.png|My caption]]"]);
	});

	it("rejects wiki embeds whose target is not an image", () => {
		expect(extractImageEmbeds("![[Some note]]")).toEqual([]);
		expect(extractImageEmbeds("![[document.pdf]]")).toEqual([]);
		expect(extractImageEmbeds("![[Some note|alias]]")).toEqual([]);
	});

	it("extracts markdown images verbatim, including extensionless URLs", () => {
		expect(extractImageEmbeds("![](https://example.com/a.jpg)")).toEqual([
			"![](https://example.com/a.jpg)",
		]);
		expect(extractImageEmbeds("![alt text](https://example.com/a)")).toEqual([
			"![alt text](https://example.com/a)",
		]);
	});

	it("rejects markdown embeds of notes and PDFs", () => {
		expect(extractImageEmbeds("![](doc.pdf)")).toEqual([]);
		expect(extractImageEmbeds("![](https://example.com/doc.pdf)")).toEqual([]);
		expect(extractImageEmbeds("![](note.md)")).toEqual([]);
		expect(extractImageEmbeds("![](sample-note)")).toEqual([]);
	});

	it("scans balanced parentheses in markdown destinations", () => {
		expect(extractImageEmbeds("![](https://example.com/a_(1).png)")).toEqual([
			"![](https://example.com/a_(1).png)",
		]);
		expect(extractImageEmbeds("![](assets/square_(1).svg) after")).toEqual([
			"![](assets/square_(1).svg)",
		]);
	});

	it("handles escaped delimiters and titles", () => {
		expect(extractImageEmbeds("![a \\] b](x.png)")).toEqual(["![a \\] b](x.png)"]);
		expect(extractImageEmbeds("![](x\\).png)")).toEqual(["![](x\\).png)"]);
		expect(extractImageEmbeds('![](x.png "A title")')).toEqual(['![](x.png "A title")']);
		expect(extractImageEmbeds("![](<my photo.png>)")).toEqual(["![](<my photo.png>)"]);
	});

	it("extracts multiple embeds in order of appearance from mixed text", () => {
		const text = "intro ![[a.png]] middle\n![](https://x.test/b.jpg) and ![[c.webp|cap]] end";
		expect(extractImageEmbeds(text)).toEqual([
			"![[a.png]]",
			"![](https://x.test/b.jpg)",
			"![[c.webp|cap]]",
		]);
	});

	it("skips code, escapes, comments and images inside links", () => {
		expect(extractImageEmbeds("`![[a.png]]` ![[b.png]]")).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("\\![[a.png]]")).toEqual([]);
		expect(extractImageEmbeds("%% ![[a.png]] %% ![[b.png]]")).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("[![x](a.png)](https://x.test)")).toEqual([]);
		expect(extractImageEmbeds("```\n![[a.png]]\n```\n![[b.png]]")).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("    ![[a.png]]")).toEqual([]);
	});

	it("rejects malformed embeds", () => {
		expect(extractImageEmbeds("![[a.png]")).toEqual([]);
		expect(extractImageEmbeds("![](a.png")).toEqual([]);
		expect(extractImageEmbeds("![](a b.png)")).toEqual([]);
	});

	it("is case-insensitive about image extensions", () => {
		expect(extractImageEmbeds("![[SHOT.PNG]]")).toEqual(["![[SHOT.PNG]]"]);
	});
});

describe("buildGalleryCallout", () => {
	it("wraps a single embed in a gallery callout", () => {
		expect(buildGalleryCallout(["![[a.png]]"], "gallery")).toBe("> [!gallery]\n> ![[a.png]]");
	});

	it("puts each embed on its own quoted line", () => {
		expect(buildGalleryCallout(["![[a.png]]", "![](https://x.test/b.jpg)"], "gallery")).toBe(
			"> [!gallery]\n> ![[a.png]]\n> ![](https://x.test/b.jpg)"
		);
	});

	it("uses a custom type and line ending", () => {
		expect(buildGalleryCallout(["![[a.png]]"], "photo-gallery", "\r\n")).toBe(
			"> [!photo-gallery]\r\n> ![[a.png]]"
		);
	});
});

describe("positions", () => {
	it("maps editor positions to offsets and back, ignoring CR", () => {
		const doc = "ab\r\ncd\nef";
		expect(positionToOffset(doc, 0, 2)).toBe(2);
		expect(positionToOffset(doc, 1, 0)).toBe(4);
		expect(positionToOffset(doc, 2, 2)).toBe(9);
		expect(offsetToPosition(doc, 4)).toEqual({ line: 1, ch: 0 });
		expect(offsetToPosition(doc, 9)).toEqual({ line: 2, ch: 2 });
	});

	it("rejects positions outside the document", () => {
		expect(positionToOffset("ab", 0, 3)).toBeNull();
		expect(positionToOffset("ab", 1, 0)).toBeNull();
		expect(positionToOffset("ab\r\n", 0, 3)).toBeNull();
	});

	it("detects the line ending", () => {
		expect(detectLineEnding("a\r\nb")).toBe("\r\n");
		expect(detectLineEnding("a\nb")).toBe("\n");
		expect(detectLineEnding("ab")).toBe("\n");
	});
});

describe("classifySelection", () => {
	it("returns images for whole embed lines with blank separators", () => {
		const doc = "![[a.png]]\n\n![[b.png]]\n# H";
		expect(classifySelection(doc, 0, at(doc, 2, 10))).toEqual({
			kind: "images",
			embeds: ["![[a.png]]", "![[b.png]]"],
		});
		expect(classifySelection(doc, 0, at(doc, 3, 0)).kind).toBe("images");
	});

	it("accepts reversed offsets", () => {
		const doc = "![[a.png]]\n![[b.png]]";
		expect(classifySelection(doc, doc.length, 0).kind).toBe("images");
	});

	it("accepts CRLF lines and an embed at EOF", () => {
		const doc = "x\r\n![[a.png]]\r\n![[b.png]]";
		expect(classifySelection(doc, at(doc, 1, 0), doc.length).kind).toBe("images");
		expect(classifySelection(doc, at(doc, 1, 0), at(doc, 1, 10)).kind).toBe("images");
	});

	it("allows trailing whitespace on an embed line, not leading", () => {
		const doc = "![[a.png]]  \n";
		expect(classifySelection(doc, 0, doc.length).kind).toBe("images");
		const indented = "  ![[a.png]]\n";
		expect(classifySelection(indented, 0, indented.length).kind).toBe("mixed");
	});

	it("requires the start at column zero and the end at a line boundary", () => {
		const doc = "![[a.png]]\n![[b.png]]";
		expect(classifySelection(doc, 1, doc.length)).toEqual({ kind: "mixed", embeds: ["![[b.png]]"] });
		expect(classifySelection(doc, 0, at(doc, 1, 3))).toEqual({
			kind: "mixed",
			embeds: ["![[a.png]]"],
		});
		const spaced = "  ![[a.png]]";
		expect(classifySelection(spaced, 2, spaced.length).kind).toBe("mixed");
	});

	it("returns mixed for prose, two embeds per line or an embed inside prose", () => {
		expect(classifySelection("Notes\n![[a.png]]", 0, 16)).toEqual({
			kind: "mixed",
			embeds: ["![[a.png]]"],
		});
		const two = "![[a.png]] ![[b.png]]";
		expect(classifySelection(two, 0, two.length)).toEqual({
			kind: "mixed",
			embeds: ["![[a.png]]", "![[b.png]]"],
		});
		const prose = "Before ![[a.png]] after";
		expect(classifySelection(prose, 7, 17)).toEqual({ kind: "mixed", embeds: ["![[a.png]]"] });
	});

	it("leaves a linked image and a note embed out of mixed results", () => {
		const doc = "![[a.png]]\n[![x](s.png)](https://x.test)\n![[b.png]]\n![[note]]";
		expect(classifySelection(doc, 0, doc.length)).toEqual({
			kind: "mixed",
			embeds: ["![[a.png]]", "![[b.png]]"],
		});
	});

	it("returns none for partial, linked, ineligible or malformed embeds", () => {
		expect(classifySelection("![[a.png]]", 0, 8).kind).toBe("none");
		const linked = "[![x](s.png)](https://x.test)";
		expect(classifySelection(linked, 1, 12).kind).toBe("none");
		expect(classifySelection("![[note]]\n![[a.pdf]]", 0, 20).kind).toBe("none");
		expect(classifySelection("![[a.png]", 0, 9).kind).toBe("none");
		expect(classifySelection("", 0, 0).kind).toBe("none");
	});

	it("uses fence delimiters outside the selection", () => {
		const fenced = "```\n![[a.png]]\n```";
		expect(classifySelection(fenced, 4, 14).kind).toBe("none");
		const longer = "````\n```\n![[a.png]]\n````";
		expect(classifySelection(longer, 9, 19).kind).toBe("none");
		const tilde = "~~~\n![[a.png]]\n~~~";
		expect(classifySelection(tilde, 4, 14).kind).toBe("none");
		const mismatched = "~~~\n```\n![[a.png]]\n~~~\n![[b.png]]";
		expect(classifySelection(mismatched, 8, 18).kind).toBe("none");
		expect(classifySelection(mismatched, 23, 33).kind).toBe("images");
	});

	it("treats an unclosed fence as code through EOF", () => {
		const doc = "```\n\n![[a.png]]";
		expect(classifySelection(doc, 5, 15).kind).toBe("none");
	});

	it("treats a fence inside a quote or list item as code", () => {
		expect(classifySelection("> ```\n> ![[a.png]]\n> ```", 6, 18).kind).toBe("none");
		expect(classifySelection("- ```\n  ![[a.png]]\n  ```", 6, 18).kind).toBe("none");
	});

	it("ends a quoted fence when the quote ends", () => {
		const doc = "> ```\n\n![[a.png]]";
		expect(classifySelection(doc, 7, 17).kind).toBe("images");
	});

	it("skips inline code, escapes, indented code and comments", () => {
		expect(classifySelection("`![[a.png]]`", 1, 11).kind).toBe("none");
		expect(classifySelection("``x\n![[a.png]]\n``", 4, 14).kind).toBe("none");
		expect(classifySelection("\\![[a.png]]", 0, 11).kind).toBe("none");
		expect(classifySelection("    ![[a.png]]", 0, 14).kind).toBe("none");
		expect(classifySelection("\t![[a.png]]", 0, 11).kind).toBe("none");
		expect(classifySelection("%%\n![[a.png]]\n%%", 3, 13).kind).toBe("none");
		expect(classifySelection("<!--\n![[a.png]]\n-->", 5, 15).kind).toBe("none");
	});

	it.each(["", "\n\n-->"])("rejects a hidden image when the comment ends with %j", (end) => {
		const doc = "<!--\n\n![[a.png]]" + end;
		const range = lineRange(doc, 2);
		expect(classifySelection(doc, ...range)).toEqual({ kind: "none", embeds: [] });
		expect(buildSelectionReplacement(doc, ...range, "gallery")).toBeNull();
	});

	it.each([
		"10. ~~~\n    x\n    ~~~\n\n~~~\n![[a.png]]\n~~~",
		"- ~~~\n\tcode\n  ~~~\n\n~~~\n![[a.png]]\n~~~",
		"1. ```\r\n \tcode\r\n   ```\r\n\r\n```\r\n![[a.png]]\r\n```",
		"10. ~~~\n\tcode\n    ~~~\n\n~~~\n![[a.png]]\n~~~",
		"- ~~~\n\t  ~~~\n  ![[a.png]]\n  ~~~\n",
		"- item\n\t~~~\n  ![[a.png]]\n  ~~~\n",
		"- > ~~~\n\t> code\n  > ![[a.png]]\n  > ~~~\n",
		"> 1. ~~~\n> \t~~~\n>    ![[a.png]]\n>    ~~~\n",
		"- item\n  ~~~\n  x\n    ~~~\n\n~~~\n![[a.png]]\n~~~",
		"1. item\n\n   ~~~\n   x\n    ~~~\n\n~~~\n![[a.png]]\n~~~",
		"> - item\n>   ~~~\n>   ![[a.png]]\n>     ~~~\n\n",
		"> 10) ```ts\n>     x\n>       ````\n\n```\n![[a.png]]\n```",
		"10. > ~~~\n    > x\n    > ~~~\n\n~~~\n![[a.png]]\n~~~",
		"- - ~~~\n    x\n    ~~~\n\n~~~\n![[a.png]]\n~~~",
		"10. ~~~\n    x\n\n~~~\n![[a.png]]\n~~~",
		"~~~\n    ~~~\n![[a.png]]\n~~~\n",
		...["pre", "script", "style", "textarea"].map(
			(tag) => `<${tag}>\n\n![[a.png]]\n</${tag}>`
		),
		'<PRE class="demo">\r\n\r\n</style>\r\n\r\n![[a.png]]\r\n</Pre>',
		"<pre>\n\n~~~\n![[a.png]]\n</pre>",
		"[x]:\n<div>\n![[a.png]]\n</div>\n",
		'[x]:\n<div>\n"test"\n![[a.png]]\n</div>\n',
		"[x]:\n<div >\n'test'\n![[a.png]]\n</div>\n",
		"[x]:\r\n<SPAN>\r\n(test)\r\n![[a.png]]\r\n</SPAN>\r\n",
		"[x]: `example code\n![[a.png]]\nend`\n",
		"[x]:\r\n``example\tcode\r\n![[a.png]]\r\nend``\r\n",
		'[x]: url "t\n![[a.png]]\nend"\n\n[x]',
		"[x]: url 't\n![[a.png]]\nend'",
		"[x]: url (t\\)\n![[a.png]]\nend)",
		'[x]:\r\n<my url>\r\n"title\r\n![[a.png]]\r\nend"',
		'[x]: a_(b) "t\\"\n![[a.png]]\nend"',
		'[x]: url "first"\n[y]: other "t\n![[a.png]]\nend"',
		"[bad](url (oops\n[x]: url (t\n![[a.png]]\nend)",
		"[bad]: url (oops\n[x](url (t\n![[a.png]]\nend))",
		"> <!--\n\n~~~html\n-->\n![[a.png]]\n~~~",
		"> text <!--\n~~~html\n-->\n![[a.png]]\n~~~",
		"> text\nlazy <!--\n\n```\n-->\n![[a.png]]\n```",
		"> > <!--\n> ~~~html\n> -->\n> ![[a.png]]\n> ~~~",
		"# [draft\n<!--\nnotes]\n![[a.png]]\n-->",
		"## ![draft\nText <!--\nnotes](x.png)\n![[a.png]]\n-->",
		"# `draft\n<!--\nnotes`\n![[a.png]]\n-->",
		'# [x](url "draft\n<!--\nnotes")\n![[a.png]]\n-->',
		"[draft\n---\nText <!--\nnotes]\n![[a.png]]\n-->",
		"[draft\n<!--\nnotes]\n![[a.png]]\n-->",
		"[draft <!-- notes]\n![[a.png]]\n-->",
		"[draft <!-- ] -->\n![[a.png]]\nend](link)",
		"[draft `<!-- ]`\n![[a.png]]\nend](link)",
		"[draft\n> text <!--\n> notes]\n> ![[a.png]]\n> -->",
		"> [draft\n> <!--\n> notes]\n> ![[a.png]]\n> -->",
		"> [draft\n> <!-- ] -->\n> ![[a.png]]\n> end](link)",
		"> [draft\n> <!--\nnotes]\n~~~\n-->\n![[a.png]]\n~~~",
		"> text <!--\n![[a.png]]\n-->",
		"> > text <!--\n> ![[a.png]]\n> -->",
		"> `draft\n![[a.png]]\nnotes`",
		"> `draft\r\n> 2)\r\n![[a.png]]\r\nnotes`\r\n",
		...["2.", "  3)  ", "1.", "+", "*", "2. # notes", "0) ---", "2. > notes"].map(
			(marker) => "`draft\n![[a.png]]\n" + marker + "\nend`\n"
		),
		"\\``draft\n![[a.png]]\nnotes`",
		"> [draft\n![[a.png]]\nnotes](link)",
		"> <!--\n>\n> ~~~\n> ![[a.png]]\n> -->",
		"<!--\n> text\n![[a.png]]\n-->",
		"> intro\n<!--\n\n![[a.png]]\n-->",
		"> <!--\n> -->\nText <!--\n\n![[a.png]]\n-->",
		"> <!--\n>\n> -->\nText <!--\n\n![[a.png]]\n-->",
		"> <!-- --> Text <!--\n\n~~~html\n-->\n![[a.png]]\n~~~",
		"> <!--\n> --> Text <!--\n\n~~~html\n-->\n![[a.png]]\n~~~",
		"Text <!--\n\n--> `draft\n![[a.png]]\nend`",
		"> intro\n<!--\n\n~~~\n![[a.png]]\n-->",
	])("neither converts nor copies the hidden image in %j", (doc) => {
		const from = doc.indexOf("![[a.png]]");
		const to = from + "![[a.png]]".length;
		expect(classifySelection(doc, from, to)).toEqual({ kind: "none", embeds: [] });
		expect(buildSelectionReplacement(doc, from, to, "gallery")).toBeNull();

		const mixed = doc + "\n![[b.png]]";
		expect(classifySelection(mixed, 0, mixed.length)).toEqual({
			kind: "mixed",
			embeds: ["![[b.png]]"],
		});
		expect(convert(mixed, 0, mixed.length)).toBeNull();
		expect(extractImageEmbeds(mixed)).toEqual(["![[b.png]]"]);
		expect(classifySelection(mixed, doc.length + 1, mixed.length).kind).toBe("images");
		expect(convert(mixed, doc.length + 1, mixed.length)).not.toBeNull();
	});

	it.each(["> <!--", "> text\n> <!--", "> > <!--\n> > text", "> text <!--\n", "> text <!--\n>"])(
		"releases the image outside the quote after %j",
		(quote) => {
			const doc = quote + "\n![[a.png]]";
			expect(classifySelection(doc, quote.length + 1, doc.length).kind).toBe("images");
		}
	);

	it("keeps literal openers inside a lazy multiline code span", () => {
		const doc = "> `start\n<!--\nend`\n![[a.png]]";
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]"]);
	});

	it("keeps a numbered continuation inside a code span", () => {
		const doc = "`draft\n2. notes\n![[a.png]]\nend`\n![[b.png]]";
		expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
	});

	it.each(["", ">", "# notes", "-", "* * *", "1. # notes", "- > notes", "~~~\n~~~", "> 2. # notes"])(
		"ends inline code at a real block boundary %j",
		(boundary) => {
			const doc = "`draft\n![[a.png]]\n" + boundary + "\nend`";
			expect(classifySelection(doc, ...lineRange(doc, 1)).kind).toBe("images");
		}
	);

	it("copies only visible images around comments that span paragraphs", () => {
		const doc = [
			"![[a.png]]", "<!--", "", "![](hidden.png)", "", "-->", "![[b.png]]",
			"Text <!--", "", "![[hidden.png]]",
		].join("\r\n");
		const embeds = ["![[a.png]]", "![[b.png]]"];
		expect(classifySelection(doc, 0, doc.length)).toEqual({ kind: "mixed", embeds });
		expect(extractImageEmbeds(doc)).toEqual(embeds);
		expect(classifySelection(doc, ...lineRange(doc, 6)).kind).toBe("images");
	});

	it.each(["<!-- closed -->", "<!--\ntext\n-->", "<!--\n\n~~~\n\n-->"])(
		"resumes on the line immediately after %j",
		(comment) => {
			const doc = comment + "\n![[a.png]]";
			expect(classifySelection(doc, comment.length + 1, doc.length).kind).toBe("images");
		}
	);

	it("resumes after an inline closer and skips the next comment", () => {
		const doc = "Text <!--\n\n![[hidden.png]] --> ![[a.png]] <!-- ![[hidden.png]] --> ![[b.png]]";
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]", "![[b.png]]"]);
		expect(extractImageEmbeds("<!--\n\n    -->\n![[a.png]]")).toEqual(["![[a.png]]"]);
	});

	it("recognizes a real fence after a comment containing a fence marker", () => {
		const doc = "<!--\n~~~\n-->\n~~~\n![[hidden.png]]\n~~~\n![[a.png]]";
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]"]);
	});

	it.each(["`<!--`", "`start\n<!--\nend`", "~~~\n<!--\n~~~", "    <!--", "\\<!--"])(
		"ignores a literal comment opener in %j",
		(literal) => {
			expect(extractImageEmbeds(literal + "\n\n![[a.png]]")).toEqual(["![[a.png]]"]);
		}
	);

	it("bounds searches across repeated openers in an unclosed comment", () => {
		const doc = "![[a.png]]\n" + "<!--\n\n![[hidden.png]]\n\n".repeat(256);
		const { text, counts } = countedText(doc);
		expect(extractImageEmbeds(text)).toEqual(["![[a.png]]"]);
		expect(counts.searched).toBeGreaterThan(doc.length);
		expect(counts.searched + counts.reads).toBeLessThan(16 * doc.length);
	});

	it("bounds label searches before an unclosed comment", () => {
		const doc = "[draft ".repeat(128) + "<!-- notes]\n![[hidden.png]]";
		const { text, counts } = countedText(doc);
		expect(extractImageEmbeds(text)).toEqual([]);
		expect(counts.reads + counts.searched).toBeLessThan(32 * doc.length);
	});

	it.each(["", "-->\n"])("bounds quoted label searches with a final closer of %j", (closer) => {
		const labels = "> [draft\n> <!--\nnotes]\n".repeat(128);
		const doc = labels + closer + "text ".repeat(256) + "\n![[b.png]]";
		const { text, counts } = countedText(doc);
		expect(extractImageEmbeds(text)).toEqual(["![[b.png]]"]);
		expect(counts.reads + counts.searched).toBeLessThan(32 * doc.length);
	});

	it("bounds unmatched backtick searches in a label before a comment", () => {
		const runs = Array.from({ length: 64 }, (_, n) => "`".repeat(n + 1)).join(" ");
		const doc = "[draft " + runs + "\n<!-- notes]\n![[hidden.png]]\n-->";
		const { text, counts } = countedText(doc);
		expect(extractImageEmbeds(text)).toEqual([]);
		expect(counts.reads + counts.searched).toBeLessThan(32 * doc.length);
	});

	it("skips frontmatter and HTML blocks", () => {
		expect(classifySelection("---\n![[a.png]]\n---", 4, 14).kind).toBe("none");
		expect(classifySelection("<div>\n![[a.png]]\n</div>", 6, 16).kind).toBe("none");
	});

	it.each([
		"<pre>example</pre>", "> <pre>\n>", "~~~\n<pre>\n~~~", "    <pre>\n", "`<pre>`",
		"%%\n<pre>\n%%\n", "$$\n<pre>\n$$\n", "<!--\n<pre>\n-->",
	])(
		"keeps the following image visible after %j",
		(prefix) => {
			const doc = prefix + "\n![[b.png]]";
			expect(classifySelection(doc, prefix.length + 1, doc.length).kind).toBe("images");
		}
	);

	it("ignores fence markers and embeds until the raw HTML block ends or reaches EOF", () => {
		const doc = "![[b.png]]\n<pre>\n\n![[a.png]]\n\n~~~\n\n![](hidden.png)";
		expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
	});

	it("bounds work on blank lines inside a deeply nested list fence", () => {
		const doc = "- ".repeat(128) + "~~~\n" + "\n".repeat(128) + " ".repeat(256) + "~~~\n\n![[b.png]]";
		const { text, counts } = countedText(doc);
		expect(extractImageEmbeds(text)).toEqual(["![[b.png]]"]);
		expect(counts.trims).toBeLessThan(16 * doc.length);
	});

	it.each(["- ~~~\n\t~~~\n  ", "- ~~~\n  \t~~~\n  ", "> - ~~~\n> \t  ~~~\n>   "])(
		"copies the list image after a tab-indented closing fence in %j", (prefix) => {
			const doc = prefix + "![[b.png]]";
			expect(classifySelection(doc, 0, doc.length)).toEqual({ kind: "mixed", embeds: ["![[b.png]]"] });
			expect(convert(doc, 0, doc.length)).toBeNull();
		}
	);

	it("skips reference titles in quotes and lists without losing the next image", () => {
		const doc = '> [x]: url "t\n> ![[a.png]]\n> end"\n\n- [y]: url (t\n  ![[a.png]]\n  end)\n\n![[b.png]]';
		expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
	});

	it.each([
		"[x]: `example  \n![[b.png]]\nend`",
		"[x]: `example code\n![[b.png]]",
		'[x]:\n<https://example.test>\n"title"\n![[b.png]]',
		'[x]:\n<my url> "title"\n![[b.png]]',
	])("keeps a plain image next to a reference or unmatched backtick in %j", (doc) => {
		const from = doc.indexOf("![[b.png]]");
		expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
		expect(classifySelection(doc, from, from + "![[b.png]]".length).kind).toBe("images");
	});

	it.each(["Text [x]: url", "\\[x]: url", "`[x]: url`"])(
		"keeps the image after a literal reference prefix %j", (prefix) => {
			const doc = prefix + ' "title\n![[b.png]]\nend"';
			expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
		}
	);

	it.each([
		{ invalid: "missing closer", suffix: "" },
		{ invalid: "trailing text", suffix: ")" + " ".repeat(1280) + "trailing\n" },
	])("bounds repeated malformed reference titles with $invalid", ({ suffix }) => {
		const doc = "[x]: url (\n".repeat(128) + suffix + "![[b.png]]";
		const { text, counts } = countedText(doc);
		expect(classifySelection(text, doc.indexOf("!"), doc.length).kind).toBe("images");
		expect(counts.reads + counts.searched).toBeLessThan(32 * doc.length);
	});

	it("does not let an HTML-like line hide a fence opener", () => {
		const doc = "<https://x.test>\n~~~\n\n![[a.png]]\n~~~";
		expect(classifySelection(doc, ...lineRange(doc, 3)).kind).toBe("none");
		const separate = "<https://x.test>\n\n![[a.png]]";
		expect(classifySelection(separate, ...lineRange(separate, 2)).kind).toBe("images");
	});

	it("keeps a code span open across an indented continuation line", () => {
		const doc = "`start\n    continuation\n![[a.png]]\nend`";
		expect(classifySelection(doc, ...lineRange(doc, 2)).kind).toBe("none");
		const closed = "text\n    more\n\n![[a.png]]";
		expect(classifySelection(closed, ...lineRange(closed, 3)).kind).toBe("images");
	});

	it("skips text inside a link title that spans lines", () => {
		const doc = '[x](url "title\n![[a.png]]\nend")';
		expect(classifySelection(doc, ...lineRange(doc, 1)).kind).toBe("none");
		const closed = '[x](url "t\nu")\n\n![[a.png]]';
		expect(classifySelection(closed, ...lineRange(closed, 3)).kind).toBe("images");
	});

	it.each([
		{ missing: "title closer", suffix: "" },
		{ missing: "link closer", suffix: ")" + " ".repeat(1280) + "\n" },
	])("bounds character reads for repeated titles missing a $missing", ({ suffix }) => {
		const doc = "[x](url (\n".repeat(128) + suffix + "![[a.png]]";
		const { text, counts } = countedText(doc);
		expect(classifySelection(text, doc.indexOf("!"), doc.length).kind).toBe("images");
		expect(counts.reads).toBeGreaterThan(doc.length);
		expect(counts.reads).toBeLessThan(32 * doc.length);
	});

	it("skips escaped title delimiters and resumes after each closed title", () => {
		const doc = "[bad](url (oops) text\n[x](url (a\\)\n![[a.png]]\n))\n![[b.png]]\n[y](url (c\n![[c.png]]\n))";
		expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
	});

	it("skips math blocks", () => {
		const doc = "$$\n![[a.png]]\n$$";
		expect(classifySelection(doc, ...lineRange(doc, 1)).kind).toBe("none");
		expect(classifySelection("$$ x\n\n![[a.png]]", 6, 16).kind).toBe("none");
		const closed = "$$\nx\n$$\n\n![[a.png]]";
		expect(classifySelection(closed, ...lineRange(closed, 4)).kind).toBe("images");
	});

	it("keeps prose and image lines after literal dollars", () => {
		const doc = "Price tier: $$\n![[a.png]]\n\nPhoto ![[b.png]]";
		expect(classifySelection(doc, ...lineRange(doc, 1)).kind).toBe("images");
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]", "![[b.png]]"]);
		expect(extractImageEmbeds("Price tier: $$ per person ![[c.png]]")).toEqual(["![[c.png]]"]);
	});

	it("keeps math separate from a preceding price tier", () => {
		const doc = "Price tier: $$\n\n$$\n![[a.png]]\n$$\n![[b.png]]";
		expect(extractImageEmbeds(doc)).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("Text $$ ![[a.png]] $$ ![[b.png]]")).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("> $$\n> ![[a.png]]\n> $$")).toEqual([]);
	});

	it("offers only copy for an image line inside a list item", () => {
		const nested = "- item\n  ![[a.png]]\n  continuation";
		expect(classifySelection(nested, ...lineRange(nested, 1))).toEqual({
			kind: "mixed",
			embeds: ["![[a.png]]"],
		});
		expect(buildSelectionReplacement(nested, ...lineRange(nested, 1), "gallery")).toBeNull();
		const lazy = "- item\n![[a.png]]";
		expect(classifySelection(lazy, ...lineRange(lazy, 1)).kind).toBe("mixed");
		const after = "- item\n\n![[a.png]]";
		expect(classifySelection(after, ...lineRange(after, 2)).kind).toBe("images");
	});

	it("checks a long paragraph of image lines with bounded work per line", () => {
		const n = 512;
		const doc = "![[a.png]]\n".repeat(n);
		const { text, counts } = countedText(doc);
		const selection = classifySelection(text, 0, doc.length);
		expect(selection.kind).toBe("images");
		expect(selection.embeds).toHaveLength(n);
		expect(counts.trims).toBeLessThan(32 * n);
	});

	it("carries list context into the range and resets at a blank separator", () => {
		const doc = "> - item\ntext\n![[a.png]]\n  \n![[b.png]]\n![[c.png]]";
		expect(classifySelection(doc, doc.indexOf("!"), doc.length).kind).toBe("mixed");
		expect(classifySelection(doc, doc.indexOf("  "), doc.length)).toEqual({
			kind: "images", embeds: ["![[b.png]]", "![[c.png]]"],
		});
	});
});

describe("single-dollar math", () => {
	/** Clipboard text of Copy as gallery, or null when the command is not offered. */
	const copied = (doc: string, from = 0, to = doc.length): string | null => {
		const { kind, embeds } = classifySelection(doc, from, to);
		return kind === "mixed" ? buildGalleryCallout(embeds, "gallery") : null;
	};

	it("protects image syntax inside an expression and keeps a visible embed beside it", () => {
		const doc = "$x ![[a.png]] y$ ![[b.png]]";
		expect(classifySelection(doc, 0, doc.length)).toEqual({ kind: "mixed", embeds: ["![[b.png]]"] });
		expect(copied(doc)).toBe("> [!gallery]\n> ![[b.png]]");
		expect(convert(doc, 0, doc.length)).toBeNull();
		const inner = doc.indexOf("![[a.png]]");
		expect(classifySelection(doc, inner, inner + 10).kind).toBe("none");
	});

	it("protects wiki and Markdown embeds that fill a whole expression line", () => {
		for (const doc of ["$x ![[a.png]] y$", "$x ![](a.png) y$", "> $x ![[a.png]] y$"]) {
			expect(classifySelection(doc, 0, doc.length).kind, doc).toBe("none");
			expect(convert(doc, 0, doc.length), doc).toBeNull();
			expect(copied(doc), doc).toBeNull();
		}
	});

	it("keeps a visible embed between two expressions", () => {
		expect(extractImageEmbeds("$x ![[a.png]] y$ ![[b.png]] $z$")).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("$x$ ![[a.png]]")).toEqual(["![[a.png]]"]);
		expect(extractImageEmbeds("![[a.png]] $x ![[b.png]] y$")).toEqual(["![[a.png]]"]);
	});

	it("treats escaped dollars as text", () => {
		const opener = "\\$x ![[a.png]] y$";
		expect(classifySelection(opener, 0, opener.length)).toEqual({ kind: "mixed", embeds: ["![[a.png]]"] });
		expect(copied(opener)).toBe("> [!gallery]\n> ![[a.png]]");
		expect(extractImageEmbeds("$x \\$ ![[a.png]] y$")).toEqual([]);
		expect(extractImageEmbeds("$x ![[a.png]] \\$ y$ ![[b.png]]")).toEqual(["![[b.png]]"]);
		expect(extractImageEmbeds("\\\\$x ![[a.png]] y$")).toEqual([]);
		expect(extractImageEmbeds("$x ![[a.png]] y\\\\\\$ z$")).toEqual([]);
	});

	it("keeps images after currency text visible", () => {
		const line = "$5 and $10 ![[a.png]]";
		expect(classifySelection(line, 0, line.length)).toEqual({ kind: "mixed", embeds: ["![[a.png]]"] });
		expect(copied(line)).toBe("> [!gallery]\n> ![[a.png]]");
		const sentence = "Costs $5, see ![[a.png]] for the $10 deal.";
		expect(extractImageEmbeds(sentence)).toEqual(["![[a.png]]"]);
		expect(extractImageEmbeds("![[a.png]] costs $5 and ![[b.png]] costs $10")).toEqual([
			"![[a.png]]",
			"![[b.png]]",
		]);
	});

	it("converts image lines that follow a price line", () => {
		const doc = "Prices: $5 and $10\n![[a.png]]\n![[b.png]]\n";
		const from = doc.indexOf("!");
		expect(classifySelection(doc, from, doc.length)).toEqual({
			kind: "images",
			embeds: ["![[a.png]]", "![[b.png]]"],
		});
		expect(convert(doc, from, doc.length)).toBe(
			"Prices: $5 and $10\n> [!gallery]\n> ![[a.png]]\n> ![[b.png]]\n"
		);
	});

	it.each([
		["an opener before whitespace", "$ x ![[a.png]] y$"],
		["a closer after whitespace", "$x ![[a.png]] y $"],
		["a closer before a digit", "$x ![[a.png]] y$5"],
		["an unclosed opener", "$x ![[a.png]]"],
		["a dollar in inline code", "`$` ![[a.png]] $`"],
		["a dollar in a link label", "[$a](https://x.test) ![[a.png]] b$"],
		["a dollar in brackets", "[a $b] ![[a.png]] c$"],
		["an expression that closes first", "$x$y ![[a.png]] z$"],
	])("keeps the embed after %s", (_name, doc) => {
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]"]);
	});

	it.each([
		["a letter before the opener", "a$x ![[a.png]] y$"],
		["a letter after the closer", "$x ![[a.png]] y$a"],
		["digits inside", "$5 and ![[a.png]] 10$"],
		["a backtick inside", "$a `b ![[a.png]] c$"],
		["a comment inside", "$x <!-- ![[a.png]] --> y$"],
		["a dollar pair as closer", "$x ![[a.png]] y$$"],
		["a literal dollar before the opener", "a $$x ![[a.png]] y$"],
		["Reading view skipping an invalid closer", "$x ![[a.png]] y $z$"],
		["Reading view skipping a closer before a digit", "$x ![[a.png]] y$5 z$"],
		["Reading view closing after an escaped backslash", "$x ![[a.png]] y\\\\$"],
		["Reading view spanning lines", "$x\n![[a.png]]\ny$"],
		["Reading view spanning quoted lines", "> $x\n> ![[a.png]]\n> y$"],
		["Reading view spanning a price", "$5 for A\n![[a.png]]\nand 3$ back"],
		["Live Preview skipping a closer after a backslash", "$x y\\\\$ ![[a.png]] z$"],
	])("protects the embed with %s", (_name, doc) => {
		expect(extractImageEmbeds(doc)).toEqual([]);
		const start = doc.indexOf("![");
		expect(classifySelection(doc, start, doc.indexOf("]", start + 4) + 2).kind).toBe("none");
	});

	it.each([
		["Reading view closing at a line start", "$x\n![[a.png]]\n$"],
		["Reading view opening before a line break", "$\n![[a.png]] x$"],
		["a closer after a quote marker", "> $x\n> ![[a.png]]\n> $"],
		["a closer right after a bare quote marker", ">$x\n>![[a.png]]\n>$"],
		["a closer at the content indent of a list item", "- $x\n  ![[a.png]]\n  $"],
		["a closer on a lazy line of a list item", "- $x\n![[a.png]]\n$"],
		["a closer on a CRLF line start", "$x\r\n![[a.png]]\r\n$"],
		["an ordered marker that cannot interrupt", "Costs $5 and\n![[a.png]]\n2. item $x$"],
		["an indented marker that continues the paragraph", "Costs $5 and\n![[a.png]]\n    - item $x$"],
		["pipes without a delimiter row", "$5 | ![[a.png]] | $x$"],
		["a table that starts inside a paragraph", "Costs $5 and\n| a | b |\n| - | - |\n| ![[a.png]] | $x$ |"],
		["an escaped pipe in a cell", "| a | b |\n| --- | --- |\n| $x \\| ![[a.png]] y$ | c |"],
		["a paragraph after a table", "| a | b |\n| - | - |\n| c | d |\nbar\n$5 | ![[a.png]] | $x$"],
		["a quoted table in Live Preview", "> | a | b | c |\n> | - | - | - |\n> | $a | ![[a.png]] | b$ |"],
		["a table in a list item in Live Preview", "- | a | b | c |\n  | - | - | - |\n  | $a | ![[a.png]] | b$ |"],
		["one table cell", "| a |\n| - |\n| $5 ![[a.png]] $x$ |"],
		["an expression around an autolink", "$x <https://x.test/ ![[a.png]] y$>"],
		["a row without the header's leading pipe", "| a | b |\n| --- | --- |\n$x | y\n![[a.png]]\nz$"],
		["a row with a leading pipe the header lacks", "a | b\n--- | ---\n| $x | y\n![[a.png]]\nz$"],
		["a delimiter without the header's leading pipe", "| a | b |\n--- | ---\n$x | y\n![[a.png]]\nz$"],
		["a host and port that is no autolink", "See <localhost:5001/$x> ![[a.png]] y$"],
		["a scheme Live Preview does not link", "See <ab://x/$x> ![[a.png]] y$"],
		["a scheme without slashes", "See <http:x/$x> ![[a.png]] y$"],
		["a closer after a tab the list indent consumes in part", "- $x\n  ![[a.png]]\n\t$"],
		["a callout marker after the first quote line", "> a\n>\n> [!note] Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a callout marker followed by a link", "> [!note](https://x.test) Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a callout marker followed by text", "> [!note]x Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a fold marker followed by text", "> [!note]-x Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a callout marker followed by a pipe", "> [!note]|x Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a callout marker after a listed callout title", "- > [!note] a\n  > [!tip] Prices in $\n  > ![[a.png]]\n  > Total 10$"],
		["a callout marker after a listed heading", "- > # Head\n  > [!tip] Prices in $\n  > ![[a.png]]\n  > Total 10$"],
		["a callout marker after an ordered listed title", "1. > [!note] a\n   > [!tip] Prices in $\n   > ![[a.png]]\n   > Total 10$"],
		["a callout marker after a title in a quoted list", "> - > [!note] a\n>   > [!tip] Prices in $\n>   > ![[a.png]]\n>   > Total 10$"],
		["a dollar right after the bracket of an email autolink", "See <$a@x.test> ![[a.png]] y$"],
		["a dollar right after the bracket of a dotless email autolink", "See <$a@x> ![[a.png]] y$"],
	])("protects the embed with %s", (_name, doc) => {
		expect(extractImageEmbeds(doc)).toEqual([]);
		const start = doc.indexOf("![");
		expect(classifySelection(doc, start, doc.indexOf("]", start + 4) + 2).kind).toBe("none");
	});

	it.each([
		["a closer after a space at a line start", "$x\n![[a.png]]\n $"],
		["a closer after a quote marker and a space", "> $x\n> ![[a.png]]\n>  $"],
		["a closer past the content indent of a list item", "- a\n  $x\n  ![[a.png]]\n   $"],
		["a price before a list item", "Costs $5 and\n![[a.png]]\n- item $x$"],
		["a price before a quoted list item", "> Costs $5 and\n> ![[a.png]]\n> - item $x$"],
		["dollars in other table cells", "| a | b | c |\n| --- | --- | --- |\n| $5 | ![[a.png]] | $x$ |"],
		["dollars in other header cells", "| $5 | ![[a.png]] | $x$ |\n| --- | --- | --- |\n| a | b | c |"],
		["an expression across cells", "| a | b | c |\n| - | - | - |\n| $a | ![[a.png]] | b$ |"],
		["a table without outer pipes", "a | b | c\n--- | --- | ---\n$a | ![[a.png]] | b$"],
		["aligned delimiter cells", "| a | b | c |\n|:-:|--:|:--|\n| $5 | ![[a.png]] | $x$ |"],
		["an expression across rows", "| a | b |\n| - | - |\n| $a | c |\n| ![[a.png]] | b$ |"],
		["dollars in angle autolinks", "See <https://x.test/$a> ![[a.png]] <https://y.test/$b> end"],
		["dollars in email autolinks", "See <a$b@x.test> ![[a.png]] <c$d@y.test> end"],
		["a closer after a tab past the content indent", "- $x\n  ![[a.png]]\n  \t$"],
		["a closer after a tab and a space past the content indent", "- $x\n  ![[a.png]]\n  \t $"],
		["a dollar in a callout title", "> [!note] Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a dollar in a nested callout title", "> [!note] a\n> > [!tip]- Prices in $\n> > ![[a.png]]\n> > Total 10$"],
		["a dollar in a callout title after a fold marker", "> [!note]+ Prices in $\n> ![[a.png]]\n> Total 10$"],
		["a dollar in a callout title after a tab", "> [!note]\tPrices in $\n> ![[a.png]]\n> Total 10$"],
		["a dollar in a listed callout title", "- > [!note] Prices in $\n  > ![[a.png]]\n  > Total 10$"],
		["a dollar in a callout title of the next list item", "- > [!note] a\n- > [!tip] Prices in $\n  > ![[a.png]]\n  > Total 10$"],
	])("keeps the embed visible with %s", (_name, doc) => {
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]"]);
		expect(copied(doc)).toBe("> [!gallery]\n> ![[a.png]]");
	});

	it("converts image lines before a list item that closes a price", () => {
		const doc = "Costs $5 and\n![[a.png]]\n![[b.png]]\n- item $x$";
		const from = doc.indexOf("!");
		const to = doc.indexOf("\n-");
		expect(classifySelection(doc, from, to)).toEqual({ kind: "images", embeds: ["![[a.png]]", "![[b.png]]"] });
		expect(convert(doc, from, to)).toBe(
			"Costs $5 and\n> [!gallery]\n> ![[a.png]]\n> ![[b.png]]\n\n- item $x$"
		);
	});

	it("ends an expression at a blank line", () => {
		expect(extractImageEmbeds("$x\n\n![[a.png]] y$")).toEqual(["![[a.png]]"]);
	});

	// The leading price makes every math reading run.
	const hugeTables = (pipes: number) => [
		["header", "Costs $5\n\nx" + " |".repeat(pipes) + "\n- | -\n\n![[a.png]]"],
		["row", "Costs $5\n\na | b\n- | -\nx" + " |".repeat(pipes) + "\n\n![[a.png]]"],
	];

	it.each(hugeTables(150_000))("classifies a table with a huge %s without throwing", (_name, doc = "") => {
		expect(extractImageEmbeds(doc)).toEqual(["![[a.png]]"]);
		const start = doc.indexOf("![");
		expect(classifySelection(doc, start, doc.length).kind).toBe("images");
	});

	it("bounds work across many unclosed openers", () => {
		const doc = "$x ".repeat(2048) + "![[b.png]]";
		const { text, counts } = countedText(doc);
		expect(extractImageEmbeds(text)).toEqual(["![[b.png]]"]);
		expect(counts.reads + counts.searched).toBeLessThan(64 * doc.length);
	});
});

describe("buildSelectionReplacement", () => {
	it("returns null for anything but an images selection", () => {
		expect(buildSelectionReplacement("Notes ![[a.png]]", 0, 16, "gallery")).toBeNull();
		expect(buildSelectionReplacement("![[note]]", 0, 9, "gallery")).toBeNull();
	});

	it("keeps a heading after the image outside the callout, with or without the newline", () => {
		const doc = "![[a.png]]\n# Heading";
		const expected = "> [!gallery]\n> ![[a.png]]\n\n# Heading";
		expect(convert(doc, 0, 10)).toBe(expected);
		expect(convert(doc, 0, 11)).toBe(expected);
	});

	it("does not add a second blank line before blank following content", () => {
		const doc = "![[a.png]]\n\nText";
		expect(convert(doc, 0, 10)).toBe("> [!gallery]\n> ![[a.png]]\n\nText");
		expect(convert(doc, 0, 11)).toBe("> [!gallery]\n> ![[a.png]]\n\nText");
	});

	it("drops selected blank separators and preserves surrounding text", () => {
		const doc = "Intro\n\n![[a.png]]\n\n![[b.png]]\n# H\nrest";
		const from = at(doc, 2, 0);
		const to = at(doc, 5, 0);
		expect(convert(doc, from, to)).toBe(
			"Intro\n\n> [!gallery]\n> ![[a.png]]\n> ![[b.png]]\n\n# H\nrest"
		);
	});

	it("preserves CRLF", () => {
		const doc = "a\r\n![[a.png]]\r\n![[b.png]]\r\n# H\r\n";
		const from = at(doc, 1, 0);
		expect(convert(doc, from, at(doc, 2, 10))).toBe(
			"a\r\n> [!gallery]\r\n> ![[a.png]]\r\n> ![[b.png]]\r\n\r\n# H\r\n"
		);
		expect(convert(doc, from, at(doc, 3, 0))).toBe(
			"a\r\n> [!gallery]\r\n> ![[a.png]]\r\n> ![[b.png]]\r\n\r\n# H\r\n"
		);
	});

	it("converts the last line at EOF, with and without a final newline", () => {
		expect(convert("x\n![[a.png]]", 2, 12)).toBe("x\n> [!gallery]\n> ![[a.png]]");
		expect(convert("x\n![[a.png]]\n", 2, 13)).toBe("x\n> [!gallery]\n> ![[a.png]]\n");
	});

	it("separates the callout from a quote above it", () => {
		expect(convert("> quote\n![[a.png]]", 8, 18)).toBe("> quote\n\n> [!gallery]\n> ![[a.png]]");
	});

	it("uses the given callout type", () => {
		expect(convert("![[a.png]]", 0, 10, "photo-gallery")).toBe("> [!photo-gallery]\n> ![[a.png]]");
	});
});

describe("planScaffoldInsert", () => {
	it("splits a line mid-way and keeps both halves", () => {
		expect(planScaffoldInsert("abc", "def", "next", "gallery")).toEqual({
			text: "abc\n> [!gallery]\n> \n\ndef",
			cursorLine: 2,
			cursorCh: 2,
		});
	});

	it("inserts before a line at its start", () => {
		expect(planScaffoldInsert("", "abcdef", "next", "gallery")).toEqual({
			text: "> [!gallery]\n> \n\nabcdef",
			cursorLine: 1,
			cursorCh: 2,
		});
	});

	it("separates following content at line end", () => {
		const plan = planScaffoldInsert("abcdef", "", "Following line.", "gallery");
		expect(plan.text).toBe("abcdef\n> [!gallery]\n> \n");
		expect(plan.cursorLine).toBe(2);
	});

	it("fills an empty line and separates the next line", () => {
		const plan = planScaffoldInsert("", "", "Line below.", "gallery");
		expect(plan.text).toBe("> [!gallery]\n> \n");
		expect(plan.cursorLine).toBe(1);
		expect(planScaffoldInsert("", "", "", "gallery").text).toBe("> [!gallery]\n> ");
	});

	it("adds nothing after the scaffold at EOF", () => {
		expect(planScaffoldInsert("![[a.png]]", "", null, "gallery").text).toBe(
			"![[a.png]]\n> [!gallery]\n> "
		);
	});

	it("keeps the scaffold out of a quote above it", () => {
		expect(planScaffoldInsert("", "", null, "gallery", { previousLine: "> quote" })).toEqual({
			text: "\n> [!gallery]\n> ",
			cursorLine: 2,
			cursorCh: 2,
		});
		expect(planScaffoldInsert("> ab", "", null, "gallery").text).toBe("> ab\n\n> [!gallery]\n> ");
	});

	it("uses the given type and line ending", () => {
		expect(planScaffoldInsert("abc", "def", null, "photo-gallery", { eol: "\r\n" }).text).toBe(
			"abc\r\n> [!photo-gallery]\r\n> \r\n\r\ndef"
		);
	});
});

describe("fixture 02-commands", () => {
	const doc = readFileSync(new URL("./fixtures/vault/02-commands.md", import.meta.url), "utf8");
	const unclosed = readFileSync(
		new URL("./fixtures/vault/02b-commands-unclosed-fence.md", import.meta.url),
		"utf8"
	);
	// Fixture positions use 1-based editor line numbers and 0-based columns.
	const range = (text: string, a: [number, number], b: [number, number]): [number, number] => [
		at(text, a[0] - 1, a[1]),
		at(text, b[0] - 1, b[1]),
	];
	const kind = (a: [number, number], b: [number, number], text = doc) =>
		classifySelection(text, ...range(text, a, b));
	const applied = (a: [number, number], b: [number, number]) => convert(doc, ...range(doc, a, b));
	const docWith = (a: [number, number], b: [number, number], replacement: string) => {
		const [from, to] = range(doc, a, b);
		return doc.slice(0, from) + replacement + doc.slice(to);
	};

	it("S1 and S2 convert whole image lines and keep the heading outside", () => {
		const callout = "> [!gallery]\n> ![[wide.svg]]\n> ![[tall.svg]]\n\n";
		expect(applied([10, 0], [13, 0])).toBe(docWith([10, 0], [13, 0], callout));
		expect(applied([19, 0], [21, 13])).toBe(docWith([19, 0], [22, 0], callout));
	});

	it("S3 and S4 give the same document", () => {
		const s3 = applied([28, 0], [28, 13]);
		expect(s3).toBe(docWith([28, 0], [29, 0], "> [!gallery]\n> ![[wide.svg]]\n\n"));
		const s4 = applied([35, 0], [36, 0]);
		expect(s4).toBe(docWith([35, 0], [36, 0], "> [!gallery]\n> ![[wide.svg]]\n\n"));
	});

	it("S5 converts a reversed selection", () => {
		expect(kind([43, 13], [42, 0])).toEqual({
			kind: "images",
			embeds: ["![[wide.svg]]", "![[tall.svg]]"],
		});
	});

	it("S6 keeps captions and parentheses verbatim", () => {
		expect(kind([49, 0], [51, 42])).toEqual({
			kind: "images",
			embeds: [
				"![[square.svg|A caption]]",
				"![](assets/square_(1).svg)",
				"![](https://example.invalid/photo_(1).png)",
			],
		});
	});

	it("M1 to M5 offer only Copy as gallery", () => {
		const wideTall = { kind: "mixed", embeds: ["![[wide.svg]]", "![[tall.svg]]"] };
		const wide = { kind: "mixed", embeds: ["![[wide.svg]]"] };
		expect(kind([57, 0], [59, 13])).toEqual(wideTall);
		expect(kind([65, 7], [65, 20])).toEqual(wide);
		expect(kind([71, 0], [71, 27])).toEqual(wideTall);
		expect(kind([77, 0], [79, 13])).toEqual(wideTall);
		expect(kind([85, 0], [86, 13])).toEqual(wide);
	});

	it("N1 to N9 and 02b offer neither command", () => {
		const cases: [[number, number], [number, number]][] = [
			[[92, 0], [93, 15]],
			[[99, 0], [99, 8]],
			[[105, 1], [105, 36]],
			[[112, 0], [112, 13]],
			[[121, 0], [121, 13]],
			[[129, 0], [129, 13]],
			[[136, 1], [136, 14]],
			[[142, 0], [142, 14]],
			[[148, 0], [148, 17]],
		];
		for (const [a, b] of cases) expect(kind(a, b).kind, `${a.join(":")}`).toBe("none");
		expect(kind([7, 0], [7, 13], unclosed).kind).toBe("none");
	});

	it("E1 converts the last line without a final newline", () => {
		expect(applied([304, 0], [304, 15])).toBe(
			docWith([304, 0], [304, 15], "> [!gallery]\n> ![[square.svg]]")
		);
	});

	it("S7 converts image lines after a price line", () => {
		expect(applied([184, 0], [185, 13])).toBe(
			docWith([184, 0], [185, 13], "> [!gallery]\n> ![[wide.svg]]\n> ![[tall.svg]]")
		);
	});

	it("S8 converts image lines before a list item", () => {
		expect(applied([219, 0], [220, 13])).toBe(
			docWith([219, 0], [220, 13], "> [!gallery]\n> ![[wide.svg]]\n> ![[tall.svg]]\n")
		);
	});

	it("M6 to M11 copy only the images outside math", () => {
		const wide = { kind: "mixed", embeds: ["![[wide.svg]]"] };
		expect(kind([191, 0], [191, 33])).toEqual({ kind: "mixed", embeds: ["![[tall.svg]]"] });
		expect(kind([197, 0], [197, 20])).toEqual(wide);
		expect(kind([229, 0], [229, 28])).toEqual(wide);
		expect(kind([235, 0], [235, 79])).toEqual(wide);
		expect(kind([259, 0], [261, 11])).toEqual(wide);
		expect(kind([273, 0], [275, 5])).toEqual(wide);
	});

	it("N10 to N17 protect images inside math", () => {
		expect(kind([203, 0], [204, 26]).kind).toBe("none");
		expect(kind([211, 0], [211, 13]).kind).toBe("none");
		expect(kind([242, 0], [242, 13]).kind).toBe("none");
		expect(kind([252, 0], [252, 13]).kind).toBe("none");
		expect(kind([267, 0], [267, 40]).kind).toBe("none");
		expect(kind([282, 2], [282, 15]).kind).toBe("none");
		expect(kind([291, 4], [291, 17]).kind).toBe("none");
		expect(kind([298, 0], [298, 41]).kind).toBe("none");
	});
});
