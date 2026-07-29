export type GalleryMode = "grid" | "masonry" | "carousel";
export type ThumbHeight = "short" | "medium" | "tall";

export interface GalleryOptions {
	mode: GalleryMode | null;
	columns: number | null;
	height: ThumbHeight | null;
}

const MODES: readonly string[] = ["grid", "masonry", "carousel"];
const HEIGHTS: readonly string[] = ["short", "medium", "tall"];
// Fixed precedence for degenerate metadata with multiple mode tokens (e.g. "carousel
// grid"), matching the CSS stylesheet's source order (grid rules, then masonry, then
// carousel) so JS-derived state (e.g. carousel controls) agrees with what the CSS
// actually renders.
const MODE_PRECEDENCE: readonly GalleryMode[] = ["carousel", "masonry", "grid"];

/** Parse the space-separated option tokens from data-callout-metadata. Unknown tokens are ignored. */
export function parseGalleryMeta(meta: string | null | undefined): GalleryOptions {
	const opts: GalleryOptions = { mode: null, columns: null, height: null };
	if (!meta) return opts;
	const matchedModes: GalleryMode[] = [];
	for (const token of meta.trim().toLowerCase().split(/\s+/)) {
		if (MODES.includes(token)) matchedModes.push(token as GalleryMode);
		else if (HEIGHTS.includes(token)) opts.height = token as ThumbHeight;
		else if (/^[2-6]$/.test(token)) opts.columns = Number(token);
	}
	for (const mode of MODE_PRECEDENCE) {
		if (matchedModes.includes(mode)) {
			opts.mode = mode;
			break;
		}
	}
	return opts;
}

/** Hiding a callout's title removes the headroom that themes which pad the title bar
 *  (rather than the .callout box) rely on, leaving content cramped against the top
 *  edge. Given the content's computed top and side padding (px), returns the top
 *  padding that restores symmetry, or null when no correction is needed. NaN inputs
 *  (detached DOM yields unparsable computed styles) return null. */
export function balancedPaddingTop(top: number, left: number): number | null {
	if (!Number.isFinite(top) || !Number.isFinite(left)) return null;
	return top < left ? left : null;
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
