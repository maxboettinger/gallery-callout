import {
	App,
	PluginSettingTab,
	requireApiVersion,
	Setting,
	SettingDefinitionItem,
} from "obsidian";
import { DEFAULT_CALLOUT_TYPE } from "./options";
import type { GalleryMode, ThumbHeight } from "./options";
import type GalleryCalloutPlugin from "./main";

export interface GallerySettings {
	defaultMode: GalleryMode;
	defaultColumns: number;
	defaultHeight: ThumbHeight;
	thumbCaptions: boolean;
	lightbox: boolean;
	/** The one active callout type. Null while the saved value is invalid: generation
	 *  (and, from enhancement on, plugin treatment) stays off until it is corrected. */
	calloutType: string | null;
}

export const DEFAULT_SETTINGS: GallerySettings = {
	defaultMode: "grid",
	defaultColumns: 3,
	defaultHeight: "medium",
	thumbCaptions: false,
	lightbox: true,
	calloutType: DEFAULT_CALLOUT_TYPE,
};

const HEIGHT_PX: Record<ThumbHeight, string> = {
	short: "120px",
	medium: "180px",
	tall: "260px",
};

const MODE_CLASSES = ["gc-mode-grid", "gc-mode-masonry", "gc-mode-carousel"];

export function applySettingsToBody(settings: GallerySettings): void {
	const body = document.body;
	body.classList.remove(...MODE_CLASSES);
	body.classList.add(`gc-mode-${settings.defaultMode}`);
	body.classList.toggle("gc-thumb-captions", settings.thumbCaptions);
	body.classList.toggle("gc-lightbox-enabled", settings.lightbox);
	body.style.setProperty("--gc-columns-default", String(settings.defaultColumns));
	body.style.setProperty("--gc-thumb-height-default", HEIGHT_PX[settings.defaultHeight]);
}

export function clearBodyState(): void {
	const body = document.body;
	body.classList.remove(...MODE_CLASSES, "gc-thumb-captions", "gc-lightbox-enabled");
	body.style.removeProperty("--gc-columns-default");
	body.style.removeProperty("--gc-thumb-height-default");
}

export class GallerySettingTab extends PluginSettingTab {
	plugin: GalleryCalloutPlugin;

	constructor(app: App, plugin: GalleryCalloutPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	// Declarative settings (Obsidian 1.13+): the base display() renders these, and the
	// app's settings search can index them. On older versions the base class has no
	// declarative renderer (the tab would come up blank), so display() falls back to a
	// small imperative walk over the same definitions — one source of truth either way.
	display(): void {
		if (requireApiVersion("1.13.0")) {
			super.display();
			return;
		}
		this.containerEl.empty();
		this.renderDefinitions(this.getSettingDefinitions());
	}

	private renderDefinitions(items: SettingDefinitionItem[]): void {
		for (const item of items) {
			if ("type" in item && item.type === "group") {
				new Setting(this.containerEl).setName(item.heading ?? "").setHeading();
				this.renderDefinitions(item.items ?? []);
				continue;
			}
			if (!("name" in item)) continue;
			const setting = new Setting(this.containerEl).setName(item.name);
			if (item.desc) setting.setDesc(item.desc);
			if (!("control" in item) || !item.control) continue;
			const control = item.control;
			const value = (this.plugin.settings as unknown as Record<string, unknown>)[control.key];
			if (control.type === "dropdown") {
				setting.addDropdown((d) =>
					d
						.addOptions(control.options)
						.setValue((value as string | undefined) ?? control.defaultValue ?? "")
						.onChange((v) => this.setControlValue(control.key, v))
				);
			} else if (control.type === "slider") {
				setting.addSlider((s) =>
					s
						.setLimits(control.min, control.max, control.step)
						.setValue(Number(value ?? control.defaultValue))
						.onChange((v) => this.setControlValue(control.key, v))
				);
			} else if (control.type === "toggle") {
				setting.addToggle((t) =>
					t
						.setValue(Boolean(value ?? control.defaultValue))
						.onChange((v) => this.setControlValue(control.key, v))
				);
			}
		}
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Default layout",
				desc: "Used when the callout does not specify a mode token.",
				control: {
					type: "dropdown",
					key: "defaultMode",
					options: { grid: "Grid", masonry: "Masonry", carousel: "Carousel" },
					defaultValue: DEFAULT_SETTINGS.defaultMode,
				},
			},
			{
				name: "Default columns",
				desc: "Grid and masonry column count when the callout does not specify one.",
				control: {
					type: "slider",
					key: "defaultColumns",
					min: 2,
					max: 6,
					step: 1,
					defaultValue: DEFAULT_SETTINGS.defaultColumns,
				},
			},
			{
				name: "Default thumbnail height",
				control: {
					type: "dropdown",
					key: "defaultHeight",
					options: { short: "Short", medium: "Medium", tall: "Tall" },
					defaultValue: DEFAULT_SETTINGS.defaultHeight,
				},
			},
			{
				name: "Captions under thumbnails",
				desc: "Show the image's alt or display text below each thumbnail.",
				control: { type: "toggle", key: "thumbCaptions", defaultValue: DEFAULT_SETTINGS.thumbCaptions },
			},
			{
				name: "Open lightbox on click",
				control: { type: "toggle", key: "lightbox", defaultValue: DEFAULT_SETTINGS.lightbox },
			},
			{
				type: "group",
				heading: "How to use",
				items: [
					{
						name: "Writing a gallery",
						aliases: ["syntax", "tokens", "example", "help"],
						desc: helpFragment(),
					},
				],
			},
		];
	}

	// The base implementation persists plugin.settings, but saveSettings() also
	// re-applies body-level state (mode class, default vars) so changes take effect live.
	async setControlValue(key: string, value: unknown): Promise<void> {
		(this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
		await this.plugin.saveSettings();
	}
}

function helpFragment(): DocumentFragment {
	return createFragment((frag) => {
		const help = frag.createDiv({ cls: "gc-settings-help" });
		help.createEl("p", {
			text:
				"A gallery is a normal callout of type \"gallery\" filled with ordinary image embeds. " +
				"Optional space-separated tokens after the | set the layout per callout: a mode " +
				"(grid, masonry or carousel), a column count (2–6), a thumbnail height (short, " +
				"medium or tall) and \"plain\" to drop the callout box and show only the images. " +
				"Tokens you omit fall back to the defaults above.",
		});
		help.createEl("pre", {
			text:
				"> [!gallery|masonry 3]\n" +
				"> ![[photo-1.png]]\n" +
				"> ![[photo-2.png|A caption]]\n" +
				"> ![](https://example.com/photo.jpg)",
		});
		help.createEl("p", {
			text:
				"The \"Insert gallery\" command scaffolds an empty gallery at the cursor, and " +
				"\"Turn selected images into gallery\" wraps the image embeds in the current " +
				"selection into one.",
		});
	});
}
