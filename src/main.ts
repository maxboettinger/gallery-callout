import { Plugin } from "obsidian";
import {
	applySettingsToBody,
	clearBodyState,
	DEFAULT_SETTINGS,
	GallerySettings,
	GallerySettingTab,
} from "./settings";

export default class GalleryCalloutPlugin extends Plugin {
	settings: GallerySettings = DEFAULT_SETTINGS;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new GallerySettingTab(this.app, this));
		applySettingsToBody(this.settings);
		this.register(() => clearBodyState());
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		applySettingsToBody(this.settings);
	}
}
