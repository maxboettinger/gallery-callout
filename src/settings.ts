import { App, PluginSettingTab, Setting } from "obsidian";
import type { GalleryMode, ThumbHeight } from "./options";
import type GalleryCalloutPlugin from "./main";

export interface GallerySettings {
	defaultMode: GalleryMode;
	defaultColumns: number;
	defaultHeight: ThumbHeight;
	thumbCaptions: boolean;
	lightbox: boolean;
}

export const DEFAULT_SETTINGS: GallerySettings = {
	defaultMode: "grid",
	defaultColumns: 3,
	defaultHeight: "medium",
	thumbCaptions: false,
	lightbox: true,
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
	body.style.setProperty("--gc-columns-default", String(settings.defaultColumns));
	body.style.setProperty("--gc-thumb-height-default", HEIGHT_PX[settings.defaultHeight]);
}

export function clearBodyState(): void {
	const body = document.body;
	body.classList.remove(...MODE_CLASSES, "gc-thumb-captions");
	body.style.removeProperty("--gc-columns-default");
	body.style.removeProperty("--gc-thumb-height-default");
}

export class GallerySettingTab extends PluginSettingTab {
	plugin: GalleryCalloutPlugin;

	constructor(app: App, plugin: GalleryCalloutPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Default layout")
			.setDesc("Used when the callout does not specify a mode token.")
			.addDropdown((d) =>
				d
					.addOptions({ grid: "Grid", masonry: "Masonry", carousel: "Carousel" })
					.setValue(this.plugin.settings.defaultMode)
					.onChange(async (value) => {
						this.plugin.settings.defaultMode = value as GalleryMode;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default columns")
			.setDesc("Grid and masonry column count when the callout does not specify one.")
			.addSlider((s) =>
				s
					.setLimits(2, 6, 1)
					.setValue(this.plugin.settings.defaultColumns)
					.onChange(async (value) => {
						this.plugin.settings.defaultColumns = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default thumbnail height")
			.addDropdown((d) =>
				d
					.addOptions({ short: "Short", medium: "Medium", tall: "Tall" })
					.setValue(this.plugin.settings.defaultHeight)
					.onChange(async (value) => {
						this.plugin.settings.defaultHeight = value as ThumbHeight;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Captions under thumbnails")
			.setDesc("Show the image's alt or display text below each thumbnail.")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.thumbCaptions).onChange(async (value) => {
					this.plugin.settings.thumbCaptions = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl)
			.setName("Open lightbox on click")
			.addToggle((t) =>
				t.setValue(this.plugin.settings.lightbox).onChange(async (value) => {
					this.plugin.settings.lightbox = value;
					await this.plugin.saveSettings();
				})
			);

		new Setting(containerEl).setName("How to use").setHeading();
		const help = containerEl.createDiv({ cls: "gc-settings-help" });
		help.createEl("p", {
			text:
				"A gallery is a normal callout of type \"gallery\" filled with ordinary image embeds. " +
				"Optional space-separated tokens after the | set the layout per callout: a mode " +
				"(grid, masonry or carousel), a column count (2–6) and a thumbnail height (short, " +
				"medium or tall). Tokens you omit fall back to the defaults above.",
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
	}
}
