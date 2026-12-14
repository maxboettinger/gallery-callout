import { MarkdownPostProcessorContext, MarkdownRenderChild, setIcon } from "obsidian";
import { isImageTarget } from "./insert";
import {
	balancedPadding,
	carouselIndex,
	deriveCaption,
	GalleryNode,
	isOwnedGalleryContent,
	parseGalleryMeta,
} from "./options";
import type { GallerySettings } from "./settings";

/** Class on every callout the plugin owns: an active-type callout with an image-only
 *  body. The stylesheet and every delegated handler key off it alone. A class survives
 *  Live Preview's DOM clone, so the visible copy carries it too. */
export const GALLERY_MARKER = "gc-gallery";

const CAPTION_WRAPPER = "gc-item";
// Live Preview copies attributes. A per-load value distinguishes our clones from authored HTML.
const CAPTION_OWNER = crypto.getRandomValues(new Uint32Array(2)).join("-");

/** Direct element children of `parent` that carry `cls`. Owned paths are always direct, so
 *  a nested callout's title, content or controls never answer for its parent. */
function directChildren(parent: Element, cls: string): HTMLElement[] {
	const out: HTMLElement[] = [];
	for (const child of Array.from(parent.children)) {
		if (child.instanceOf(HTMLElement) && child.hasClass(cls)) out.push(child);
	}
	return out;
}

function directChild(parent: Element, cls: string): HTMLElement | null {
	return directChildren(parent, cls)[0] ?? null;
}

/** True when the callout's rendered type is the active type. Obsidian lowercases
 *  `data-callout`; the comparison does not rely on that. */
export function isActiveTypeCallout(callout: Element, type: string | null): boolean {
	return type !== null && (callout.getAttribute("data-callout") ?? "").toLowerCase() === type;
}

/** The nearest callout around `el` when that callout itself is owned, else null. An outer
 *  gallery never answers for content of a callout nested in it. */
export function galleryCalloutOf(el: Element): HTMLElement | null {
	const callout = el.closest<HTMLElement>(".callout");
	return callout?.hasClass(GALLERY_MARKER) ? callout : null;
}

/** Item kind of one rendered element, or null for anything that keeps the callout native.
 *  Images: a bare `img`, an image embed by class, or an embed whose target has an image
 *  extension (unloaded, missing or failed). An anchor counts only when it encloses exactly
 *  one image item and no text. Wrappers are valid only at the top level. */
function itemKind(el: HTMLElement): "image" | "linked-image" | null {
	if (el.hasClass(CAPTION_WRAPPER) || el.hasClass("callout")) return null;
	if (el.localName === "img") return "image";
	if (el.localName === "a") {
		const inner = el.firstElementChild;
		const looseText = Array.from(el.childNodes).some(
			(node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== ""
		);
		const single = el.childElementCount === 1 && !looseText && inner?.instanceOf(HTMLElement);
		return single && itemKind(inner) === "image" ? "linked-image" : null;
	}
	if (!el.hasClass("internal-embed") || el.hasClass("pdf-embed")) return null;
	return el.hasClass("image-embed") || isImageTarget(el.getAttribute("src") ?? "") ? "image" : null;
}

/** The layout items of a callout, in order, when its direct content is image-only: direct
 *  children of `.callout-content` and of its direct paragraphs, loose text included.
 *  Anything else (prose, nested callouts, note or PDF embeds, lists) returns null, and
 *  the walk never descends into it. One item walk feeds ownership, caption wrapping,
 *  carousel page counts and the viewer list. */
export function ownedItems(callout: HTMLElement): HTMLElement[] | null {
	const content = directChild(callout, "callout-content");
	if (!content) return null;
	const nodes: GalleryNode[] = [];
	const items: HTMLElement[] = [];
	const visit = (node: ChildNode, inParagraph: boolean): void => {
		if (node.nodeType === Node.TEXT_NODE) {
			nodes.push({ kind: "text", text: node.textContent ?? "" });
		} else if (node.nodeType === Node.COMMENT_NODE) {
			// Renders nothing.
		} else if (!node.instanceOf(HTMLElement)) {
			nodes.push({ kind: "other" });
		} else if (node.localName === "br") {
			nodes.push({ kind: "break" });
		} else if (!inParagraph && node.localName === "p") {
			for (const child of Array.from(node.childNodes)) visit(child, true);
		} else {
			const core = itemCore(node);
			const kind = core && itemKind(core);
			nodes.push({ kind: kind ?? "other" });
			if (kind) items.push(node);
		}
	};
	for (const child of Array.from(content.childNodes)) visit(child, false);
	return isOwnedGalleryContent(nodes) ? items : null;
}

/** Accept only the exact span pair we create. Count text nodes too, so no prose is skipped. */
function itemCore(item: HTMLElement): HTMLElement | null {
	if (!item.hasClass(CAPTION_WRAPPER)) return item;
	if (item.localName !== "span" || item.getAttribute("data-gc-owner") !== CAPTION_OWNER) return null;
	if (item.childNodes.length !== 2) return null;
	const core = item.firstChild;
	const caption = item.lastChild;
	if (!core?.instanceOf(HTMLElement) || !caption?.instanceOf(HTMLElement)) return null;
	if (caption.localName !== "span" || !caption.hasClass("gc-caption")) return null;
	if (caption.childNodes.length !== 1 || caption.firstChild?.nodeType !== Node.TEXT_NODE) return null;
	return core;
}

/** Viewer targets of an owned gallery: its loaded, unlinked images in layout order.
 *  Linked and broken items stay layout items but never enter the viewer. */
export function ownedImages(callout: HTMLElement): HTMLImageElement[] {
	const items = callout.hasClass(GALLERY_MARKER) ? ownedItems(callout) : null;
	const images: HTMLImageElement[] = [];
	for (const item of items ?? []) {
		const core = itemCore(item);
		if (!core || core.localName === "a") continue;
		const img = core.localName === "img" ? core : core.querySelector(":scope > img");
		if (img?.instanceOf(HTMLImageElement) && img.complete && img.naturalWidth > 0) images.push(img);
	}
	return images;
}

/** Candidate wrappers in direct item positions. */
function captionWrappers(callout: HTMLElement): HTMLElement[] {
	const content = directChild(callout, "callout-content");
	if (!content) return [];
	const wrappers: HTMLElement[] = [];
	for (const child of Array.from(content.children)) {
		if (child.localName === "p") wrappers.push(...directChildren(child, CAPTION_WRAPPER));
		else if (child.instanceOf(HTMLElement) && child.hasClass(CAPTION_WRAPPER)) wrappers.push(child);
	}
	return wrappers;
}

/** The carousel dots of an owned gallery, in page order. */
function ownedDots(callout: HTMLElement): HTMLElement[] {
	const container = directChild(callout, "gc-dots");
	return container ? directChildren(container, "gc-dot") : [];
}

/** Obsidian's generated title for an untitled callout of `type`. Observed on 1.15.1:
 *  `gallery` gives "Gallery" and `photo-gallery` gives "Photo gallery". Other characters
 *  are unverified and pass through unchanged. */
function generatedTitle(type: string): string {
	const spaced = type.replace(/-/g, " ");
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function galleryPostProcessor(
	el: HTMLElement,
	ctx: MarkdownPostProcessorContext,
	settings: GallerySettings
): void {
	const type = settings.calloutType;
	if (type === null) return;
	const callouts = Array.from(el.querySelectorAll<HTMLElement>(".callout"));
	if (el.hasClass("callout")) callouts.unshift(el);
	// Every callout is judged on its own direct content, so an inner gallery qualifies even
	// when its outer callout stays native.
	for (const callout of callouts) {
		if (callout.hasClass(GALLERY_MARKER) || !isActiveTypeCallout(callout, type)) continue;
		if (!ownedItems(callout)) continue;
		callout.addClass(GALLERY_MARKER);
		ctx.addChild(new GalleryEnhancer(callout, settings, type));
	}
}

/** Strip all enhancement DOM from one owned callout: removes its direct nav buttons and
 *  dots container, unwraps its owned caption wrappers in place and clears the marker
 *  classes. Never touches a nested callout. The marker classes go even when an earlier
 *  step throws. Shared by GalleryEnhancer (detach, failed setup) and
 *  cleanupEnhancedGalleries (plugin disable/unload). */
export function unenhanceCallout(callout: HTMLElement): void {
	try {
		for (const el of [...directChildren(callout, "gc-nav"), ...directChildren(callout, "gc-dots")]) {
			el.remove();
		}
		for (const wrapper of captionWrappers(callout)) {
			const core = itemCore(wrapper);
			if (core && itemKind(core)) wrapper.replaceWith(core);
		}
	} finally {
		callout.removeClass(GALLERY_MARKER, "gc-no-title");
	}
}

function safeUnenhance(callout: HTMLElement): void {
	try {
		unenhanceCallout(callout);
	} catch (error) {
		console.error("gallery-callout: cleanup failed", error);
	}
}

/** Themes may give callout content asymmetric padding that reads as cramped next to
 *  hard-edged images: the top is tuned to sit under a visible title band (which the
 *  plugin hides for auto-titled galleries), and the bottom can be reduced for effects
 *  like Primary's raised-edge shadow. No pure-CSS fix exists (the needed value is the
 *  content's themed side padding, which CSS cannot read), and per-callout inline styles
 *  don't survive Live Preview's DOM cloning of rendered callout widgets. So: measure
 *  the theme once via a hidden probe callout of the active type and publish corrections
 *  as body-level state (var + gate class per edge) for stylesheet rules to consume —
 *  classes/vars on body reach clones too. The probe has no marker, so the plugin's own
 *  rules never touch it and the measurement is the uncorrected theme padding. The top
 *  correction applies only to titleless galleries (a visible title band provides the
 *  headroom); the bottom one to all galleries. On the default theme the content padding
 *  is 0 on all sides (the .callout box carries the padding), so no corrections are
 *  published and the rules stay inert. A null type clears the state. Call on plugin
 *  load and on "css-change". */
export function applyGalleryPadState(type: string | null): void {
	if (type === null) {
		clearGalleryPadState();
		return;
	}
	const probe = document.body.createDiv({ cls: "markdown-rendered" });
	probe.setCssStyles({ position: "absolute", visibility: "hidden", pointerEvents: "none" });
	const callout = probe.createDiv({ cls: "callout", attr: { "data-callout": type } });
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

/** Strip all enhancement DOM from every owned callout under `root` (plugin
 *  disable/unload). MarkdownRenderChild.onunload only fires on DOM detachment (note close
 *  / re-render), not on plugin disable, so this plugin-level sweep is needed to avoid
 *  leaving orphaned nav buttons, dots, item wrappers, and marker classes in still-open
 *  notes. One failing callout does not stop the sweep. */
export function cleanupEnhancedGalleries(root: ParentNode = document): void {
	for (const callout of Array.from(root.querySelectorAll<HTMLElement>(`.callout.${GALLERY_MARKER}`))) {
		safeUnenhance(callout);
	}
}

export function isPlainPrimaryClick(evt: MouseEvent): boolean {
	return evt.button === 0 && !evt.ctrlKey && !evt.metaKey && !evt.shiftKey && !evt.altKey;
}

/** Delegated handler for carousel prev/next buttons and paging dots. Registered on each
 *  window's document in the capture phase (see main.ts) rather than on the buttons
 *  themselves: Live Preview clones rendered callout DOM, and clones keep classes and
 *  attributes but NOT event listeners, so per-element handlers go dead on the visible
 *  copy. Delegation keys off classes alone, which survive the clone. Only the direct
 *  controls of the nearest owned callout count. Returns true when the click was a
 *  carousel control (callers stop further handling). */
export function handleCarouselControlClick(evt: MouseEvent): boolean {
	if (!isPlainPrimaryClick(evt)) return false;
	const target = evt.target instanceof Element ? evt.target : null;
	const btn = target?.closest<HTMLElement>(".gc-nav, .gc-dot") ?? null;
	const callout = btn ? galleryCalloutOf(btn) : null;
	const content = callout ? directChild(callout, "callout-content") : null;
	if (!btn || !callout || !content) return false;
	const dots = ownedDots(callout);
	if (!dots.includes(btn) && !directChildren(callout, "gc-nav").includes(btn)) return false;
	evt.preventDefault();
	evt.stopPropagation();
	const index = btn.hasClass("gc-dot")
		? dots.indexOf(btn)
		: carouselIndex(content.scrollLeft, content.clientWidth) + (btn.hasClass("gc-prev") ? -1 : 1);
	const clamped = Math.min(Math.max(index, 0), Math.max(dots.length - 1, 0));
	// Instant (non-smooth) scroll: Chromium cancels smooth programmatic scrolling on
	// scroll-snap-type: mandatory containers (the position never changes), so smooth
	// paging here silently did nothing. The instant jump lands near the target and the
	// mandatory snap settles it on the exact item. Dots are updated synchronously too —
	// scroll events for programmatic jumps aren't reliably observable, and the target
	// index is already known here anyway.
	content.scrollTo({ left: clamped * content.clientWidth });
	dots.forEach((dot, i) => dot.toggleClass("gc-active", i === clamped));
	return true;
}

/** Delegated scroll handler that keeps a carousel's paging dots in sync. Same
 *  clone-survival reasoning as handleCarouselControlClick; scroll events don't bubble,
 *  so the document-level listener must be registered with capture: true. Only the
 *  direct content of an owned callout counts. */
export function updateCarouselDots(evt: Event): void {
	const content = evt.target;
	if (!(content instanceof HTMLElement) || !content.hasClass("callout-content")) return;
	const callout = content.parentElement;
	if (!callout?.hasClass(GALLERY_MARKER)) return;
	const dots = ownedDots(callout);
	if (dots.length === 0) return;
	const active = carouselIndex(content.scrollLeft, content.clientWidth);
	dots.forEach((dot, i) => dot.toggleClass("gc-active", i === active));
}

class GalleryEnhancer extends MarkdownRenderChild {
	constructor(
		containerEl: HTMLElement,
		private readonly settings: GallerySettings,
		private readonly type: string
	) {
		super(containerEl);
	}

	onload(): void {
		try {
			// The content may have changed since the post-processor marked the callout.
			const items = ownedItems(this.containerEl);
			if (!items) {
				unenhanceCallout(this.containerEl);
				return;
			}
			this.hideAutoTitle();
			this.wrapWithCaptions(items);
			const mode =
				parseGalleryMeta(this.containerEl.getAttribute("data-callout-metadata")).mode ??
				this.settings.defaultMode;
			if (mode === "carousel" && items.length >= 2) this.buildCarouselControls(items.length);
		} catch (error) {
			console.error("gallery-callout: enhancement failed", error);
			// Undo whatever this run added, so a half-enhanced callout falls back to native.
			safeUnenhance(this.containerEl);
		}
	}

	// Everything this enhancer created by hand (nav buttons, dots container, caption
	// wrappers, and the classes below) has to be undone here, or disabling/reloading the
	// plugin leaves orphaned unstyled DOM behind. This only fires on DOM detachment
	// (note close / re-render), not on plugin disable — see cleanupEnhancedGalleries for
	// the plugin-level sweep that covers that case.
	onunload(): void {
		safeUnenhance(this.containerEl);
	}

	private hideAutoTitle(): void {
		const callout = this.containerEl;
		// A forced title stays, and a foldable callout keeps its title row and fold control.
		if (parseGalleryMeta(callout.getAttribute("data-callout-metadata")).title) return;
		if (callout.hasClass("is-collapsible") || callout.getAttribute("data-callout-fold")) return;
		const title = directChild(callout, "callout-title");
		const inner = title ? directChild(title, "callout-title-inner") : null;
		// Obsidian fills an untitled callout's title with text generated from its type
		// (not localized). We can't distinguish that from a deliberately typed identical
		// title, so this exact-match heuristic hides both — a documented, deliberate
		// trade-off (see README's "Known limitations").
		if (inner?.textContent?.trim() === generatedTitle(this.type)) callout.addClass("gc-no-title");
	}

	private wrapWithCaptions(items: HTMLElement[]): void {
		for (const item of items) {
			if (item.hasClass(CAPTION_WRAPPER)) continue;
			// A linked item is wrapped whole; its caption comes from the image inside.
			const source = item.localName === "a" ? item.firstElementChild : item;
			const caption = deriveCaption(source?.getAttribute("alt") ?? null, source?.getAttribute("src") ?? null);
			if (!caption) continue;
			const wrapper = createSpan({ cls: CAPTION_WRAPPER, attr: { "data-gc-owner": CAPTION_OWNER } });
			wrapper.createSpan({ cls: "gc-caption", text: caption });
			item.replaceWith(wrapper);
			wrapper.prepend(item);
		}
	}

	private buildCarouselControls(count: number): void {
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

		// No listeners here — clicks and scroll-sync are handled by the delegated
		// document-level handlers above, so the controls also work on Live Preview's
		// cloned copies of this DOM (clones don't carry element listeners).
		const dotsEl = this.containerEl.createDiv({ cls: "gc-dots" });
		for (let i = 0; i < count; i++) {
			const dot = dotsEl.createEl("button", {
				cls: "gc-dot",
				attr: { "aria-label": `Go to image ${i + 1}` },
			});
			if (i === 0) dot.addClass("gc-active");
		}
	}
}
