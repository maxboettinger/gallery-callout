import { buildSync } from "esbuild";
import type { MarkdownPostProcessorContext, MarkdownRenderChild } from "obsidian";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GallerySettings } from "../src/settings";

// Obsidian ships declarations only. Bundle the registry in memory with just
// the render child constructor and icon API supplied by the app.
const obsidian = `
	export class MarkdownRenderChild {
		constructor(containerEl) { this.containerEl = containerEl; }
	}
	export const getIcon = () => null;
	export const setIcon = () => {};
`;
const bundle = buildSync({
	entryPoints: ["src/enhance.ts"], write: false, bundle: true, format: "esm",
	alias: { obsidian: "data:text/javascript," + obsidian },
});
// vi.importActual cannot load data: URLs in vitest 4 ("Unexpected token '?'"), so use a native import.
// The URL holds only the bundle built above, so the unsafe-import rule does not apply.
const moduleUrl = "data:text/javascript," + encodeURIComponent(bundle.outputFiles[0].text);
// eslint-disable-next-line no-unsanitized/method -- in-memory bundle built from src/enhance.ts
const { GalleryRegistry, ownedImages } = (await import(moduleUrl)) as typeof import("../src/enhance");

beforeEach(() => {
	vi.stubGlobal("document", {});
	vi.stubGlobal("Node", { TEXT_NODE: 3, COMMENT_NODE: 8 });
	vi.stubGlobal("HTMLElement", ElementDouble);
	vi.stubGlobal("HTMLImageElement", ImageDouble);
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

// Only the callout, its direct content and a late-loading embed.
class ElementDouble {
	readonly attrs = new Map<string, string>();
	readonly classes = new Set<string>();
	readonly children: ElementDouble[] = [];
	readonly childNodes = this.children;
	readonly ownerDocument = document;
	isConnected = false;

	constructor(readonly localName: string, ...classes: string[]) {
		classes.forEach((cls) => this.addClass(cls));
	}

	instanceOf(type: typeof ElementDouble) { return this instanceof type; }
	hasClass(cls: string) { return this.classes.has(cls); }
	addClass(cls: string) { this.classes.add(cls); }
	toggleClass(cls: string, on: boolean) { if (on) this.addClass(cls); else this.classes.delete(cls); }
	getAttribute(name: string) { return this.attrs.get(name) ?? null; }
	hasAttribute(name: string) { return this.attrs.has(name); }
	setAttribute(name: string, value: string) { this.attrs.set(name, value); }
	removeAttribute(name: string) { this.attrs.delete(name); }
	querySelector(selector: string) { return selector === ":scope > img" ? this.children[0] : null; }
}

class ImageDouble extends ElementDouble {
	complete = true;
	naturalWidth = 100;
	constructor(public callout: ElementDouble) { super("img"); }
	closest(selector: string) { return selector === ".callout" ? this.callout : null; }
}

function fixture() {
	const root = new ElementDouble("div", "callout");
	const listeners = new Map<string, Set<EventListener>>();
	root.setAttribute("data-callout", "gallery");
	const content = new ElementDouble("div", "callout-content");
	const embed = new ElementDouble("span", "internal-embed", "image-embed");
	const img = new ImageDouble(root);
	root.children.push(content);
	content.children.push(embed);
	const callout = Object.assign(root, {
		// Descendant load and error events only reach capture listeners.
		addEventListener(type: string, handler: EventListener, options: AddEventListenerOptions) {
			if (!options.capture) return;
			if (!listeners.has(type)) listeners.set(type, new Set());
			listeners.get(type)?.add(handler);
		},
		removeEventListener(type: string, handler: EventListener, options: EventListenerOptions) {
			if (options.capture) listeners.get(type)?.delete(handler);
		},
		querySelectorAll(selector: string) {
			const name = selector.match(/\[(.+)\]/)?.[1];
			return name && embed.children.includes(img) && img.hasAttribute(name) ? [img] : [];
		},
	}) as unknown as HTMLElement;
	const registry = new GalleryRegistry();
	const settings: GallerySettings = {
		calloutType: "gallery", lightbox: true, defaultMode: "grid",
		defaultColumns: 3, defaultHeight: "medium", thumbCaptions: false,
	};
	const children: MarkdownRenderChild[] = [];
	const ctx: MarkdownPostProcessorContext = {
		docId: "test", sourcePath: "", frontmatter: null, getSectionInfo: () => null,
		addChild(child) { children.push(child); child.onload(); },
	};
	const process = () => registry.process(callout, ctx, settings);
	process();
	embed.children.push(img);
	function fire(type: string, target: ElementDouble = img, handlers = listeners.get(type)) {
		const event = Object.defineProperty(new Event(type), "target", { value: target });
		handlers?.forEach((handler) => handler(event));
	}
	return { registry, settings, callout, img, children, process, fire, listeners, ctx };
}

it("makes a late detached image a keyboard opener and restores it on error", () => {
	const { callout, img, fire } = fixture();
	img.setAttribute("tabindex", "-1");
	expect(ownedImages(callout).length).toBe(0);
	fire("load");
	expect(img.getAttribute("tabindex")).toBe("0");
	expect(img.getAttribute("role")).toBe("button");
	expect(ownedImages(callout).length).toBe(1);
	img.naturalWidth = 0;
	fire("error");
	expect(img.getAttribute("tabindex")).toBe("-1");
	expect(img.hasAttribute("data-gc-focusable")).toBe(false);
});

it("leaves connected and nested loads alone and reads the current viewer setting", () => {
	const { callout, img, settings, fire } = fixture();
	img.isConnected = true;
	fire("load");
	img.isConnected = false;
	fire("load", new ElementDouble("span"));
	const nested = fixture();
	fire("load", nested.img);
	expect(ownedImages(nested.callout).length).toBe(0);
	expect(ownedImages(callout).length).toBe(0);
	settings.lightbox = false;
	fire("load");
	expect(ownedImages(callout).length).toBe(0);
	settings.lightbox = true;
	fire("load");
	expect(ownedImages(callout).length).toBe(1);
});

it.each(["unload", "window close", "disable", "sync failure"])("releases capture on %s", (exit) => {
	const { registry, callout, children, process, fire, img, listeners } = fixture();
	process();
	for (const type of ["load", "error"]) {
		expect(listeners.get(type)?.size).toBe(1);
	}
	const stale = new Set(listeners.get("load"));
	const first = children[0];
	if (exit === "unload") first.onunload();
	if (exit === "window close") registry.releaseDocument(document);
	if (exit === "disable") registry.clear();
	if (exit === "sync failure") {
		const error = new Error("failed to read callout");
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.spyOn(callout, "hasClass").mockImplementationOnce(() => { throw error; });
		fire("load");
		expect(log).toHaveBeenCalledWith("gallery-callout: enhancement failed", error);
	}
	for (const type of ["load", "error"]) expect(listeners.get(type)?.size ?? 0).toBe(0);
	fire("load");
	expect(img.hasAttribute("data-gc-focusable")).toBe(false);
	img.complete = false;
	process();
	first.onunload();
	img.complete = true;
	fire("load", img, stale);
	expect(ownedImages(callout).length).toBe(0);
	fire("load");
	expect(ownedImages(callout).length).toBe(exit === "disable" ? 0 : 1);
});

it("releases both listeners if registration fails after the child loads", () => {
	const { children, ctx, process, listeners, img } = fixture();
	children[0].onunload();
	const error = new Error("failed to register");
	const log = vi.spyOn(console, "error").mockImplementation(() => {});
	ctx.addChild = (child) => {
		child.onload();
		throw error;
	};
	process();
	expect(log).toHaveBeenCalledWith("gallery-callout: could not register render child", error);
	for (const type of ["load", "error"]) expect(listeners.get(type)?.size ?? 0).toBe(0);
	expect(img.hasAttribute("data-gc-focusable")).toBe(false);
});
