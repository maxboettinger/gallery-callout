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

/** Nearest carousel page index for a scroll offset. A non-positive viewport width
 *  (hidden or detached content) yields 0 rather than a division blow-up. */
export function carouselIndex(scrollLeft: number, viewportWidth: number): number {
	if (viewportWidth <= 0) return 0;
	return Math.round(scrollLeft / viewportWidth);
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
