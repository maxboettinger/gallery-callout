import { setIcon } from "obsidian";

export interface LightboxImage {
	src: string;
	caption: string;
}

export class Lightbox {
	private overlay: HTMLElement | null = null;
	private imageEl: HTMLImageElement | null = null;
	private captionEl: HTMLElement | null = null;
	private counterEl: HTMLElement | null = null;
	private images: LightboxImage[] = [];
	private index = 0;

	private readonly onKeyDown = (evt: KeyboardEvent): void => {
		if (evt.key === "Escape") this.close();
		else if (evt.key === "ArrowLeft") this.step(-1);
		else if (evt.key === "ArrowRight") this.step(1);
		else return;
		evt.preventDefault();
		evt.stopPropagation();
	};

	open(images: LightboxImage[], start: number): void {
		if (images.length === 0) return;
		this.close();
		this.images = images;
		this.index = Math.max(0, Math.min(start, images.length - 1));

		this.overlay = document.body.createDiv({ cls: "gc-lightbox" });
		this.overlay.addEventListener("click", (evt) => {
			if (evt.target === this.overlay) this.close();
		});

		this.imageEl = this.overlay.createEl("img", { cls: "gc-lightbox-image" });
		this.captionEl = this.overlay.createDiv({ cls: "gc-lightbox-caption" });
		this.counterEl = this.overlay.createDiv({ cls: "gc-lightbox-counter" });

		const close = this.overlay.createEl("button", {
			cls: "gc-lightbox-btn gc-lightbox-close",
			attr: { "aria-label": "Close" },
		});
		setIcon(close, "x");
		close.addEventListener("click", () => this.close());

		const multi = images.length > 1;
		if (multi) {
			const prev = this.overlay.createEl("button", {
				cls: "gc-lightbox-btn gc-lightbox-prev",
				attr: { "aria-label": "Previous image" },
			});
			setIcon(prev, "chevron-left");
			prev.addEventListener("click", () => this.step(-1));

			const next = this.overlay.createEl("button", {
				cls: "gc-lightbox-btn gc-lightbox-next",
				attr: { "aria-label": "Next image" },
			});
			setIcon(next, "chevron-right");
			next.addEventListener("click", () => this.step(1));
		}

		document.addEventListener("keydown", this.onKeyDown, true);
		this.show();
	}

	close(): void {
		document.removeEventListener("keydown", this.onKeyDown, true);
		this.overlay?.remove();
		this.overlay = null;
		this.images = [];
	}

	private step(delta: number): void {
		this.index = (this.index + delta + this.images.length) % this.images.length;
		this.show();
	}

	private show(): void {
		const current = this.images[this.index];
		if (!current || !this.imageEl || !this.captionEl || !this.counterEl) return;
		this.imageEl.src = current.src;
		this.captionEl.setText(current.caption);
		this.captionEl.toggleClass("gc-hidden", current.caption.length === 0);
		this.counterEl.setText(`${this.index + 1} / ${this.images.length}`);
		this.counterEl.toggleClass("gc-hidden", this.images.length < 2);
	}
}
