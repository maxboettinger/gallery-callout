import { describe, expect, it } from "vitest";
import {
	DEFAULT_CALLOUT_TYPE,
	balancedPadding,
	carouselControlsWanted,
	carouselIndex,
	carouselOffset,
	deriveCaption,
	imagePosition,
	isOwnedGalleryContent,
	lightboxAlt,
	nextFocusIndex,
	normalizeCalloutType,
	parseGalleryMeta,
	validateCalloutType,
	type GalleryNode,
} from "../src/options";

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
		expect(parseGalleryMeta(null)).toEqual({ mode: null, columns: null, height: null, title: false });
		expect(parseGalleryMeta(undefined)).toEqual({ mode: null, columns: null, height: null, title: false });
		expect(parseGalleryMeta("  ")).toEqual({ mode: null, columns: null, height: null, title: false });
	});

	it("parses a single mode token", () => {
		expect(parseGalleryMeta("masonry").mode).toBe("masonry");
		expect(parseGalleryMeta("carousel").mode).toBe("carousel");
		expect(parseGalleryMeta("grid").mode).toBe("grid");
	});

	it("parses combined tokens in any order", () => {
		expect(parseGalleryMeta("tall masonry 4")).toEqual({ mode: "masonry", columns: 4, height: "tall", title: false });
		expect(parseGalleryMeta("2 grid")).toEqual({ mode: "grid", columns: 2, height: null, title: false });
	});

	it("ignores unknown tokens and out-of-range columns", () => {
		expect(parseGalleryMeta("banana 9 1 7")).toEqual({ mode: null, columns: null, height: null, title: false });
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

describe("parseGalleryMeta title token", () => {
	it("sets title alone", () => {
		expect(parseGalleryMeta("title")).toEqual({ mode: null, columns: null, height: null, title: true });
	});

	it("parses title in any position beside other tokens", () => {
		const expected = { mode: "masonry", columns: 4, height: "tall", title: true };
		expect(parseGalleryMeta("title masonry 4 tall")).toEqual(expected);
		expect(parseGalleryMeta("masonry 4 title tall")).toEqual(expected);
		expect(parseGalleryMeta("masonry 4 tall title")).toEqual(expected);
	});

	it("is case-insensitive and tolerates extra whitespace", () => {
		expect(parseGalleryMeta("  TiTlE  ").title).toBe(true);
		expect(parseGalleryMeta("Plain TITLE").title).toBe(true);
	});

	it("keeps plain, tile and fit out of the parsed options (CSS only)", () => {
		expect(parseGalleryMeta("plain tile fit")).toEqual({ mode: null, columns: null, height: null, title: false });
		expect(parseGalleryMeta("fit tile title")).toEqual({ mode: null, columns: null, height: null, title: true });
	});

	it("matches whole tokens only", () => {
		expect(parseGalleryMeta("titles subtitle title2").title).toBe(false);
	});

	it("does not disturb mode precedence", () => {
		expect(parseGalleryMeta("title carousel masonry grid").mode).toBe("carousel");
	});
});

describe("normalizeCalloutType", () => {
	it("defaults to gallery", () => {
		expect(DEFAULT_CALLOUT_TYPE).toBe("gallery");
	});

	it("trims and lowercases a bare name", () => {
		expect(normalizeCalloutType("gallery")).toBe("gallery");
		expect(normalizeCalloutType("  Photo-Gallery  ")).toBe("photo-gallery");
		expect(normalizeCalloutType("my_type2")).toBe("my_type2");
		expect(normalizeCalloutType("2024")).toBe("2024");
	});

	it("accepts one complete [!name] wrapper", () => {
		expect(normalizeCalloutType("[!gallery]")).toBe("gallery");
		expect(normalizeCalloutType(" [!Photo-Gallery] ")).toBe("photo-gallery");
	});

	it("rejects empty and blank input", () => {
		expect(normalizeCalloutType("")).toBeNull();
		expect(normalizeCalloutType("   ")).toBeNull();
		expect(normalizeCalloutType("[!]")).toBeNull();
		expect(normalizeCalloutType("[! ]")).toBeNull();
	});

	it("rejects malformed names and wrappers", () => {
		for (const bad of [
			"-gallery",
			"_gallery",
			"photo gallery",
			"[!photo gallery]",
			"[! gallery]",
			"[!gallery",
			"!gallery]",
			"[gallery]",
			"!gallery",
			"[!!gallery]",
			"[![!gallery]]",
			"[!gallery]]",
			"[!gallery][!photo]",
			"gallery!",
			"gal.lery",
			"galérie",
			"画廊",
			"a/b",
		]) {
			expect(normalizeCalloutType(bad), bad).toBeNull();
		}
	});

	it("rejects metadata, fold markers and trailing titles", () => {
		expect(normalizeCalloutType("gallery|masonry")).toBeNull();
		expect(normalizeCalloutType("[!gallery|masonry]")).toBeNull();
		expect(normalizeCalloutType("[!gallery]+")).toBeNull();
		expect(normalizeCalloutType("[!gallery]- Trip")).toBeNull();
		expect(normalizeCalloutType("> [!gallery]")).toBeNull();
	});

	it("rejects non-string input", () => {
		for (const bad of [undefined, null, 0, 42, true, {}, [], ["gallery"]]) {
			expect(normalizeCalloutType(bad)).toBeNull();
		}
	});
});

describe("validateCalloutType", () => {
	it("shows a validation error for cleared, incomplete and malformed edits", () => {
		for (const value of ["", "  ", "[!photo", "photo gallery", "gallery|grid"]) {
			expect(validateCalloutType(value), value).toBeTruthy();
		}
	});

	it("accepts the same bare names and complete wrappers as saved settings", () => {
		expect(validateCalloutType("photo-gallery")).toBeUndefined();
		expect(validateCalloutType(" [!Photo-Gallery] ")).toBeUndefined();
	});
});

describe("isOwnedGalleryContent", () => {
	const image: GalleryNode = { kind: "image" };
	const linked: GalleryNode = { kind: "linked-image" };
	const br: GalleryNode = { kind: "break" };
	const text = (value: string): GalleryNode => ({ kind: "text", text: value });
	const other: GalleryNode = { kind: "other" };

	it("accepts images and linked images", () => {
		expect(isOwnedGalleryContent([image])).toBe(true);
		expect(isOwnedGalleryContent([linked])).toBe(true);
		expect(isOwnedGalleryContent([image, linked, image])).toBe(true);
	});

	it("permits breaks and whitespace-only text beside images", () => {
		expect(isOwnedGalleryContent([image, br, image])).toBe(true);
		expect(isOwnedGalleryContent([br, image, br])).toBe(true);
		expect(isOwnedGalleryContent([image, text("\n"), linked, text("  \t\n"), image])).toBe(true);
		expect(isOwnedGalleryContent([image, text(""), image])).toBe(true);
	});

	it("rejects empty content", () => {
		expect(isOwnedGalleryContent([])).toBe(false);
	});

	it("requires at least one image", () => {
		expect(isOwnedGalleryContent([br])).toBe(false);
		expect(isOwnedGalleryContent([text("  ")])).toBe(false);
		expect(isOwnedGalleryContent([br, text("\n"), br])).toBe(false);
	});

	it("rejects prose", () => {
		expect(isOwnedGalleryContent([text("Trip notes")])).toBe(false);
		expect(isOwnedGalleryContent([image, text("caption"), image])).toBe(false);
		expect(isOwnedGalleryContent([image, text(" x ")])).toBe(false);
	});

	it("rejects other nodes anywhere", () => {
		expect(isOwnedGalleryContent([other])).toBe(false);
		expect(isOwnedGalleryContent([image, other])).toBe(false);
		expect(isOwnedGalleryContent([other, image, br])).toBe(false);
	});
});

describe("carouselControlsWanted", () => {
	it("requires multiple carousel slides", () => {
		expect(carouselControlsWanted("carousel", 1)).toBe(false);
		expect(carouselControlsWanted("carousel", 2)).toBe(true);
	});

	it("keeps other layouts free of controls regardless of count", () => {
		expect(carouselControlsWanted("grid", 3)).toBe(false);
		expect(carouselControlsWanted("masonry", 4)).toBe(false);
	});
});

describe("imagePosition", () => {
	it("announces one-based positions, including the first and last slides", () => {
		expect(imagePosition(0, 5)).toBe("Image 1 of 5");
		expect(imagePosition(1, 5)).toBe("Image 2 of 5");
		expect(imagePosition(4, 5)).toBe("Image 5 of 5");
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

	it("uses the measured stride (width plus gap)", () => {
		expect(carouselIndex(408, 400, 8)).toBe(1);
		expect(carouselIndex(816, 400, 8)).toBe(2);
		expect(carouselIndex(10200, 400, 8)).toBe(25);
		expect(carouselIndex(10200, 400)).toBe(26);
	});

	it("uses the absolute offset for right-to-left (negative) scroll positions", () => {
		expect(carouselIndex(-816, 400, 8)).toBe(2);
		expect(carouselIndex(-10200, 400, 8)).toBe(25);
		expect(carouselIndex(-400, 400)).toBe(1);
	});

	it("keeps the zero-width guard with a gap and ignores a negative or invalid gap", () => {
		expect(carouselIndex(500, 0, 8)).toBe(0);
		expect(carouselIndex(400, 400, -50)).toBe(1);
		expect(carouselIndex(400, 400, NaN)).toBe(1);
	});
});

describe("carouselOffset", () => {
	it("returns the left-to-right offset of a page", () => {
		expect(carouselOffset(0, 400, 8, false)).toBe(0);
		expect(carouselOffset(2, 400, 8, false)).toBe(816);
		expect(carouselOffset(25, 400, 8, false)).toBe(10200);
	});

	it("returns a negative offset for right-to-left", () => {
		expect(carouselOffset(2, 400, 8, true)).toBe(-816);
		expect(carouselOffset(25, 400, 8, true)).toBe(-10200);
	});

	it("never returns negative zero", () => {
		expect(Object.is(carouselOffset(0, 400, 8, true), 0)).toBe(true);
	});

	it("round-trips through carouselIndex in both directions", () => {
		for (const rtl of [false, true]) {
			for (const index of [0, 1, 2, 25]) {
				expect(carouselIndex(carouselOffset(index, 400, 8, rtl), 400, 8)).toBe(index);
			}
		}
	});

	it("is safe against a zero-width viewport and an invalid gap", () => {
		expect(carouselOffset(3, 0, 8, false)).toBe(0);
		expect(carouselOffset(3, 0, 8, true)).toBe(0);
		expect(carouselOffset(2, 400, -8, false)).toBe(800);
		expect(carouselOffset(2, 400, NaN, true)).toBe(-800);
	});
});

describe("nextFocusIndex", () => {
	it("stays on the only button in both directions", () => {
		expect(nextFocusIndex(0, 1, false)).toBe(0);
		expect(nextFocusIndex(0, 1, true)).toBe(0);
	});

	it("moves forward and wraps to the start", () => {
		expect(nextFocusIndex(0, 3, false)).toBe(1);
		expect(nextFocusIndex(1, 3, false)).toBe(2);
		expect(nextFocusIndex(2, 3, false)).toBe(0);
	});

	it("moves backwards and wraps to the end", () => {
		expect(nextFocusIndex(2, 3, true)).toBe(1);
		expect(nextFocusIndex(1, 3, true)).toBe(0);
		expect(nextFocusIndex(0, 3, true)).toBe(2);
	});

	it("enters the list from outside (index -1 or out of range)", () => {
		expect(nextFocusIndex(-1, 3, false)).toBe(0);
		expect(nextFocusIndex(-1, 3, true)).toBe(2);
		expect(nextFocusIndex(7, 3, false)).toBe(0);
		expect(nextFocusIndex(7, 3, true)).toBe(2);
	});

	it("returns -1 when there is nothing to focus", () => {
		expect(nextFocusIndex(0, 0, false)).toBe(-1);
		expect(nextFocusIndex(-1, 0, true)).toBe(-1);
	});
});

describe("lightboxAlt", () => {
	it("uses the caption when present", () => {
		expect(lightboxAlt("Login screen v2", 0, 3)).toBe("Login screen v2");
		expect(lightboxAlt("  Harbour  ", 1, 3)).toBe("Harbour");
	});

	it("falls back to the position in the gallery", () => {
		expect(lightboxAlt("", 1, 3)).toBe("Image 2 of 3");
		expect(lightboxAlt("   ", 0, 5)).toBe("Image 1 of 5");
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

	it("keeps real numeric alt text", () => {
		expect(deriveCaption("2024", "attachments/shot.png")).toBe("2024");
		expect(deriveCaption("300", "https://x.com/a.jpg")).toBe("300");
	});

	it("still suppresses a numeric filename echo", () => {
		expect(deriveCaption("2024.png", "attachments/2024.png")).toBe("");
		expect(deriveCaption("2024", "attachments/2024.png")).toBe("");
	});
});
