export type GalleryMode = "grid" | "masonry" | "carousel";
export type ThumbHeight = "short" | "medium" | "tall";

export interface GalleryOptions {
	mode: GalleryMode | null;
	columns: number | null;
	height: ThumbHeight | null;
}

const MODES: readonly string[] = ["grid", "masonry", "carousel"];
const HEIGHTS: readonly string[] = ["short", "medium", "tall"];

/** Parse the space-separated option tokens from data-callout-metadata. Unknown tokens are ignored. */
export function parseGalleryMeta(meta: string | null | undefined): GalleryOptions {
	const opts: GalleryOptions = { mode: null, columns: null, height: null };
	if (!meta) return opts;
	for (const token of meta.trim().toLowerCase().split(/\s+/)) {
		if (MODES.includes(token)) opts.mode = token as GalleryMode;
		else if (HEIGHTS.includes(token)) opts.height = token as ThumbHeight;
		else if (/^[2-6]$/.test(token)) opts.columns = Number(token);
	}
	return opts;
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
