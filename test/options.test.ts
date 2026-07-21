import { describe, expect, it } from "vitest";
import { deriveCaption, parseGalleryMeta } from "../src/options";

describe("parseGalleryMeta", () => {
	it("returns all-null options for missing/empty metadata", () => {
		expect(parseGalleryMeta(null)).toEqual({ mode: null, columns: null, height: null });
		expect(parseGalleryMeta(undefined)).toEqual({ mode: null, columns: null, height: null });
		expect(parseGalleryMeta("  ")).toEqual({ mode: null, columns: null, height: null });
	});

	it("parses a single mode token", () => {
		expect(parseGalleryMeta("masonry").mode).toBe("masonry");
		expect(parseGalleryMeta("carousel").mode).toBe("carousel");
		expect(parseGalleryMeta("grid").mode).toBe("grid");
	});

	it("parses combined tokens in any order", () => {
		expect(parseGalleryMeta("tall masonry 4")).toEqual({ mode: "masonry", columns: 4, height: "tall" });
		expect(parseGalleryMeta("2 grid")).toEqual({ mode: "grid", columns: 2, height: null });
	});

	it("ignores unknown tokens and out-of-range columns", () => {
		expect(parseGalleryMeta("banana 9 1 7")).toEqual({ mode: null, columns: null, height: null });
	});

	it("is case-insensitive", () => {
		expect(parseGalleryMeta("Carousel TALL").mode).toBe("carousel");
		expect(parseGalleryMeta("Carousel TALL").height).toBe("tall");
	});

	it("resolves multiple mode tokens by fixed precedence: carousel > masonry > grid", () => {
		expect(parseGalleryMeta("carousel grid").mode).toBe("carousel");
		expect(parseGalleryMeta("grid masonry").mode).toBe("masonry");
		expect(parseGalleryMeta("carousel masonry grid").mode).toBe("carousel");
	});
});

describe("deriveCaption", () => {
	it("returns empty string for missing or blank alt", () => {
		expect(deriveCaption(null, "a.png")).toBe("");
		expect(deriveCaption("   ", "a.png")).toBe("");
	});

	it("suppresses Obsidian's filename-echo alt on local embeds", () => {
		expect(deriveCaption("Pasted image 123.png", "attachments/Pasted image 123.png")).toBe("");
		expect(deriveCaption("Pasted image 123", "attachments/Pasted image 123.png")).toBe("");
		expect(deriveCaption("a.png", "a.png")).toBe("");
	});

	it("suppresses url-echo alt on remote images", () => {
		expect(deriveCaption("https://x.com/a.jpg", "https://x.com/a.jpg")).toBe("");
	});

	it("keeps real captions", () => {
		expect(deriveCaption("Login screen v2", "attachments/shot.png")).toBe("Login screen v2");
		expect(deriveCaption("Design mock", "https://x.com/a.jpg")).toBe("Design mock");
	});

	it("keeps alt when src is null", () => {
		expect(deriveCaption("Whatever", null)).toBe("Whatever");
	});
});
