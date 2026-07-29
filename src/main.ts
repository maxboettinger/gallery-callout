import { Editor, Plugin } from "obsidian";
import { buildGalleryCallout, extractImageEmbeds, GALLERY_SCAFFOLD } from "./insert";
import {
	applySettingsToBody,
	clearBodyState,
	DEFAULT_SETTINGS,
	GallerySettings,
	GallerySettingTab,
} from "./settings";
import { deriveCaption } from "./options";
import { Lightbox } from "./lightbox";
import {
	applyGalleryPadState,
	cleanupEnhancedGalleries,
	clearGalleryPadState,
	galleryPostProcessor,
	handleCarouselControlClick,
	updateCarouselDots,
} from "./enhance";

export default class GalleryCalloutPlugin extends Plugin {
	settings: GallerySettings = DEFAULT_SETTINGS;
	readonly lightbox = new Lightbox();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new GallerySettingTab(this.app, this));
		applySettingsToBody(this.settings);
		this.register(() => clearBodyState());
		this.register(() => this.lightbox.close());
		// GalleryEnhancer.onunload only fires on DOM detachment (note close / re-render), not
		// on plugin disable, so this plugin-level sweep is needed to avoid leaving orphaned
		// nav buttons, dots, item wrappers, and marker classes in still-open notes.
		this.register(() => cleanupEnhancedGalleries());
		applyGalleryPadState();
		this.registerEvent(this.app.workspace.on("css-change", () => applyGalleryPadState()));
		this.register(() => clearGalleryPadState());
		// Capture phase: must run before Obsidian's own delegated img/video click
		// handler (registered on the preview container in the bubble phase), which
		// opens its native mobile-image-viewer on mobile whenever the event reaches
		// it undisturbed. Intercepting in capture lets us stopPropagation() first.
		this.registerDomEvent(document, "click", (evt) => this.onDocumentClick(evt), { capture: true });
		// Carousel dot sync is also delegated (scroll doesn't bubble → capture).
		// "scrollend" too: the last "scroll" event can fire mid-snap-animation, leaving
		// the active dot one step behind; scrollend reports the settled position.
		this.registerDomEvent(document, "scroll", (evt) => updateCarouselDots(evt), { capture: true });
		this.registerDomEvent(document, "scrollend", (evt) => updateCarouselDots(evt), { capture: true });
		// Pop-out windows get the carousel handlers too (their DOM never sees main-window
		// listeners). The lightbox stays main-window-only — its overlay is built on the
		// main document.body — which is the documented pop-out limitation.
		this.registerEvent(
			this.app.workspace.on("window-open", (ww) => {
				this.registerDomEvent(ww.doc, "click", (evt) => handleCarouselControlClick(evt), {
					capture: true,
				});
				this.registerDomEvent(ww.doc, "scroll", (evt) => updateCarouselDots(evt), {
					capture: true,
				});
				this.registerDomEvent(ww.doc, "scrollend", (evt) => updateCarouselDots(evt), {
					capture: true,
				});
			})
		);
		this.registerMarkdownPostProcessor((el, ctx) => galleryPostProcessor(el, ctx, this.settings));

		this.addCommand({
			id: "insert-gallery",
			name: "Insert gallery",
			editorCallback: (editor: Editor) => {
				const cursor = editor.getCursor();
				// Callouts must start at a line start; break the line first when mid-line.
				const prefix = cursor.ch > 0 ? "\n" : "";
				editor.replaceRange(prefix + GALLERY_SCAFFOLD, cursor);
				editor.setCursor({ line: cursor.line + (prefix ? 2 : 1), ch: 2 });
			},
		});

		this.addCommand({
			id: "selection-to-gallery",
			name: "Turn selected images into gallery",
			editorCheckCallback: (checking: boolean, editor: Editor) => {
				const embeds = extractImageEmbeds(editor.getSelection());
				if (embeds.length === 0) return false;
				if (!checking) editor.replaceSelection(buildGalleryCallout(embeds));
				return true;
			},
		});
	}

	async loadSettings(): Promise<void> {
		const data = (await this.loadData()) as Partial<GallerySettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		applySettingsToBody(this.settings);
	}

	private onDocumentClick(evt: MouseEvent): void {
		if (handleCarouselControlClick(evt)) return;
		if (!this.settings.lightbox) return;
		const target = evt.target;
		if (!(target instanceof HTMLImageElement)) return;
		const callout = target.closest<HTMLElement>('.callout[data-callout="gallery"]');
		if (!callout || target.closest(".gc-lightbox")) return;
		const imgs = Array.from(callout.querySelectorAll<HTMLImageElement>(".callout-content img"));
		if (imgs.length === 0) return;
		evt.preventDefault();
		evt.stopPropagation();
		const images = imgs.map((img) => ({
			src: img.currentSrc || img.src,
			caption: deriveCaption(img.getAttribute("alt"), sourcePathOf(img)),
		}));
		this.lightbox.open(images, Math.max(0, imgs.indexOf(target)));
	}
}

function sourcePathOf(img: HTMLImageElement): string | null {
	const embed = img.closest(".internal-embed");
	return embed?.getAttribute("src") ?? img.getAttribute("src");
}
