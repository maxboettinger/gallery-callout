import { setIcon } from "obsidian";
import { lightboxAlt, nextFocusIndex } from "./options";

export interface LightboxImage {
	src: string;
	caption: string;
}

export class Lightbox {
	private dismiss: (() => void) | null = null;

	open(images: LightboxImage[], start: number, opener: HTMLElement): void {
		this.close();
		if (images.length === 0) return;
		let index = Math.max(0, Math.min(start, images.length - 1));
		const listeners = new AbortController();
		const { signal } = listeners;
		const overlay = document.body.createDiv({
			cls: "gc-lightbox",
			attr: { role: "dialog", "aria-label": "Image viewer", "aria-modal": "true" },
		});
		this.dismiss = () => {
			listeners.abort();
			overlay.remove();
			if (opener.isConnected) opener.focus({ preventScroll: true });
		};
		overlay.addEventListener("click", (evt) => {
			if (evt.target === overlay) this.close();
		}, { signal });

		const image = overlay.createEl("img", { cls: "gc-lightbox-image" });
		const caption = overlay.createDiv({ cls: "gc-lightbox-caption" });
		const counter = overlay.createDiv({
			cls: "gc-lightbox-counter",
			attr: { "aria-live": "polite", "aria-atomic": "true" },
		});
		counter.toggleClass("gc-hidden", images.length < 2);

		function show(delta: number): void {
			index = (index + delta + images.length) % images.length;
			const current = images[index];
			image.alt = lightboxAlt(current.caption, index, images.length);
			image.src = current.src;
			caption.setText(current.caption);
			caption.toggleClass("gc-hidden", current.caption.length === 0);
			counter.setText(`${index + 1} / ${images.length}`);
		}

		const buttons: HTMLButtonElement[] = [];
		function button(name: string, label: string, icon: string, action: () => void): void {
			const el = overlay.createEl("button", {
				cls: `gc-lightbox-btn gc-lightbox-${name}`,
				attr: { "aria-label": label },
			});
			setIcon(el, icon);
			el.addEventListener("click", action, { signal });
			buttons.push(el);
		}
		button("close", "Close", "x", () => this.close());
		if (images.length > 1) {
			button("prev", "Previous image", "chevron-left", () => show(-1));
			button("next", "Next image", "chevron-right", () => show(1));
		}

		document.addEventListener("keydown", (evt) => {
			if (evt.key === "Escape") this.close();
			else if (evt.key === "ArrowLeft") show(-1);
			else if (evt.key === "ArrowRight") show(1);
			else if (evt.key === "Tab") {
				const current = buttons.findIndex((el) => el === document.activeElement);
				buttons[nextFocusIndex(current, buttons.length, evt.shiftKey)].focus();
			} else if (!evt.repeat || (evt.key !== "Enter" && evt.key !== " ")) return;
			// A held opener key must not also activate the newly focused Close button.
			evt.preventDefault();
			evt.stopPropagation();
		}, { capture: true, signal });
		show(0);
		buttons[0].focus();
	}

	close(): void {
		const dismiss = this.dismiss;
		this.dismiss = null;
		dismiss?.();
	}
}
