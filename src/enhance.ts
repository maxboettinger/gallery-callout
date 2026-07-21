import { MarkdownPostProcessorContext, MarkdownRenderChild, setIcon } from "obsidian";
import { deriveCaption, parseGalleryMeta } from "./options";
import type { GallerySettings } from "./settings";

/** Top-level gallery items: internal-embed spans and bare remote imgs (not imgs inside embeds). */
export function galleryItems(content: HTMLElement): HTMLElement[] {
	return Array.from(content.querySelectorAll<HTMLElement>(".internal-embed, img")).filter(
		(el) => !(el.instanceOf(HTMLImageElement) && el.closest(".internal-embed"))
	);
}

export function galleryPostProcessor(
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext,
	settings: GallerySettings
): void {
	const callouts = el.matches('.callout[data-callout="gallery"]')
		? [el]
		: Array.from(el.querySelectorAll<HTMLElement>('.callout[data-callout="gallery"]'));
	for (const callout of callouts) {
		if (callout.hasClass("gc-enhanced")) continue;
		callout.addClass("gc-enhanced");
		ctx.addChild(new GalleryEnhancer(callout, settings));
	}
}

class GalleryEnhancer extends MarkdownRenderChild {
	constructor(
		containerEl: HTMLElement,
		private readonly settings: GallerySettings
	) {
		super(containerEl);
	}

	onload(): void {
		try {
			this.hideAutoTitle();
			this.wrapWithCaptions();
			const mode =
				parseGalleryMeta(this.containerEl.getAttribute("data-callout-metadata")).mode ??
				this.settings.defaultMode;
			if (mode === "carousel") this.buildCarouselControls();
		} catch (error) {
			console.error("gallery-callout: enhancement failed", error);
		}
	}

	private hideAutoTitle(): void {
		const inner = this.containerEl.querySelector(".callout-title-inner");
		if (inner?.textContent?.trim() === "Gallery") this.containerEl.addClass("gc-no-title");
	}

	private wrapWithCaptions(): void {
		const content = this.containerEl.querySelector<HTMLElement>(".callout-content");
		if (!content) return;
		for (const item of galleryItems(content)) {
			if (item.parentElement?.hasClass("gc-item")) continue;
			const alt = item.getAttribute("alt");
			const src = item.getAttribute("src");
			const caption = deriveCaption(alt, src);
			if (!caption) continue;
			const wrapper = createSpan({ cls: "gc-item" });
			item.replaceWith(wrapper);
			wrapper.appendChild(item);
			wrapper.createSpan({ cls: "gc-caption", text: caption });
		}
	}

	private buildCarouselControls(): void {
		const content = this.containerEl.querySelector<HTMLElement>(".callout-content");
		if (!content) return;
		const count = galleryItems(content).length;
		if (count < 2) return;

		const prev = this.containerEl.createEl("button", {
			cls: "gc-nav gc-prev",
			attr: { "aria-label": "Previous image" },
		});
		setIcon(prev, "chevron-left");
		const next = this.containerEl.createEl("button", {
			cls: "gc-nav gc-next",
			attr: { "aria-label": "Next image" },
		});
		setIcon(next, "chevron-right");

		const dotsEl = this.containerEl.createDiv({ cls: "gc-dots" });
		const dots: HTMLElement[] = [];
		for (let i = 0; i < count; i++) {
			const dot = dotsEl.createEl("button", {
				cls: "gc-dot",
				attr: { "aria-label": `Go to image ${i + 1}` },
			});
			this.registerDomEvent(dot, "click", () =>
				content.scrollTo({ left: i * content.clientWidth, behavior: "smooth" })
			);
			dots.push(dot);
		}

		const currentIndex = (): number =>
			Math.round(content.scrollLeft / Math.max(1, content.clientWidth));
		const updateDots = (): void => {
			const i = currentIndex();
			dots.forEach((dot, di) => dot.toggleClass("gc-active", di === i));
		};
		updateDots();

		this.registerDomEvent(prev, "click", () =>
			content.scrollBy({ left: -content.clientWidth, behavior: "smooth" })
		);
		this.registerDomEvent(next, "click", () =>
			content.scrollBy({ left: content.clientWidth, behavior: "smooth" })
		);
		this.registerDomEvent(content, "scroll", updateDots);
	}
}
