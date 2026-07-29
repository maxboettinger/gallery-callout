import { describe, expect, it } from "vitest";
import { buildGalleryCallout, extractImageEmbeds, GALLERY_SCAFFOLD } from "../src/insert";

describe("GALLERY_SCAFFOLD", () => {
	it("is a callout header plus one empty quoted line", () => {
		expect(GALLERY_SCAFFOLD).toBe("> [!gallery]\n> ");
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

	it("extracts markdown images verbatim", () => {
		expect(extractImageEmbeds("![](https://example.com/a.jpg)")).toEqual([
			"![](https://example.com/a.jpg)",
		]);
		expect(extractImageEmbeds("![alt text](https://example.com/a)")).toEqual([
			"![alt text](https://example.com/a)",
		]);
	});

	it("extracts multiple embeds in order of appearance from mixed text", () => {
		const text = "intro ![[a.png]] middle\n![](https://x.test/b.jpg) and ![[c.webp|cap]] end";
		expect(extractImageEmbeds(text)).toEqual([
			"![[a.png]]",
			"![](https://x.test/b.jpg)",
			"![[c.webp|cap]]",
		]);
	});

	it("is case-insensitive about image extensions", () => {
		expect(extractImageEmbeds("![[SHOT.PNG]]")).toEqual(["![[SHOT.PNG]]"]);
	});
});

describe("buildGalleryCallout", () => {
	it("wraps a single embed in a default gallery callout", () => {
		expect(buildGalleryCallout(["![[a.png]]"])).toBe("> [!gallery]\n> ![[a.png]]");
	});

	it("puts each embed on its own quoted line", () => {
		expect(buildGalleryCallout(["![[a.png]]", "![](https://x.test/b.jpg)"])).toBe(
			"> [!gallery]\n> ![[a.png]]\n> ![](https://x.test/b.jpg)"
		);
	});
});
