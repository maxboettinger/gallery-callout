import { buildSync } from "esbuild";
import type { App, PluginManifest } from "obsidian";
import { afterEach, expect, it, vi } from "vitest";
import type { GallerySettings } from "../src/settings";

// Obsidian ships only declarations. Exercise the real Apply action and save queue in memory.
const obsidian = `
	export class Plugin {}
	export class PluginSettingTab {
		containerEl = { querySelector: () => null };
		update() {}
	}
	export class MarkdownRenderChild {}
	export class Component {}
	export class Setting {}
	export class Notice {}
	export const getIcon = () => null;
	export const setIcon = () => {};
	export const requireApiVersion = () => true;
`;
const bundle = buildSync({
	stdin: {
		contents: 'export { default } from "../src/main"; export * from "../src/settings";',
		resolveDir: import.meta.dirname,
	},
	write: false, bundle: true, format: "esm",
	alias: { obsidian: "data:text/javascript," + obsidian },
});
// vi.importActual cannot load data: URLs in vitest 4 ("Unexpected token '?'"), so use a native import.
// The URL holds only the bundle built above, so the unsafe-import rule does not apply.
const moduleUrl = "data:text/javascript," + encodeURIComponent(bundle.outputFiles[0].text);
// eslint-disable-next-line no-unsanitized/method -- in-memory bundle built from src/main.ts
const { default: GalleryCalloutPlugin, DEFAULT_SETTINGS, GallerySettingTab } = (await import(moduleUrl)) as typeof import("../src/main") & typeof import("../src/settings");

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function fixture() {
	vi.stubGlobal("createFragment", () => ({}));
	const app = {} as App;
	const plugin = new GalleryCalloutPlugin(app, {} as PluginManifest);
	plugin.settings = { ...DEFAULT_SETTINGS };
	const saved: (string | null)[] = [];
	const save = vi.fn(async (data: GallerySettings) => { saved.push(data.calloutType); });
	plugin.saveData = save;
	const pending = vi.spyOn(plugin, "saveSettings");
	const tab = new GallerySettingTab(app, plugin);
	const button = tab.getSettingDefinitions().find((item) => "action" in item && item.action);
	if (!button || !("action" in button) || !button.action) throw new Error("Missing Apply action");
	const action = button.action;
	function apply(raw: string) {
		void tab.setControlValue("calloutType", raw);
		action({} as HTMLElement, 0);
		// The button itself is fire-and-forget. Wait for the write it queued.
		const result = pending.mock.results.at(-1);
		if (result?.type === "return") return result.value;
	}
	return { plugin, tab, save, saved, apply };
}

it("applies the original type again while the first save is pending", async () => {
	const { plugin, tab, save, saved, apply } = fixture();
	let release!: () => void;
	let started!: () => void;
	const blocked = new Promise<void>((resolve) => { release = resolve; });
	const writing = new Promise<void>((resolve) => { started = resolve; });
	save.mockImplementationOnce(async (data) => {
		started();
		await blocked;
		saved.push(data.calloutType);
	});
	const first = apply("photo-gallery");
	await writing;
	expect(plugin.settings.calloutType).toBe("gallery");
	const second = apply("gallery");
	release();
	await Promise.all([first, second]);
	expect(saved).toEqual(["photo-gallery", "gallery"]);
	expect(plugin.settings.calloutType).toBe("gallery");
	expect(tab.getControlValue("calloutType")).toBe("gallery");
});

it("normalizes an unchanged draft without writing", async () => {
	const { tab, saved, apply } = fixture();
	await apply(" [!GALLERY] ");
	expect(saved).toEqual([]);
	expect(tab.getControlValue("calloutType")).toBe("gallery");
});

it("keeps the first type active if saving the queued return to gallery fails", async () => {
	const { plugin, tab, save, saved, apply } = fixture();
	vi.spyOn(console, "error").mockImplementation(() => {});
	save.mockImplementationOnce(async (data) => { saved.push(data.calloutType); })
		.mockRejectedValueOnce(new Error("write failed"));
	await Promise.all([apply("photo-gallery"), apply("[!Gallery]")]);
	expect(saved).toEqual(["photo-gallery"]);
	expect(plugin.settings.calloutType).toBe("photo-gallery");
	expect(tab.getControlValue("calloutType")).toBe("[!Gallery]");
	await apply("[!Gallery]");
	expect(plugin.settings.calloutType).toBe("gallery");
	expect(saved).toEqual(["photo-gallery", "gallery"]);
});

it("keeps the active type and editable draft on failure, then accepts a retry", async () => {
	const { plugin, tab, save, saved, apply } = fixture();
	vi.spyOn(console, "error").mockImplementation(() => {});
	save.mockRejectedValueOnce(new Error("write failed"));
	await apply("[!Photo-gallery]");
	expect(plugin.settings.calloutType).toBe("gallery");
	expect(tab.getControlValue("calloutType")).toBe("[!Photo-gallery]");
	await apply("[!Photo-gallery]");
	expect(saved).toEqual(["photo-gallery"]);
	expect(tab.getControlValue("calloutType")).toBe("photo-gallery");
});
