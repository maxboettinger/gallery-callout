import {
	App,
	Notice,
	PluginSettingTab,
	requireApiVersion,
	Setting,
	SettingDefinitionItem,
} from "obsidian";
import { DEFAULT_CALLOUT_TYPE, normalizeCalloutType, validateCalloutType } from "./options";
import type { GalleryMode, ThumbHeight } from "./options";
import type GalleryCalloutPlugin from "./main";

export interface GallerySettings {
	defaultMode: GalleryMode;
	defaultColumns: number;
	defaultHeight: ThumbHeight;
	thumbCaptions: boolean;
	lightbox: boolean;
	/** Invalid stored values disable both rendering and generation until corrected. */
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

export function applySettingsToBody(settings: GallerySettings, body: HTMLElement): void {
	body.classList.remove(...MODE_CLASSES);
	body.classList.add(`gc-mode-${settings.defaultMode}`);
	body.classList.toggle("gc-thumb-captions", settings.thumbCaptions);
	body.classList.toggle("gc-lightbox-enabled", settings.lightbox);
	body.style.setProperty("--gc-columns-default", String(settings.defaultColumns));
	body.style.setProperty("--gc-thumb-height-default", HEIGHT_PX[settings.defaultHeight]);
}

export function clearBodyState(body: HTMLElement): void {
	body.classList.remove(...MODE_CLASSES, "gc-thumb-captions", "gc-lightbox-enabled");
	body.style.removeProperty("--gc-columns-default");
	body.style.removeProperty("--gc-thumb-height-default");
}

export class GallerySettingTab extends PluginSettingTab {
	plugin: GalleryCalloutPlugin;
	private draft?: string;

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
			if ("action" in item && item.action) {
				const apply = item.action;
				setting.addButton((button) =>
					button.setButtonText("Apply").onClick(() => apply(setting.settingEl, 0))
				);
				continue;
			}
			if (!("control" in item) || !item.control) continue;
			const control = item.control;
			const value = this.getControlValue(control.key);
			if (control.type === "text") {
				setting.addText((text) => {
					const showError = (raw: string) => {
						const error = validateCalloutType(raw);
						text.inputEl.setCustomValidity(error ?? "");
						setting.setDesc(error ?? item.desc ?? "");
					};
					const initial = typeof value === "string" ? value : "";
					showError(initial);
					text.setValue(initial).setPlaceholder(control.placeholder ?? "").onChange((raw) => {
						showError(raw);
						void this.setControlValue(control.key, raw);
					});
				});
			} else if (control.type === "dropdown") {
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
				name: "Callout type",
				desc: "Enter a name or [!name], then apply it. Changing the type leaves your notes untouched.",
				control: {
					type: "text",
					key: "calloutType",
					placeholder: "photo-gallery",
					validate: (raw) => {
						// Invalid input never reaches setControlValue. Discard any valid prefix too.
						this.draft = raw;
						return validateCalloutType(raw);
					},
				},
			},
			{
				name: "Apply callout type",
				action: () => {
					void this.applyCalloutType();
				},
			},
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
						desc: helpFragment(this.plugin.settings.calloutType),
					},
				],
			},
		];
	}

	hide(): void {
		this.draft = undefined;
		super.hide();
	}

	getControlValue(key: string): unknown {
		if (key === "calloutType") return this.draft ?? this.plugin.settings.calloutType ?? "";
		return this.plugin.settings[key as keyof GallerySettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === "calloutType") {
			this.draft = typeof value === "string" ? value : "";
			return;
		}
		await this.plugin.saveSettings({ [key]: value });
	}

	private async applyCalloutType(): Promise<void> {
		const raw = this.draft ?? this.plugin.settings.calloutType ?? "";
		const type = normalizeCalloutType(raw);
		if (type === null) {
			new Notice(validateCalloutType(raw) ?? "Invalid callout type.");
			return;
		}
		if (type === this.plugin.settings.calloutType) return;
		await this.plugin.saveSettings({ calloutType: type });
		// The user may have hidden the tab or started another edit during the write.
		if (this.draft !== raw || this.plugin.settings.calloutType !== type) return;
		this.draft = undefined;
		if (requireApiVersion("1.13.0")) {
			this.update();
			this.containerEl.querySelector(".gc-settings-help")?.replaceWith(helpFragment(type));
		} else this.display();
	}
}

function helpFragment(type: string | null): DocumentFragment {
	return createFragment((frag) => {
		const help = frag.createDiv({ cls: "gc-settings-help" });
		if (type === null) {
			help.createEl("p", { text: "Apply a valid callout type to enable galleries and commands." });
			return;
		}
		help.createEl("p", {
			text:
				`Use [!${type}] with image embeds only. After |, separate options with spaces. ` +
				"Choose grid, masonry or carousel, 2 to 6 columns and short, medium or tall thumbnails. " +
				"Use plain to remove the box, title to keep the title, tile to size one image as a tile " +
				"and fit to show the whole image. Omitted options use the defaults above.",
		});
		help.createEl("pre", {
			text:
				`> [!${type}|masonry 3]\n` +
				"> ![[photo-1.png]]\n" +
				"> ![[photo-2.png|A caption]]\n" +
				"> ![](https://example.com/photo.jpg)",
		});
		help.createEl("p", {
			text:
				'"Insert gallery" adds an empty gallery at the cursor. ' +
				'"Turn selected images into gallery" wraps complete image lines. ' +
				'For a mixed selection, "Copy as gallery" copies the images as a gallery without editing the note.',
		});
	});
}
