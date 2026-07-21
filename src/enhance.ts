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
	/** Elements this instance created, tracked so onunload can remove them precisely
	 *  instead of guessing at what belongs to the plugin. */
	private navPrev: HTMLElement | null = null;
	private navNext: HTMLElement | null = null;
	private dotsEl: HTMLElement | null = null;
	private readonly wrappedItems: HTMLElement[] = [];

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

	// registerDomEvent listeners (nav buttons, dots, carousel scroll) are auto-cleaned by
	// MarkdownRenderChild/Component on unload; everything else we created by hand (nav
	// buttons, dots container, caption wrappers, and the classes below) has to be undone
	// here, or disabling/reloading the plugin leaves orphaned unstyled DOM behind.
	onunload(): void {
		try {
			this.navPrev?.remove();
			this.navNext?.remove();
			this.dotsEl?.remove();
			this.navPrev = null;
			this.navNext = null;
			this.dotsEl = null;

			for (const wrapper of this.wrappedItems) {
				const item = wrapper.firstElementChild;
				if (item) wrapper.replaceWith(item);
				else wrapper.remove();
			}
			this.wrappedItems.length = 0;

			this.containerEl.removeClass("gc-no-title", "gc-enhanced");
		} catch (error) {
			console.error("gallery-callout: cleanup failed", error);
		}
	}

	private hideAutoTitle(): void {
		const inner = this.containerEl.querySelector(".callout-title-inner");
		// Obsidian auto-fills an untitled callout's title with the capitalized callout
		// type, i.e. exactly "Gallery" (not localized). We can't distinguish that
		// auto-title from a deliberately typed title of "Gallery", so this exact-match
		// heuristic hides both — a documented, deliberate trade-off (see README's
		// "Known limitations").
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
			this.wrappedItems.push(wrapper);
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
		this.navPrev = prev;
		this.navNext = next;

		const dotsEl = this.containerEl.createDiv({ cls: "gc-dots" });
		this.dotsEl = dotsEl;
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
