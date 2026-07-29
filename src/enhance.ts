import { MarkdownPostProcessorContext, MarkdownRenderChild, setIcon } from "obsidian";
import { balancedPadding, deriveCaption, parseGalleryMeta } from "./options";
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

/** Strip all enhancement DOM from a single rendered gallery callout: removes the nav
 *  buttons and dots container, unwraps .gc-item caption wrappers (putting the embed/img
 *  back and dropping the caption), and clears the marker classes. Shared by
 *  GalleryEnhancer.onunload (single callout, DOM detach / re-render) and
 *  cleanupEnhancedGalleries (every open callout, plugin disable/unload). */
function unenhanceCallout(callout: HTMLElement): void {
	for (const el of Array.from(callout.querySelectorAll<HTMLElement>(".gc-nav, .gc-dots"))) {
		el.remove();
	}
	for (const wrapper of Array.from(callout.querySelectorAll<HTMLElement>(".gc-item"))) {
		const item = wrapper.firstElementChild;
		if (item) wrapper.replaceWith(item);
		else wrapper.remove();
	}
	callout.removeClass("gc-no-title", "gc-enhanced");
}

/** Themes may give callout content asymmetric padding that reads as cramped next to
 *  hard-edged images: the top is tuned to sit under a visible title band (which the
 *  plugin hides for auto-titled galleries), and the bottom can be reduced for effects
 *  like Primary's raised-edge shadow. No pure-CSS fix exists (the needed value is the
 *  content's themed side padding, which CSS cannot read), and per-callout inline styles
 *  don't survive Live Preview's DOM cloning of rendered callout widgets. So: measure
 *  the theme once via a hidden probe callout and publish corrections as body-level
 *  state (var + gate class per edge) for stylesheet rules to consume — classes/vars on
 *  body reach clones too. The top correction applies only to titleless galleries (a
 *  visible title band provides the headroom); the bottom one to all galleries. On the
 *  default theme the content padding is 0 on all sides (the .callout box carries the
 *  padding), so no corrections are published and the rules stay inert. Call on plugin
 *  load and on "css-change". */
export function applyGalleryPadState(): void {
	const probe = document.body.createDiv({ cls: "markdown-rendered" });
	probe.setCssStyles({ position: "absolute", visibility: "hidden", pointerEvents: "none" });
	const callout = probe.createDiv({ cls: "callout", attr: { "data-callout": "gallery" } });
	const content = callout.createDiv({ cls: "callout-content" });
	const style = getComputedStyle(content);
	const side = parseFloat(style.paddingLeft);
	const top = balancedPadding(parseFloat(style.paddingTop), side);
	const bottom = balancedPadding(parseFloat(style.paddingBottom), side);
	probe.remove();
	setEdgeState("gc-titleless-pad", "--gc-titleless-pad-top", top);
	setEdgeState("gc-pad-bottom", "--gc-pad-bottom", bottom);
}

export function clearGalleryPadState(): void {
	setEdgeState("gc-titleless-pad", "--gc-titleless-pad-top", null);
	setEdgeState("gc-pad-bottom", "--gc-pad-bottom", null);
}

function setEdgeState(cls: string, cssVar: string, pad: number | null): void {
	if (pad !== null) {
		document.body.style.setProperty(cssVar, `${pad}px`);
		document.body.classList.add(cls);
	} else {
		document.body.style.removeProperty(cssVar);
		document.body.classList.remove(cls);
	}
}

/** Strip all enhancement DOM from every rendered gallery callout (plugin disable/unload).
 *  MarkdownRenderChild.onunload only fires on DOM detachment (note close / re-render), not
 *  on plugin disable, so this plugin-level sweep is needed to avoid leaving orphaned nav
 *  buttons, dots, item wrappers, and marker classes in still-open notes. */
export function cleanupEnhancedGalleries(): void {
	for (const callout of Array.from(
		document.querySelectorAll<HTMLElement>('.callout[data-callout="gallery"].gc-enhanced')
	)) {
		unenhanceCallout(callout);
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

	// registerDomEvent listeners (nav buttons, dots, carousel scroll) are auto-cleaned by
	// MarkdownRenderChild/Component on unload; everything else we created by hand (nav
	// buttons, dots container, caption wrappers, and the classes below) has to be undone
	// here, or disabling/reloading the plugin leaves orphaned unstyled DOM behind. This
	// only fires on DOM detachment (note close / re-render), not on plugin disable — see
	// cleanupEnhancedGalleries for the plugin-level sweep that covers that case.
	onunload(): void {
		try {
			unenhanceCallout(this.containerEl);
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
