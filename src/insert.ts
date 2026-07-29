/** Callout header plus one empty quoted line, ready for the first embed. */
export const GALLERY_SCAFFOLD = "> [!gallery]\n> ";

/** Obsidian's accepted image-embed formats. */
const IMAGE_EXT = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;

const EMBED = /!\[\[[^\][]*\]\]|!\[[^\]]*\]\([^)]*\)/g;

/** Image embeds found in `text`, verbatim and in order. Wiki embeds count only when
 *  their target (before any `|display` or `#anchor`) has an image extension, so note
 *  and PDF embeds in a selection are not swept into a gallery. Markdown `![](...)`
 *  embeds are always images by construction. */
export function extractImageEmbeds(text: string): string[] {
	return (text.match(EMBED) ?? []).filter((embed) => {
		if (!embed.startsWith("![[")) return true;
		const target = embed.slice(3, -2).split(/[|#]/)[0];
		return IMAGE_EXT.test(target);
	});
}

/** A default (token-less) gallery callout with one quoted line per embed. */
export function buildGalleryCallout(embeds: string[]): string {
	return ["> [!gallery]", ...embeds.map((embed) => `> ${embed}`)].join("\n");
}
