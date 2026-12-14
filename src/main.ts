import { Component, Editor, EditorPosition, Notice, Plugin } from "obsidian";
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
import { DEFAULT_CALLOUT_TYPE, normalizeCalloutType } from "./options";
import { Lightbox } from "./lightbox";
import {
	applyGalleryPadState,
	cleanupEnhancedGalleries,
	clearGalleryPadState,
	eventElement,
	galleryCalloutOf,
	GalleryRegistry,
	handleCarouselControlClick,
	IMAGE_EVENTS,
	isActiveTypeCallout,
	isOwnedFold,
	ownedImages,
	trackFoldClick,
	updateCarouselDots,
	viewerCaption,
} from "./enhance";

export default class GalleryCalloutPlugin extends Plugin {
	settings: GallerySettings = DEFAULT_SETTINGS;
	readonly lightbox = new Lightbox();
	private readonly documents = new Map<Document, Component>();
	private readonly galleries = new GalleryRegistry();
	private pendingSave = Promise.resolve();

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new GallerySettingTab(this.app, this));
		this.register(() => {
			this.galleries.clear();
			this.lightbox.close();
		});
		this.openDocument(document);
		const workspace = this.app.workspace;
		// Enabling the plugin can happen after pop-outs already exist.
		workspace.iterateAllLeaves((leaf) => this.openDocument(leaf.view.containerEl.ownerDocument));
		this.registerEvent(workspace.on("window-open", (win) => this.openDocument(win.doc)));
		this.registerEvent(workspace.on("window-close", (win) => {
			const handlers = this.documents.get(win.doc);
			if (handlers) this.removeChild(handlers);
		}));
		this.registerEvent(workspace.on("css-change", () => {
			for (const doc of this.documents.keys()) applyGalleryPadState(this.settings.calloutType, doc);
		}));
		this.registerMarkdownPostProcessor((el, ctx) => this.galleries.process(el, ctx, this.settings));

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

	// Serialize quick edits. Commands and render children keep reading the committed
	// settings object while a write is pending, including when a write fails.
	saveSettings(changes: Partial<GallerySettings>): Promise<void> {
		this.pendingSave = this.pendingSave.then(async () => {
			// A queued Apply can restore the type that was active when the user clicked.
			if (changes.calloutType === this.settings.calloutType && Object.keys(changes).length === 1) return;
			const next = { ...this.settings, ...changes };
			try {
				await this.saveData(next);
			} catch (error) {
				console.error("gallery-callout: save failed", error);
				new Notice("Could not save gallery settings.");
				return;
			}
			Object.assign(this.settings, next);
			this.lightbox.close();
			this.galleries.refresh(this.settings);
			for (const doc of this.documents.keys()) this.refreshDocument(doc);
		});
		return this.pendingSave;
	}

	private refreshDocument(doc: Document): void {
		applySettingsToBody({ ...this.settings, lightbox: this.settings.lightbox && doc === document }, doc.body);
		applyGalleryPadState(this.settings.calloutType, doc);
		this.galleries.refreshDocument(doc, this.settings);
	}

	private openDocument(doc: Document): void {
		if (this.documents.has(doc)) return;
		// Removing this child releases the document's listeners when a pop-out closes.
		const handlers = this.addChild(new Component());
		this.documents.set(doc, handlers);
		handlers.register(() => {
			this.documents.delete(doc);
			this.galleries.releaseDocument(doc);
			cleanupEnhancedGalleries(doc);
			clearGalleryPadState(doc);
			clearBodyState(doc.body);
		});
		// Live Preview clones carry attributes but no listeners.
		handlers.registerDomEvent(doc, "click", (evt) => this.onActivation(evt), true);
		handlers.registerDomEvent(doc, "keydown", (evt) => this.onActivation(evt), true);
		for (const event of ["scroll", "scrollend"] as const) {
			handlers.registerDomEvent(doc, event, updateCarouselDots, true);
		}
		for (const event of IMAGE_EVENTS) {
			handlers.registerDomEvent(doc, event, (evt) => {
				const target = eventElement(evt);
				if (!target?.instanceOf(HTMLImageElement)) return;
				this.galleries.syncImage(target, this.settings);
			}, true);
		}
		this.refreshDocument(doc);
	}

	private onActivation(evt: MouseEvent | KeyboardEvent): void {
		if ("key" in evt && (evt.isComposing || (evt.key !== "Enter" && evt.key !== " "))) return;
		const target = eventElement(evt);
		if (!target) return;
		if ("button" in evt) trackFoldClick(target);
		if (evt.defaultPrevented || evt.ctrlKey || evt.metaKey || evt.shiftKey || evt.altKey || target.closest("a")) return;
		if ("button" in evt && (evt.button !== 0 || handleCarouselControlClick(evt, target))) return;

		const callout = galleryCalloutOf(target);
		if (!callout || !isActiveTypeCallout(callout, this.settings.calloutType)) return;
		if ("key" in evt && isOwnedFold(target, callout)) {
			evt.preventDefault();
			evt.stopPropagation();
			if (!evt.repeat) target.click();
			return;
		}
		if (!this.settings.lightbox || target.ownerDocument !== document || !target.instanceOf(HTMLImageElement)) return;
		// Linked, broken and unloaded images are not in the list and keep their native click.
		const imgs = ownedImages(callout);
		const index = imgs.indexOf(target);
		if (index < 0) return;
		evt.preventDefault();
		evt.stopPropagation();
		if ("key" in evt && evt.repeat) return;
		const images = imgs.map((img) => ({
			src: img.currentSrc || img.src,
			caption: viewerCaption(img),
		}));
		this.lightbox.open(images, index, target);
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
