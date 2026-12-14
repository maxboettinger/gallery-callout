export type GalleryMode = "grid" | "masonry" | "carousel";
export type ThumbHeight = "short" | "medium" | "tall";

export interface GalleryOptions {
	mode: GalleryMode | null;
	columns: number | null;
	height: ThumbHeight | null;
	/** `title` token: force the callout title visible. */
	title: boolean;
}

const MODES: readonly string[] = ["grid", "masonry", "carousel"];
const HEIGHTS: readonly string[] = ["short", "medium", "tall"];
// Fixed precedence for degenerate metadata with multiple mode tokens (e.g. "carousel
// grid"), matching the CSS stylesheet's source order (grid rules, then masonry, then
// carousel) so JS-derived state (e.g. carousel controls) agrees with what the CSS
// actually renders.
const MODE_PRECEDENCE: readonly GalleryMode[] = ["carousel", "masonry", "grid"];

/** Parse the space-separated option tokens from data-callout-metadata. Unknown tokens are ignored.
 *  `plain`, `tile` and `fit` are CSS-only and deliberately not parsed here. */
export function parseGalleryMeta(meta: string | null | undefined): GalleryOptions {
	const opts: GalleryOptions = { mode: null, columns: null, height: null, title: false };
	if (!meta) return opts;
	const matchedModes: GalleryMode[] = [];
	for (const token of meta.trim().toLowerCase().split(/\s+/)) {
		if (MODES.includes(token)) matchedModes.push(token as GalleryMode);
		else if (HEIGHTS.includes(token)) opts.height = token as ThumbHeight;
		else if (/^[2-6]$/.test(token)) opts.columns = Number(token);
		else if (token === "title") opts.title = true;
	}
	for (const mode of MODE_PRECEDENCE) {
		if (matchedModes.includes(mode)) {
			opts.mode = mode;
			break;
		}
	}
	return opts;
}

/** Themes may give callout content less padding on one edge than on its sides (top:
 *  tuned to sit under a visible title band; bottom: e.g. Primary's raised-edge shadow),
 *  which reads as cramped next to hard-edged images. Given an edge's computed padding
 *  and the side padding (px), returns the edge padding that restores symmetry, or null
 *  when no correction is needed. NaN inputs (detached DOM yields unparsable computed
 *  styles) return null. */
export function balancedPadding(edge: number, side: number): number | null {
	if (!Number.isFinite(edge) || !Number.isFinite(side)) return null;
	return edge < side ? side : null;
}

/** The callout type that gets plugin treatment until the user changes it. */
export const DEFAULT_CALLOUT_TYPE = "gallery";

const CALLOUT_TYPE_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

/** Normalize a user-entered callout type: trim, lowercase, accept a bare name or one
 *  complete `[!name]` wrapper. Returns null for anything else (non-string, empty,
 *  metadata, fold markers, titles). Only a missing settings key gets the default;
 *  callers must not substitute it for null. */
export function normalizeCalloutType(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	let name = raw.trim().toLowerCase();
	const wrapped = /^\[!([^\]]*)\]$/.exec(name);
	if (wrapped) name = wrapped[1] ?? "";
	return CALLOUT_TYPE_PATTERN.test(name) ? name : null;
}

/** Both settings renderers show the same error before an edit can be applied. */
export function validateCalloutType(value: string): string | undefined {
	if (normalizeCalloutType(value) === null) {
		return "Enter a name such as photo-gallery or [!photo-gallery], without options or a title.";
	}
}

/** DOM-free description of one child of a callout's rendered content. The enhancer maps
 *  real nodes onto this: `image` is an owned image embed (also a broken or unresolved
 *  one), `linked-image` an image wrapped in a link, `break` a `<br>`, `text` a text
 *  node, `other` anything else (note or PDF embed, nested callout, list, and so on). */
export type GalleryNode =
	| { kind: "image" }
	| { kind: "linked-image" }
	| { kind: "break" }
	| { kind: "text"; text: string }
	| { kind: "other" };

/** True when the content is an image-only body: at least one image item, with only
 *  breaks and whitespace-only text beside them. Prose and other nodes leave the
 *  callout native. */
export function isOwnedGalleryContent(nodes: readonly GalleryNode[]): boolean {
	let images = 0;
	for (const node of nodes) {
		switch (node.kind) {
			case "image":
			case "linked-image":
				images++;
				break;
			case "break":
				break;
			case "text":
				if (node.text.trim() !== "") return false;
				break;
			default:
				return false;
		}
	}
	return images > 0;
}

export function carouselControlsWanted(mode: GalleryMode, count: number): boolean {
	return mode === "carousel" && count >= 2;
}

/** Layout gap as a safe non-negative number. */
function safeGap(gap: number): number {
	return Number.isFinite(gap) && gap > 0 ? gap : 0;
}

/** Nearest carousel page index for a scroll offset. The stride is the viewport width
 *  plus the measured gap. The offset is taken as an absolute value, so the negative
 *  scroll positions of right-to-left layouts map to the same indexes. A non-positive
 *  viewport width (hidden or detached content) yields 0 rather than a division blow-up. */
export function carouselIndex(scrollLeft: number, viewportWidth: number, gap = 0): number {
	if (!(viewportWidth > 0)) return 0;
	return Math.round(Math.abs(scrollLeft) / (viewportWidth + safeGap(gap)));
}

/** Scroll offset of a carousel page: index times the stride, negated for right-to-left.
 *  Returns 0 (never -0) for a non-positive viewport width or index 0. */
export function carouselOffset(index: number, viewportWidth: number, gap: number, rtl: boolean): number {
	if (!(viewportWidth > 0) || index === 0) return 0;
	const offset = index * (viewportWidth + safeGap(gap));
	return rtl ? -offset : offset;
}

/** Index of the next focus stop in a trapped list of `count` buttons, wrapping both
 *  ways. A current index outside the list (-1 when focus is elsewhere) enters at the
 *  start going forward and at the end going backwards. Returns -1 when `count` is 0. */
export function nextFocusIndex(current: number, count: number, backwards: boolean): number {
	if (count <= 0) return -1;
	if (current < 0 || current >= count) return backwards ? count - 1 : 0;
	return (current + (backwards ? count - 1 : 1)) % count;
}

export function imagePosition(index: number, count: number): string {
	return `Image ${index + 1} of ${count}`;
}

/** Accessible description for a lightbox image: its caption, else its position. */
export function lightboxAlt(caption: string, index: number, count: number): string {
	return caption.trim() || imagePosition(index, count);
}

/** Returns a human caption, or "" when alt is just the filename/url echo Obsidian auto-fills. */
export function deriveCaption(alt: string | null, src: string | null): string {
	const caption = alt?.trim() ?? "";
	if (!caption) return "";
	if (!src) return caption;
	const base = src.split("/").pop() ?? src;
	const noExt = base.replace(/\.[a-z0-9]+$/i, "");
	if (caption === src || caption === base || caption === noExt) return "";
	return caption;
}
