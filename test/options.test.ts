import { describe, expect, it } from "vitest";
import { balancedPadding, carouselIndex, deriveCaption, parseGalleryMeta } from "../src/options";

describe("balancedPadding", () => {
	it("returns the side padding when the top padding is smaller", () => {
		expect(balancedPadding(4, 16)).toBe(16);
		expect(balancedPadding(0, 12)).toBe(12);
	});

	it("returns null when the top padding is already sufficient", () => {
		expect(balancedPadding(16, 16)).toBeNull();
		expect(balancedPadding(20, 16)).toBeNull();
		expect(balancedPadding(0, 0)).toBeNull();
	});

	it("returns null for unparsable computed values (detached DOM)", () => {
		expect(balancedPadding(NaN, 16)).toBeNull();
		expect(balancedPadding(4, NaN)).toBeNull();
	});
});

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

describe("carouselIndex", () => {
	it("maps a scroll offset to the nearest page index", () => {
		expect(carouselIndex(0, 400)).toBe(0);
		expect(carouselIndex(400, 400)).toBe(1);
		expect(carouselIndex(1200, 400)).toBe(3);
	});

	it("rounds to the nearest page mid-scroll", () => {
		expect(carouselIndex(190, 400)).toBe(0);
		expect(carouselIndex(210, 400)).toBe(1);
	});

	it("is safe against a zero-width viewport (hidden/detached content)", () => {
		expect(carouselIndex(500, 0)).toBe(0);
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
