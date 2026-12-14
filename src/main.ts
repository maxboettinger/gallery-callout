import { Editor, EditorPosition, Notice, Plugin } from "obsidian";
import {
	buildGalleryCallout,
	buildSelectionReplacement,
	classifySelection,
	detectLineEnding,
	offsetToPosition,
	planScaffoldInsert,
	positionToOffset,
	TextEdit,
} from "./insert";
import {
	applySettingsToBody,
	clearBodyState,
	DEFAULT_SETTINGS,
	GallerySettings,
	GallerySettingTab,
} from "./settings";
import { DEFAULT_CALLOUT_TYPE, deriveCaption, normalizeCalloutType } from "./options";
import { Lightbox } from "./lightbox";
import {
	applyGalleryPadState,
	cleanupEnhancedGalleries,
	clearGalleryPadState,
	galleryCalloutOf,
	galleryPostProcessor,
	handleCarouselControlClick,
	ownedImages,
	updateCarouselDots,
} from "./enhance";

export default class GalleryCalloutPlugin extends Plugin {
	settings: GallerySettings = DEFAULT_SETTINGS;
	readonly lightbox = new Lightbox();
	/** Documents with registered handlers: the main window and every open pop-out. */
	private readonly documents = new Set<Document>([document]);

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new GallerySettingTab(this.app, this));
		applySettingsToBody(this.settings);
		this.register(() => clearBodyState());
		this.register(() => this.lightbox.close());
		// GalleryEnhancer.onunload only fires on DOM detachment (note close / re-render), not
		// on plugin disable, so this plugin-level sweep is needed to avoid leaving orphaned
		// nav buttons, dots, item wrappers, and marker classes in still-open notes.
		this.register(() => {
			for (const doc of this.documents) cleanupEnhancedGalleries(doc);
		});
		applyGalleryPadState(this.settings.calloutType);
		this.registerEvent(
			this.app.workspace.on("css-change", () => applyGalleryPadState(this.settings.calloutType))
		);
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
				this.documents.add(ww.doc);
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
		this.registerEvent(this.app.workspace.on("window-close", (ww) => this.documents.delete(ww.doc)));
		this.registerMarkdownPostProcessor((el, ctx) => galleryPostProcessor(el, ctx, this.settings));

		// Every command re-reads the editor when it runs, so the availability check and the
		// edit always see the same document. None of them acts on several selections.
		this.addCommand({
			id: "insert-gallery",
			name: "Insert gallery",
			editorCheckCallback: (checking: boolean, editor: Editor) => {
				const type = this.settings.calloutType;
				const cursor = singleCaret(editor);
				if (type === null || !cursor) return false;
				if (!checking) insertScaffold(editor, cursor, type);
				return true;
			},
		});

		this.addCommand({
			id: "selection-to-gallery",
			name: "Turn selected images into gallery",
			editorCheckCallback: (checking: boolean, editor: Editor) => {
				const type = this.settings.calloutType;
				const selection = type === null ? null : readSelection(editor);
				if (type === null || !selection) return false;
				const edit = buildSelectionReplacement(selection.doc, selection.from, selection.to, type);
				if (!edit) return false;
				if (!checking) applyEdit(editor, selection.doc, edit);
				return true;
			},
		});

		this.addCommand({
			id: "copy-as-gallery",
			name: "Copy as gallery",
			editorCheckCallback: (checking: boolean, editor: Editor) => {
				const type = this.settings.calloutType;
				const selection = type === null ? null : readSelection(editor);
				if (type === null || !selection) return false;
				const found = classifySelection(selection.doc, selection.from, selection.to);
				if (found.kind !== "mixed") return false;
				// Clipboard only: this path never writes to the editor.
				if (!checking) void copyToClipboard(buildGalleryCallout(found.embeds, type));
				return true;
			},
		});
	}

	async loadSettings(): Promise<void> {
		const loaded: unknown = await this.loadData();
		const data =
			loaded !== null && typeof loaded === "object" ? (loaded as Record<string, unknown>) : {};
		this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
		// Only a missing key gets the default. An invalid saved value becomes null, which
		// keeps generation off until the user corrects it.
		this.settings.calloutType =
			"calloutType" in data ? normalizeCalloutType(data.calloutType) : DEFAULT_CALLOUT_TYPE;
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		applySettingsToBody(this.settings);
	}

	private onDocumentClick(evt: MouseEvent): void {
		if (handleCarouselControlClick(evt)) return;
		if (!this.settings.lightbox) return;
		// Modified and non-primary clicks keep their normal action.
		if (evt.button !== 0 || evt.ctrlKey || evt.metaKey || evt.shiftKey || evt.altKey) return;
		const target = evt.target;
		if (!(target instanceof HTMLImageElement) || target.closest(".gc-lightbox")) return;
		const callout = galleryCalloutOf(target);
		if (!callout) return;
		// Linked, broken and unloaded images are not in the list and keep their native click.
		const imgs = ownedImages(callout);
		const index = imgs.indexOf(target);
		if (index < 0) return;
		evt.preventDefault();
		evt.stopPropagation();
		const images = imgs.map((img) => ({
			src: img.currentSrc || img.src,
			caption: deriveCaption(img.getAttribute("alt"), sourcePathOf(img)),
		}));
		this.lightbox.open(images, index);
	}
}

/** The cursor when the editor has exactly one empty selection, else null. */
function singleCaret(editor: Editor): EditorPosition | null {
	const selections = editor.listSelections();
	const only = selections[0];
	if (selections.length !== 1 || !only) return null;
	const { anchor, head } = only;
	return anchor.line === head.line && anchor.ch === head.ch ? head : null;
}

function insertScaffold(editor: Editor, cursor: EditorPosition, type: string): void {
	const line = editor.getLine(cursor.line);
	const following = cursor.line < editor.lastLine() ? editor.getLine(cursor.line + 1) : null;
	const previous = cursor.line > 0 ? editor.getLine(cursor.line - 1) : null;
	const plan = planScaffoldInsert(line.slice(0, cursor.ch), line.slice(cursor.ch), following, type, {
		previousLine: previous,
		eol: detectLineEnding(editor.getValue()),
	});
	const from = { line: cursor.line, ch: 0 };
	const to = { line: cursor.line, ch: line.length };
	editor.transaction({
		changes: [{ from, to, text: plan.text }],
		selection: { from: { line: cursor.line + plan.cursorLine, ch: plan.cursorCh } },
	});
}

/** The document and the one non-empty selection as ordered offsets into it, or null for
 *  no selection, several selections, or positions that do not map onto the text. */
function readSelection(editor: Editor): { doc: string; from: number; to: number } | null {
	const selections = editor.listSelections();
	const only = selections[0];
	if (selections.length !== 1 || !only || !editor.getSelection().includes("![")) return null;
	const doc = editor.getValue();
	const anchor = positionToOffset(doc, only.anchor.line, only.anchor.ch);
	const head = positionToOffset(doc, only.head.line, only.head.ch);
	if (anchor === null || head === null) return null;
	const from = Math.min(anchor, head);
	const to = Math.max(anchor, head);
	// The offsets come from our own line split; refuse to act if they disagree with the
	// editor's view of the same range (line endings the split does not know).
	const range = editor.getRange(offsetToPosition(doc, from), offsetToPosition(doc, to));
	if (range.replace(/\r/g, "") !== doc.slice(from, to).replace(/\r/g, "")) return null;
	return { doc, from, to };
}

function applyEdit(editor: Editor, doc: string, edit: TextEdit): void {
	const from = offsetToPosition(doc, edit.from);
	const to = offsetToPosition(doc, edit.to);
	editor.transaction({ changes: [{ from, to, text: edit.text }] });
}

async function copyToClipboard(text: string): Promise<void> {
	try {
		// activeWindow is the focused window, which may be a pop-out.
		await activeWindow.navigator.clipboard.writeText(text);
		new Notice("Gallery copied to the clipboard.");
	} catch {
		new Notice("Could not copy the gallery to the clipboard.");
	}
}

function sourcePathOf(img: HTMLImageElement): string | null {
	const embed = img.closest(".internal-embed");
	return embed?.getAttribute("src") ?? img.getAttribute("src");
}
