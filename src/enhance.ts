import { getIcon, MarkdownPostProcessorContext, MarkdownRenderChild, setIcon } from "obsidian";
import { isImageTarget } from "./insert";
import {
	balancedPadding,
	carouselControlsWanted,
	carouselIndex,
	carouselOffset,
	deriveCaption,
	GalleryNode,
	imagePosition,
	isOwnedGalleryContent,
	lightboxAlt,
	parseGalleryMeta,
} from "./options";
import type { GallerySettings } from "./settings";

/** Class on every callout the plugin owns: an active-type callout with an image-only
 *  body. The stylesheet and every delegated handler key off it alone. A class survives
 *  Live Preview's DOM clone, so the visible copy carries it too. */
export const GALLERY_MARKER = "gc-gallery";

/** Class on an owned callout with exactly one layout item. The stylesheet keys lone-item
 *  layout off it: the item count lives here, and CSS could only approximate it. */
export const LONE_CLASS = "gc-lone";

export const IMAGE_EVENTS = ["load", "error"] as const;

// Obsidian 1.6.2 lacks lucide-images. Probe the icon registry once per plugin load.
const SINGLE_ICON_CLASS = "gc-single-image-icon";
const useSingleIcon = getIcon("lucide-images") === null && getIcon("lucide-image") !== null;

const CAPTION_WRAPPER = "gc-item";
// Live Preview copies attributes. A per-load value distinguishes our clones from authored HTML.
const OWNER = crypto.getRandomValues(new Uint32Array(2)).join("-");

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
	if (item.localName !== "span" || item.getAttribute("data-gc-owner") !== OWNER) return null;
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
	return imagesIn(items ?? []).filter((img) => img.getAttribute("data-gc-focusable") === OWNER);
}

function canOpen(img: HTMLImageElement): boolean {
	return !img.closest("a") && img.complete && img.naturalWidth > 0;
}

function imagesIn(items: HTMLElement[]): HTMLImageElement[] {
	const images: HTMLImageElement[] = [];
	for (const item of items) {
		const core = itemCore(item);
		if (!core || core.localName === "a") continue;
		const img = core.localName === "img" ? core : core.querySelector(":scope > img");
		if (img?.instanceOf(HTMLImageElement) && canOpen(img)) images.push(img);
	}
	return images;
}

export function viewerCaption(img: HTMLImageElement): string {
	const src = img.closest(".internal-embed")?.getAttribute("src") ?? img.getAttribute("src");
	return deriveCaption(img.getAttribute("alt"), src);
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

function controls(callout: HTMLElement, cls: string): HTMLElement[] {
	return directChildren(callout, cls).filter((el) => el.getAttribute("data-gc-owner") === OWNER);
}

function ownedDots(callout: HTMLElement): HTMLElement[] {
	const container = controls(callout, "gc-dots")[0];
	return container ? directChildren(container, "gc-dot") : [];
}

/** Obsidian's generated title for an untitled callout of `type`. Observed on 1.15.1:
 *  `gallery` gives "Gallery" and `photo-gallery` gives "Photo gallery". Other characters
 *  are unverified and pass through unchanged. */
function generatedTitle(type: string): string {
	const spaced = type.replace(/-/g, " ");
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Render children own the originals, including currently inactive candidates. A
 *  visible Live Preview clone has no child, so settings changes also scan open documents. */
export class GalleryRegistry {
	private readonly children = new Map<HTMLElement, GalleryEnhancer>();
	private disposed = false;

	process(el: HTMLElement, ctx: MarkdownPostProcessorContext, settings: GallerySettings): void {
		if (this.disposed) return;
		restoreOrphanedOpeners(el);
		const candidates = Array.from(el.querySelectorAll<HTMLElement>(".callout"));
		if (el.hasClass("callout")) candidates.unshift(el);
		for (const callout of candidates) {
			if (this.children.has(callout)) {
				this.sync(callout, settings);
				continue;
			}
			const child = new GalleryEnhancer(callout, this, settings);
			try {
				ctx.addChild(child);
			} catch (error) {
				this.detach(child);
				console.error("gallery-callout: could not register render child", error);
			}
		}
	}

	attach(child: GalleryEnhancer, settings: GallerySettings): void {
		const callout = child.containerEl;
		if (this.disposed || this.children.has(callout)) return;
		this.children.set(callout, child);
		// Images can finish before the original reaches the document capture listener.
		for (const event of IMAGE_EVENTS) {
			callout.addEventListener(event, child.onDetachedImage, { capture: true });
		}
		this.sync(callout, settings);
	}

	detach(child: GalleryEnhancer): void {
		const callout = child.containerEl;
		if (this.children.get(callout) !== child) return;
		this.children.delete(callout);
		for (const event of IMAGE_EVENTS) {
			callout.removeEventListener(event, child.onDetachedImage, { capture: true });
		}
		safeUnenhance(callout);
	}

	sync(callout: HTMLElement, settings: GallerySettings): void {
		if (this.disposed) return;
		try {
			syncCalloutState(callout, settings);
		} catch (error) {
			console.error("gallery-callout: enhancement failed", error);
			const child = this.children.get(callout);
			if (child) this.detach(child);
			else safeUnenhance(callout);
		}
	}

	syncImage(img: HTMLImageElement, settings: GallerySettings, original?: GalleryEnhancer): void {
		if (this.disposed) return;
		const callout = img.closest<HTMLElement>(".callout");
		if (original && (!callout || this.children.get(callout) !== original)) return;
		if (callout && (isActiveTypeCallout(callout, settings.calloutType) || callout.hasAttribute(ORIGINAL + "class"))) {
			this.sync(callout, settings);
		} else restoreOrphanedOpener(img);
	}

	refresh(settings: GallerySettings): void {
		for (const callout of this.children.keys()) this.sync(callout, settings);
	}

	refreshDocument(doc: Document, settings: GallerySettings): void {
		if (!("onscrollend" in doc.body) && !scrollFallbacks.has(doc)) {
			scrollFallbacks.set(doc, watchCarouselGestures(doc));
		}
		restoreOrphanedOpeners(doc);
		for (const callout of Array.from(doc.querySelectorAll<HTMLElement>(".callout"))) {
			if (!this.children.has(callout)) this.sync(callout, settings);
		}
	}

	releaseDocument(doc: Document): void {
		scrollFallbacks.get(doc)?.dispose();
		scrollFallbacks.delete(doc);
		for (const child of this.children.values()) {
			if (child.containerEl.ownerDocument === doc) this.detach(child);
		}
	}

	clear(): void {
		this.disposed = true;
		for (const child of this.children.values()) this.detach(child);
	}
}

class GalleryEnhancer extends MarkdownRenderChild {
	constructor(
		containerEl: HTMLElement,
		private readonly registry: GalleryRegistry,
		private readonly settings: GallerySettings
	) {
		super(containerEl);
	}

	onload(): void {
		this.registry.attach(this, this.settings);
	}

	readonly onDetachedImage = (evt: Event): void => {
		const target = evt.target as Node | null;
		if (target?.instanceOf?.(HTMLImageElement) && !target.isConnected) {
			this.registry.syncImage(target, this.settings, this);
		}
	};

	onunload(): void {
		this.registry.detach(this);
	}
}

// A per-load attribute travels with the clone. JSON distinguishes missing, empty
// and non-empty native values. Never overwrite the original during a refresh.
const ORIGINAL = `data-gc-original-${OWNER}-`;

function rememberAttribute(el: HTMLElement, name: string): void {
	if (!el.hasAttribute(ORIGINAL + name)) {
		el.setAttribute(ORIGINAL + name, JSON.stringify(el.getAttribute(name)));
	}
}

function restoreAttribute(el: HTMLElement, name: string): void {
	const saved = el.getAttribute(ORIGINAL + name);
	if (saved === null) return;
	const value: unknown = JSON.parse(saved);
	if (name === "class") {
		// Native fold state and other classes can change while the gallery is active.
		const classes = typeof value === "string" ? value.split(/\s+/) : [];
		for (const cls of [GALLERY_MARKER, "gc-no-title", LONE_CLASS, SINGLE_ICON_CLASS]) el.toggleClass(cls, classes.includes(cls));
	} else if (typeof value === "string") el.setAttribute(name, value);
	else el.removeAttribute(name);
	el.removeAttribute(ORIGINAL + name);
}

function removeControls(callout: HTMLElement): void {
	scrollFallbacks.get(callout.ownerDocument)?.cancel(callout);
	for (const el of [...controls(callout, "gc-nav"), ...controls(callout, "gc-dots")]) el.remove();
}

function setOwnedAttribute(el: HTMLElement, name: string, value: string): void {
	rememberAttribute(el, name);
	if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

// Reading view can move an image to a new block before unloading its old callout.
// Keep the last openers only as long as their callout survives.
const previousOpeners = new WeakMap<HTMLElement, HTMLImageElement[]>();

function restoreButton(el: HTMLElement): void {
	for (const name of ["tabindex", "role", "aria-label", "aria-expanded", "data-gc-focusable"]) {
		restoreAttribute(el, name);
	}
}

function restoreOrphanedOpener(img: HTMLImageElement): void {
	if (!img.hasAttribute(ORIGINAL + "data-gc-focusable")) return;
	// A second gallery may already have adopted this image.
	if (img.ownerDocument === document && galleryCalloutOf(img)?.hasAttribute(ORIGINAL + "class") && canOpen(img)) return;
	restoreButton(img);
}

function restoreOrphanedOpeners(root: ParentNode): void {
	if (root.instanceOf(HTMLImageElement)) {
		restoreOrphanedOpener(root);
		return;
	}
	root.querySelectorAll<HTMLImageElement>(`img[${ORIGINAL}data-gc-focusable]`).forEach(restoreOrphanedOpener);
}

// Each managed button has a saved tabindex, including on Live Preview clones.
function restoreButtons(callout: HTMLElement, keep = new Set<HTMLElement>()): void {
	for (const img of previousOpeners.get(callout) ?? []) {
		if (!keep.has(img)) restoreOrphanedOpener(img);
	}
	previousOpeners.delete(callout);
	const buttons = callout.querySelectorAll<HTMLElement>(`[${ORIGINAL}tabindex]`);
	for (const el of Array.from(buttons)) {
		if (keep.has(el) || el.closest(".callout") !== callout) continue;
		restoreButton(el);
	}
}

function foldTarget(title: HTMLElement): HTMLElement | null {
	const fold = directChild(title, "callout-fold");
	if (!fold || title.matches("button, [role=button], a")) return null;
	if (fold.hasAttribute(ORIGINAL + "aria-expanded")) return fold;
	return fold.matches("button, [role=button], a") ? null : fold;
}

function syncExpanded(callout: HTMLElement, fold: HTMLElement): void {
	setOwnedAttribute(fold, "aria-expanded", String(!callout.hasClass("is-collapsed")));
}

function syncButtons(callout: HTMLElement, images: HTMLImageElement[], title: HTMLElement | null): void {
	const fold = title && foldTarget(title);
	const keep = new Set<HTMLElement>(images);
	if (fold) keep.add(fold);
	restoreButtons(callout, keep);
	if (images.length) previousOpeners.set(callout, images);
	if (fold && title) {
		setOwnedAttribute(fold, "tabindex", "0");
		setOwnedAttribute(fold, "role", "button");
		if (!fold.hasAttribute("aria-labelledby") && !fold.getAttribute("aria-label")?.trim()) {
			setOwnedAttribute(fold, "aria-label", title.textContent?.trim() || "Toggle gallery");
		}
		syncExpanded(callout, fold);
	}
	images.forEach((img, index) => {
		const description = lightboxAlt(viewerCaption(img), index, images.length);
		setOwnedAttribute(img, "data-gc-focusable", OWNER);
		setOwnedAttribute(img, "tabindex", "0");
		setOwnedAttribute(img, "role", "button");
		setOwnedAttribute(img, "aria-label", `Open image viewer: ${description}`);
	});
}

export function unenhanceCallout(callout: HTMLElement): void {
	if (!callout.hasAttribute(ORIGINAL + "class")) return;
	try {
		restoreButtons(callout);
		removeControls(callout);
		for (const wrapper of captionWrappers(callout)) {
			const core = itemCore(wrapper);
			if (core && itemKind(core)) wrapper.replaceWith(core);
		}
	} finally {
		restoreAttribute(callout, "class");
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
export function applyGalleryPadState(type: string | null, doc: Document): void {
	if (type === null) {
		clearGalleryPadState(doc);
		return;
	}
	const probe = doc.body.createDiv({ cls: "markdown-rendered" });
	try {
		// eslint-disable-next-line obsidianmd/no-static-styles-assignment -- Measurement probe must not be overridable by theme CSS.
		probe.setCssStyles({ position: "absolute", visibility: "hidden", pointerEvents: "none" });
		const callout = probe.createDiv({ cls: "callout", attr: { "data-callout": type } });
		const content = callout.createDiv({ cls: "callout-content" });
		const style = doc.win.getComputedStyle(content);
		const side = parseFloat(style.paddingLeft);
		const top = balancedPadding(parseFloat(style.paddingTop), side);
		const bottom = balancedPadding(parseFloat(style.paddingBottom), side);
		setEdgeState(doc.body, "gc-titleless-pad", "--gc-titleless-pad-top", top);
		setEdgeState(doc.body, "gc-pad-bottom", "--gc-pad-bottom", bottom);
	} finally {
		probe.remove();
	}
}

export function clearGalleryPadState(doc: Document): void {
	setEdgeState(doc.body, "gc-titleless-pad", "--gc-titleless-pad-top", null);
	setEdgeState(doc.body, "gc-pad-bottom", "--gc-pad-bottom", null);
}

function setEdgeState(body: HTMLElement, cls: string, cssVar: string, pad: number | null): void {
	if (pad !== null) {
		body.style.setProperty(cssVar, `${pad}px`);
		body.classList.add(cls);
	} else {
		body.style.removeProperty(cssVar);
		body.classList.remove(cls);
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
	restoreOrphanedOpeners(root);
}

export function eventElement(evt: Event): Element | null {
	const target = evt.target as Node | null;
	return target?.instanceOf?.(Element) && target.isConnected ? target : null;
}

/** Leave native pointer toggling to Obsidian. Read the resulting state after its
 *  title handler runs, including clicks on the title text and the fold icon. */
export function trackFoldClick(target: Element): void {
	const title = target.closest<HTMLElement>(".callout-title");
	const callout = title && galleryCalloutOf(title);
	if (!title || !callout || title.parentElement !== callout) return;
	const fold = directChild(title, "callout-fold");
	if (!fold?.hasAttribute(ORIGINAL + "aria-expanded")) return;
	// Obsidian can defer a title text click until a timer after the first frame.
	// Queue behind that timer, checking ownership again after each async boundary.
	const owned = () => fold.isConnected && galleryCalloutOf(fold) === callout && isOwnedFold(fold, callout);
	const win = callout.win;
	win.requestAnimationFrame(() => {
		if (!owned()) return;
		win.setTimeout(() => {
			if (owned()) syncExpanded(callout, fold);
		}, 0);
	});
}

export function isOwnedFold(target: Element, callout: HTMLElement): target is HTMLElement {
	const title = directChild(callout, "callout-title");
	return !!title && target === directChild(title, "callout-fold") && target.hasAttribute(ORIGINAL + "aria-expanded");
}

function carouselPosition(content: HTMLElement, count: number) {
	const style = content.win.getComputedStyle(content);
	// Each slide occupies the content box. clientWidth also includes theme padding.
	const slide = content.querySelector(".gc-item, .internal-embed, a, img");
	const width = slide?.getBoundingClientRect().width || content.clientWidth;
	const gap = parseFloat(style.columnGap);
	const index = Math.min(count - 1, carouselIndex(content.scrollLeft, width, gap));
	return { index, width, gap, rtl: style.direction === "rtl" };
}

function markCurrentDot(dots: HTMLElement[], index: number, settled: boolean): void {
	const current = dots[index];
	if (current.getAttribute("aria-current") !== "true") {
		const previous = dots.find((dot) => dot.hasAttribute("aria-current"));
		previous?.removeClass("gc-active");
		previous?.removeAttribute("aria-current");
		current.addClass("gc-active");
		current.setAttribute("aria-current", "true");
	}

	// Dots track the gesture. Remember the settled slide on the visible clone so
	// a snap back or a scrollend after a control click stays silent.
	if (!settled || !current.parentElement) return;
	const region = controls(current.parentElement, "gc-position")[0];
	if (!region || region.dataset.gcIndex === String(index)) return;
	if (region.dataset.gcIndex !== undefined) region.setText(imagePosition(index, dots.length));
	region.dataset.gcIndex = String(index);
}

/** Delegated handler for carousel prev/next buttons and paging dots. Registered on each
 *  window's document in the capture phase (see main.ts) rather than on the buttons
 *  themselves: Live Preview clones rendered callout DOM, and clones keep classes and
 *  attributes but NOT event listeners, so per-element handlers go dead on the visible
 *  copy. Delegation checks classes and ownership attributes. Only the direct
 *  controls of the nearest owned callout count. Returns true when the click was a
 *  carousel control (callers stop further handling). */
export function handleCarouselControlClick(evt: MouseEvent, target: Element): boolean {
	const btn = target.closest<HTMLElement>(".gc-nav, .gc-dot");
	const callout = btn ? galleryCalloutOf(btn) : null;
	const content = callout ? directChild(callout, "callout-content") : null;
	if (!btn || !callout || !content) return false;
	const dots = ownedDots(callout);
	if (!dots.length || (!dots.includes(btn) && !controls(callout, "gc-nav").includes(btn))) return false;
	evt.preventDefault();
	evt.stopPropagation();
	const position = carouselPosition(content, dots.length);
	const index = btn.hasClass("gc-dot")
		? dots.indexOf(btn)
		: position.index + (btn.hasClass("gc-prev") ? -1 : 1);
	const clamped = Math.min(Math.max(index, 0), dots.length - 1);
	// Instant (non-smooth) scroll: Chromium cancels smooth programmatic scrolling on
	// scroll-snap-type: mandatory containers (the position never changes), so smooth
	// paging here silently did nothing. The instant jump lands near the target and the
	// mandatory snap settles it on the exact item. Dots are updated synchronously too —
	// scroll events for programmatic jumps aren't reliably observable, and the target
	// index is already known here anyway.
	const left = carouselOffset(clamped, position.width, position.gap, position.rtl);
	content.scrollTo({ left, behavior: "instant" });
	markCurrentDot(dots, clamped, true);
	return true;
}

// A native pan can cancel the pointer before the finger lifts. Track touches
// separately and wait for both release and the end of momentum or snap scrolling.
const SCROLL_QUIET_MS = 150;
const scrollFallbacks = new WeakMap<Document, ReturnType<typeof watchCarouselGestures>>();

function watchCarouselGestures(doc: Document) {
	const listeners = new AbortController();
	const options = { capture: true, passive: true, signal: listeners.signal };
	const pointers = new Set<number>();
	let touches = 0;
	// Only callouts with unfinished scrolls are held here, including visible clones.
	const pending = new Map<HTMLElement, number | undefined>();

	function cancel(callout: HTMLElement): void {
		doc.win.clearTimeout(pending.get(callout));
		pending.delete(callout);
	}

	function schedule(callout: HTMLElement): void {
		doc.win.clearTimeout(pending.get(callout));
		if (pointers.size || touches) {
			pending.set(callout, undefined);
			return;
		}
		pending.set(callout, doc.win.setTimeout(() => {
			pending.delete(callout);
			const content = directChild(callout, "callout-content");
			if (content?.isConnected) syncCarouselDots(content, true);
		}, SCROLL_QUIET_MS));
	}

	function reschedule(): void {
		for (const callout of pending.keys()) schedule(callout);
	}

	for (const type of ["pointerdown", "pointerup", "pointercancel"] as const) {
		doc.addEventListener(type, (evt) => {
			if (type === "pointerdown") pointers.add(evt.pointerId);
			else pointers.delete(evt.pointerId);
			reschedule();
		}, options);
	}
	for (const type of ["touchstart", "touchend", "touchcancel"] as const) {
		doc.addEventListener(type, (evt) => {
			touches = evt.touches.length;
			reschedule();
		}, options);
	}
	doc.win.addEventListener("blur", () => {
		pointers.clear();
		touches = 0;
		reschedule();
	}, { signal: listeners.signal });

	return {
		schedule,
		cancel,
		dispose() {
			listeners.abort();
			for (const callout of pending.keys()) cancel(callout);
		},
	};
}

function syncCarouselDots(content: HTMLElement, settled: boolean): void {
	const callout = content.parentElement;
	if (!callout?.hasClass(GALLERY_MARKER)) return;
	const dots = ownedDots(callout);
	if (dots.length === 0) return;
	markCurrentDot(dots, carouselPosition(content, dots.length).index, settled);
	if (!settled) scrollFallbacks.get(content.ownerDocument)?.schedule(callout);
}

/** Scroll events don't bubble. Capture on the document so visible clones work too. */
export function updateCarouselDots(evt: Event): void {
	const content = eventElement(evt);
	if (!content?.instanceOf(HTMLElement) || !content.hasClass("callout-content")) return;
	syncCarouselDots(content, evt.type === "scrollend");
}

/** Shared by render children, visible clones, settings changes and late image events. */
export function syncCalloutState(callout: HTMLElement, settings: GallerySettings): void {
	const type = settings.calloutType;
	const items = isActiveTypeCallout(callout, type) ? ownedItems(callout) : null;
	if (!items || type === null) {
		if (callout.hasAttribute(ORIGINAL + "class")) unenhanceCallout(callout);
		else restoreOrphanedOpeners(callout);
		return;
	}
	rememberAttribute(callout, "class");
	callout.addClass(GALLERY_MARKER);
	callout.toggleClass(SINGLE_ICON_CLASS, useSingleIcon);
	callout.toggleClass(LONE_CLASS, items.length === 1);
	const meta = parseGalleryMeta(callout.getAttribute("data-callout-metadata"));
	const title = directChild(callout, "callout-title");
	const inner = title ? directChild(title, "callout-title-inner") : null;
	const foldable = callout.hasClass("is-collapsible") || !!callout.getAttribute("data-callout-fold");
	callout.toggleClass(
		"gc-no-title",
		!meta.title && !foldable && inner?.textContent?.trim() === generatedTitle(type)
	);

	const images = settings.lightbox && callout.ownerDocument === document ? imagesIn(items) : [];
	syncButtons(callout, images, foldable ? title : null);
	for (const item of items) syncCaption(item);
	const wanted = carouselControlsWanted(meta.mode ?? settings.defaultMode, items.length);
	if (!wanted) removeControls(callout);
	else if (
		controls(callout, "gc-nav").length !== 2 ||
		controls(callout, "gc-dots").length !== 1 ||
		ownedDots(callout).length !== items.length
	) {
		removeControls(callout);
		buildCarouselControls(callout, items.length);
	}
}

function syncCaption(item: HTMLElement): void {
	const core = itemCore(item);
	if (!core) return;
	const source = core.localName === "a" ? core.firstElementChild : core;
	const caption = deriveCaption(source?.getAttribute("alt") ?? null, source?.getAttribute("src") ?? null);
	if (core !== item) {
		if (!caption) item.replaceWith(core);
		else if (item.lastChild && item.lastChild.textContent !== caption) item.lastChild.textContent = caption;
		return;
	}
	if (!caption) return;
	// Older pop-outs can lose the item when a main-window wrapper prepends it.
	const win = item.ownerDocument.defaultView ?? window;
	const wrapper = win.createSpan({ cls: CAPTION_WRAPPER, attr: { "data-gc-owner": OWNER } });
	const label = wrapper.createSpan({ cls: "gc-caption", text: caption });
	item.replaceWith(wrapper);
	wrapper.insertBefore(item, label);
}

function buildCarouselControls(callout: HTMLElement, count: number): void {
	for (const [direction, label, icon] of [
		["prev", "Previous image", "chevron-left"],
		["next", "Next image", "chevron-right"],
	] as const) {
		const button = callout.createEl("button", {
			cls: `gc-nav gc-${direction}`,
			attr: { "aria-label": label, "data-gc-owner": OWNER },
		});
		setIcon(button, icon);
	}

	const dots = callout.createDiv({ cls: "gc-dots", attr: { "data-gc-owner": OWNER } });
	dots.createSpan({
		cls: "gc-position",
		attr: { "data-gc-owner": OWNER, "aria-live": "polite", "aria-atomic": "true" },
	});
	const content = directChild(callout, "callout-content");
	const active = content ? carouselPosition(content, count).index : 0;
	for (let i = 0; i < count; i++) {
		dots.createEl("button", {
			cls: "gc-dot",
			attr: { "aria-label": `Go to image ${i + 1}` },
		});
	}
	markCurrentDot(ownedDots(callout), active, true);
}
