import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const css = read("styles.css");
const sources = ["src/enhance.ts", "src/main.ts"].map((path) => ({ path, text: read(path) }));

/** Every selector list in the stylesheet, comments removed, at-rule preludes skipped. */
function selectors(text: string): string[] {
	const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "");
	const out: string[] = [];
	for (const match of stripped.matchAll(/([^{}]+)\{/g)) {
		const prelude = (match[1] ?? "").trim();
		if (prelude.startsWith("@")) continue;
		for (const part of splitTopLevel(prelude)) out.push(part.replace(/\s+/g, " ").trim());
	}
	return out;
}

/** Split a selector list on commas outside parentheses. */
function splitTopLevel(list: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < list.length; i++) {
		const ch = list[i];
		if (ch === "(") depth++;
		else if (ch === ")") depth--;
		else if (ch === "," && depth === 0) {
			parts.push(list.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(list.slice(start));
	return parts;
}

/** Drop whitespace inside parentheses so a compound such as `:is([a], [b])` reads as one token. */
function compact(selector: string): string {
	let depth = 0;
	let out = "";
	for (const ch of selector) {
		if (ch === "(") depth++;
		else if (ch === ")") depth--;
		if (depth > 0 && /\s/.test(ch)) continue;
		out += ch;
	}
	return out;
}

const all = selectors(css);
const gallery = all.filter((s) => s.includes(".callout"));

describe("active-type marker", () => {
	it("is the class the enhancer exports", () => {
		expect(read("src/enhance.ts")).toMatch(/export const GALLERY_MARKER = "gc-gallery";/);
	});

	it("keys every callout rule off the marker", () => {
		expect(gallery.length).toBeGreaterThan(20);
		for (const selector of gallery) expect(selector).toMatch(/\.callout\.gc-gallery/);
	});

	it("has no fixed-type selectors or old marker in CSS or source", () => {
		for (const text of [css, ...sources.map((s) => s.text)]) {
			expect(text).not.toMatch(/data-callout="gallery"/);
			expect(text).not.toMatch(/gc-enhanced/);
		}
	});

	it("keeps overlay and settings rules unscoped", () => {
		const unscoped = all.filter((s) => !s.includes(".callout"));
		expect(unscoped.some((s) => s.startsWith(".gc-lightbox"))).toBe(true);
		expect(unscoped.some((s) => s.startsWith(".gc-settings-help"))).toBe(true);
		for (const selector of unscoped) expect(selector).not.toMatch(/gc-gallery|callout-content|gc-nav|gc-dot|gc-item/);
	});
});

describe("owned-path scoping", () => {
	it("reaches content, title and controls only as direct children of the marked callout", () => {
		for (const selector of gallery) {
			for (const part of [".callout-content", ".callout-title", ".gc-nav", ".gc-dots"]) {
				if (!selector.includes(part)) continue;
				expect(compact(selector), selector).toMatch(new RegExp(`\\.callout\\.gc-gallery[^ ]* > \\${part}`));
			}
		}
	});

	it("reaches dots only through their direct container", () => {
		for (const selector of gallery.filter((s) => /\.gc-dot\b/.test(s))) {
			expect(selector, selector).toMatch(/> \.gc-dots > \.gc-dot/);
		}
	});

	it("reaches items and captions only inside owned content", () => {
		for (const selector of gallery.filter((s) => /\.gc-item|\.gc-caption|\bimg\b|\.internal-embed/.test(s))) {
			expect(selector, selector).toMatch(/> \.callout-content/);
		}
	});

	it("keeps the zoom cursor off linked images", () => {
		const cursor = css.match(/([^{}]+)\{\s*cursor: zoom-in;/);
		expect(cursor?.[1]).toMatch(/img:not\(a img\)/);
	});

	it("treats linked items as layout items in every mode", () => {
		for (const mode of ["grid", "masonry", "carousel"]) {
			const rules = gallery.filter((s) => s.includes(`[data-callout-metadata~="${mode}"]`) && / a[,)]/.test(s));
			expect(rules.length, mode).toBeGreaterThan(0);
		}
	});
});
