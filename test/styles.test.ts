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

/** Drop whitespace inside parentheses and brackets so a compound such as
 *  `:is([a], [b])` or `[a~="x" i]` reads as one token. */
function compact(selector: string): string {
	let depth = 0;
	let out = "";
	for (const ch of selector) {
		if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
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
			const rules = gallery.filter((s) => s.includes(`[data-callout-metadata~="${mode}" i]`) && / a[,)]/.test(s));
			expect(rules.length, mode).toBeGreaterThan(0);
		}
	});
});

// ===== Layout, overrides and titles (Task 6) =====
// The checks below evaluate the stylesheet's own selectors against modelled callouts, so they
// test what the rules match rather than how they are spelled.

interface Rule {
	selectors: string[];
	body: string;
}

/** Leaf rules with their declarations; at-rule wrappers are flattened. */
function rules(text: string): Rule[] {
	const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "");
	const out: Rule[] = [];
	for (const match of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const prelude = (match[1] ?? "").trim();
		if (prelude.startsWith("@")) continue;
		out.push({ selectors: splitTopLevel(prelude).map((p) => p.replace(/\s+/g, " ").trim()), body: match[2] ?? "" });
	}
	return out;
}

const allRules = rules(css);

function rulesWith(declaration: RegExp, selector: RegExp = /./): Rule[] {
	return allRules.filter((r) => declaration.test(r.body) && r.selectors.some((s) => selector.test(s)));
}

function only(declaration: RegExp, selector?: RegExp): Rule {
	const found = rulesWith(declaration, selector);
	expect(found.length, String(declaration)).toBe(1);
	return found[0] as Rule;
}

/** Split on `sep` outside parentheses, brackets and quotes. */
function splitOutside(text: string, sep: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let quoted = false;
	let start = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (ch === '"') quoted = !quoted;
		if (quoted) continue;
		if (ch === "(" || ch === "[") depth++;
		else if (ch === ")" || ch === "]") depth--;
		else if (ch === sep && depth === 0) {
			parts.push(text.slice(start, i));
			start = i + 1;
		}
	}
	parts.push(text.slice(start));
	return parts.map((p) => p.trim()).filter((p) => p !== "");
}

/** The selector part that matches the callout itself: everything before the first top-level `>`. */
function calloutPart(selector: string): string {
	return splitOutside(selector, ">")[0] ?? "";
}

/** Index just past the bracket or parenthesis that closes the one at `open`. */
function closing(text: string, open: number): number {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === "(" || text[i] === "[") depth++;
		else if (text[i] === ")" || text[i] === "]") depth--;
		if (depth === 0) return i + 1;
	}
	throw new Error(`Unbalanced: ${text}`);
}

/** A modelled callout: its metadata tokens as written, extra callout classes, body classes,
 *  and whether its content holds more than one layout item. */
interface Callout {
	tokens: string[];
	classes?: string[];
	body?: string[];
	multi: boolean;
}

/** The `:has()` argument every rule uses for "more than one layout item". */
const MULTI = "> .callout-content > :not(br) ~ :not(br), > .callout-content > p > :not(br) ~ :not(br)";

function matchCompound(compound: string, c: Callout, target: "callout" | "body"): boolean {
	let rest = compound;
	while (rest) {
		const cls = /^\.([\w-]+)/.exec(rest);
		const type = /^([a-z]+)/.exec(rest);
		const pseudo = /^:(is|not|has)\(/.exec(rest);
		if (cls) {
			const name = cls[1] as string;
			const own = target === "body" ? (c.body ?? []) : ["callout", "gc-gallery", ...(c.classes ?? [])];
			if (!own.includes(name)) return false;
			rest = rest.slice(cls[0].length);
		} else if (type) {
			if ((type[1] === "body") !== (target === "body")) return false;
			rest = rest.slice(type[0].length);
		} else if (rest.startsWith("[")) {
			const end = closing(rest, 0);
			const attr = /^\[data-callout-metadata~="([^"]+)"( i)?\]$/.exec(rest.slice(0, end));
			if (!attr) throw new Error(`Unexpected attribute ${rest.slice(0, end)}`);
			const [, token, insensitive] = attr;
			const same = (t: string) => (insensitive ? t.toLowerCase() === token?.toLowerCase() : t === token);
			if (target !== "callout" || !c.tokens.some(same)) return false;
			rest = rest.slice(end);
		} else if (pseudo) {
			const end = closing(rest, pseudo[0].length - 1);
			const arg = rest.slice(pseudo[0].length, end - 1);
			let ok: boolean;
			if (pseudo[1] === "has") {
				expect(arg.replace(/\s+/g, " ").trim()).toBe(MULTI);
				ok = target === "callout" && c.multi;
			} else {
				const any = splitOutside(arg, ",").some((s) => matchComplex(s, c, target));
				ok = pseudo[1] === "is" ? any : !any;
			}
			if (!ok) return false;
			rest = rest.slice(end);
		} else {
			throw new Error(`Unexpected selector text ${rest}`);
		}
	}
	return true;
}

/** A complex selector without child combinators: an optional `body…` ancestor, then the subject. */
function matchComplex(selector: string, c: Callout, target: "callout" | "body"): boolean {
	const compounds = splitOutside(selector, " ");
	const subject = compounds.pop() ?? "";
	if (!matchCompound(subject, c, target)) return false;
	return compounds.every((a) => target === "callout" && matchCompound(a, c, "body"));
}

/** True when any selector of the rule matches the modelled callout. */
function applies(rule: Rule, c: Callout): boolean {
	return rule.selectors.some((s) => matchComplex(calloutPart(s), c, "callout"));
}

type Layout = "grid" | "masonry" | "carousel";
const MODES: Layout[] = ["grid", "masonry", "carousel"];

/** Spec: a lone `tile` is a grid tile in any mode; otherwise carousel > masonry > grid, then the default. */
function expectedLayout(c: Callout, fallback: Layout): Layout {
	const tokens = c.tokens.map((t) => t.toLowerCase());
	if (tokens.includes("tile") && !c.multi) return "grid";
	return (["carousel", "masonry", "grid"] as Layout[]).find((m) => tokens.includes(m)) ?? fallback;
}

function subsets<T>(items: T[]): T[][] {
	return items.reduce<T[][]>((acc, item) => [...acc, ...acc.map((s) => [...s, item])], [[]]);
}

/** Every combination of mode, tile, plain and title tokens, both cases, all defaults, lone and multi. */
const callouts: { c: Callout; fallback: Layout }[] = [];
for (const tokens of subsets(["grid", "masonry", "carousel", "tile", "plain", "title", "fit"])) {
	for (const upper of [false, true]) {
		for (const fallback of MODES) {
			for (const multi of [false, true]) {
				callouts.push({
					c: { tokens: tokens.map((t) => (upper ? t.toUpperCase() : t)), body: [`gc-mode-${fallback}`], multi },
					fallback,
				});
			}
		}
	}
}

/** The one rule that lays out each mode, looked up on use so a miss fails its test only. */
const layoutRules: Record<Layout, Rule> = {
	get grid() {
		return only(/display: grid/);
	},
	get masonry() {
		return only(/(^|\s)columns:/);
	},
	get carousel() {
		return only(/scroll-snap-type/);
	},
};

describe("mode routing", () => {
	it("matches every metadata token case-insensitively, negations included", () => {
		const attributes = css.replace(/\/\*[\s\S]*?\*\//g, "").match(/\[data-callout-metadata[^\]]*\]/g) ?? [];
		expect(attributes.length).toBeGreaterThan(20);
		for (const attr of attributes) expect(attr).toMatch(/^\[data-callout-metadata~="[a-z0-9]+" i\]$/);
	});

	it("routes every callout to exactly one layout, by precedence, then the default", () => {
		for (const { c, fallback } of callouts) {
			const matched = MODES.filter((m) => applies(layoutRules[m], c));
			expect(matched, JSON.stringify(c)).toEqual([expectedLayout(c, fallback)]);
		}
	});

	it("lets an explicit mode displace a conflicting default both ways", () => {
		const grid = { tokens: ["grid"], body: ["gc-mode-carousel"], multi: true };
		const carousel = { tokens: ["carousel"], body: ["gc-mode-grid"], multi: true };
		expect(applies(layoutRules.grid, grid) && !applies(layoutRules.carousel, grid)).toBe(true);
		expect(applies(layoutRules.carousel, carousel) && !applies(layoutRules.grid, carousel)).toBe(true);
	});

	it("keys every mode-dependent rule off one of the layout rules' callout selectors", () => {
		const canonical = MODES.map((m) => {
			const [selector, ...others] = layoutRules[m].selectors;
			expect(others).toEqual([]);
			return compact(calloutPart(selector ?? ""));
		});
		const modal = gallery.filter((s) => /~="(grid|masonry|carousel)"|gc-mode-/.test(s));
		expect(modal.length).toBeGreaterThan(10);
		for (const selector of modal) {
			const part = compact(calloutPart(selector));
			expect(canonical.some((prefix) => part.includes(prefix)), selector).toBe(true);
		}
	});

	it("gives grid and masonry bottom padding, never carousel or plain", () => {
		const rule = only(/padding-bottom: var\(--gc-pad-bottom/);
		for (const { c, fallback } of callouts) {
			const plain = c.tokens.some((t) => t.toLowerCase() === "plain");
			const want = expectedLayout(c, fallback) !== "carousel" && !plain;
			const padded = { ...c, body: [...(c.body ?? []), "gc-pad-bottom"] };
			expect(applies(rule, padded), JSON.stringify(c)).toBe(want);
			expect(applies(rule, c)).toBe(false);
		}
	});
});

describe("pane-based columns", () => {
	const grid = (): string => layoutRules.grid.body;

	it("has no viewport breakpoint and one provisional minimum tile width", () => {
		expect(css).not.toMatch(/@media[^{]*width/);
		expect(only(/--gc-min-tile:/).body).toMatch(/--gc-min-tile: 120px;/);
	});

	it("uses the actual gap and the explicit or default count", () => {
		expect(grid()).toMatch(/\bgap: var\(--gc-gap\);/);
		expect(layoutRules.masonry.body).toMatch(/column-gap: var\(--gc-gap\);/);
		expect(only(/--gc-n:/).body).toMatch(/--gc-n: var\(--gc-columns, var\(--gc-columns-default, 3\)\);/);
	});

	it("caps grid columns at N and drops them to fit the pane, down to one shrunk column", () => {
		const template = /grid-template-columns: repeat\(auto-fill, minmax\((.+), 1fr\)\);/.exec(grid());
		expect(template).not.toBeNull();
		const expression = (template?.[1] ?? "")
			.replace(/var\(--gc-min-tile\)/g, "120")
			.replace(/var\(--gc-n\)/g, "N")
			.replace(/var\(--gc-gap\)/g, "G")
			.replace(/100%/g, "W")
			.replace(/(\d)px/g, "$1")
			.replace(/\b(min|max)\(/g, "Math.$1(");
		expect(expression).toMatch(/^[\d\s.WNG()+\-*/,a-zA-Z]+$/);
		const minimum = new Function("W", "N", "G", `return ${expression};`) as (w: number, n: number, g: number) => number;
		for (const G of [0, 4, 8, 12]) {
			for (let N = 1; N <= 6; N++) {
				for (let W = 40; W <= 1600; W += 0.25) {
					const M = minimum(W, N, G);
					// CSS Grid auto-fill: as many tracks of the minimum size as fit, at least one.
					const tracks = Math.max(1, Math.floor((W + G) / (M + G)));
					const want = Math.min(N, Math.max(1, Math.floor((W + G) / (120 + G))));
					expect(tracks, `W=${W} N=${N} G=${G}`).toBe(want);
					expect(M).toBeLessThanOrEqual(W);
				}
			}
		}
	});

	it("gives masonry the same cap and minimum through column width and count", () => {
		expect(layoutRules.masonry.body).toMatch(/columns: var\(--gc-min-tile\) var\(--gc-n\);/);
	});

	it("applies the masonry gap and break rules to layout items only, never inside captioned or linked items", () => {
		const items = [only(/margin-bottom/, /masonry/), only(/flex: 0 0 100%/)];
		for (const rule of items) {
			expect(rule.selectors).toHaveLength(2);
			for (const selector of rule.selectors) {
				expect(selector).toMatch(/> \.callout-content (> p )?> :is\(\.internal-embed, img, a, \.gc-item\)$/);
			}
		}
	});
});

describe("lone items, tiles and fit", () => {
	/** Model of the content children; `item` is any accepted layout item, `gc-item` a captioned one. */
	interface El {
		tag: string;
		cls?: string[];
		children?: El[];
		parent?: El;
	}
	const el = (tag: string, children: El[] = [], cls: string[] = []): El => {
		const node: El = { tag, cls, children };
		for (const child of children) child.parent = node;
		return node;
	};
	const embed = () => el("span", [el("img")], ["internal-embed", "image-embed"]);
	const linked = () => el("a", [embed()]);
	const captioned = () => el("span", [embed(), el("span", [], ["gc-caption"])], ["gc-item"]);

	function matchSimple(node: El, compound: string): boolean {
		const not = /^:not\(([a-z]+)\)$/.exec(compound);
		if (not) return node.tag !== not[1];
		if (compound.startsWith(".")) return (node.cls ?? []).includes(compound.slice(1));
		return node.tag === compound;
	}

	/** Evaluate a relative `:has()` selector built from `>`, `~`, tags, classes and `:not(tag)`. */
	function has(root: El, relative: string): boolean {
		const steps = relative.trim().split(/\s+/);
		let current: El[] = [root];
		for (let i = 0; i < steps.length; i += 2) {
			const [combinator, compound] = [steps[i], steps[i + 1] ?? ""];
			const next: El[] = [];
			for (const node of current) {
				const pool =
					combinator === ">" ? (node.children ?? []) : (node.parent?.children ?? []).slice((node.parent?.children ?? []).indexOf(node) + 1);
				next.push(...pool.filter((n) => matchSimple(n, compound)));
			}
			current = next;
		}
		return current.length > 0;
	}

	const shapes: [string, El[], boolean][] = [
		["embed", [el("p", [embed()])], false],
		["linked", [el("p", [linked()])], false],
		["captioned", [el("p", [captioned()])], false],
		["raw img", [el("img")], false],
		["trailing break", [el("p", [embed(), el("br")])], false],
		["two in one paragraph", [el("p", [embed(), el("br"), linked()])], true],
		["two paragraphs", [el("p", [embed()]), el("p", [captioned()])], true],
		["raw img and paragraph", [el("img"), el("p", [embed()])], true],
	];

	it("counts layout items across accepted shapes, ignoring breaks and caption children", () => {
		for (const [name, children, multi] of shapes) {
			const callout = el("div", [el("div", children, ["callout-content"])], ["callout"]);
			expect(splitOutside(MULTI, ",").some((r) => has(callout, r)), name).toBe(multi);
		}
	});

	it("keeps a lone grid or masonry item full width and leaves carousel and tiles alone", () => {
		const rule = only(/--gc-columns: 1;/);
		expect(rule.body).toMatch(/--gc-thumb-height: auto;/);
		for (const { c, fallback } of callouts) {
			const tile = c.tokens.some((t) => t.toLowerCase() === "tile");
			const want = !c.multi && !tile && expectedLayout(c, fallback) !== "carousel";
			expect(applies(rule, c), JSON.stringify(c)).toBe(want);
		}
	});

	it("fills grid tiles with one shared fit value on every image, cover unless fit", () => {
		const fill = only(/object-fit: var\(--gc-fit\)/);
		expect(fill.selectors).toHaveLength(1);
		expect(fill.selectors[0]).toMatch(/> \.callout-content :is\(\.internal-embed, a, \.gc-item, img\)$/);
		expect(calloutPart(fill.selectors[0] ?? "")).toBe(calloutPart(layoutRules.grid.selectors[0] ?? ""));
		expect(only(/--gc-fit: cover/).selectors).toEqual([".callout.gc-gallery"]);
		const contain = only(/--gc-fit: contain/);
		for (const { c } of callouts) {
			expect(applies(contain, c)).toBe(c.tokens.some((t) => t.toLowerCase() === "fit"));
		}
	});

	it("leaves caption wrappers no competing object-fit and carousel images contained", () => {
		const wrapperRules = allRules.filter((r) => r.selectors.some((s) => s.startsWith(".callout.gc-gallery > .callout-content .gc-item")));
		expect(wrapperRules.length).toBeGreaterThan(0);
		for (const rule of wrapperRules) {
			expect(rule.body, rule.selectors.join()).not.toMatch(/object-fit/);
		}
		expect(only(/object-fit: contain/, /\.callout-content/).selectors.every((s) => calloutPart(s) === calloutPart(layoutRules.carousel.selectors[0] ?? ""))).toBe(true);
	});
});

describe("titles and folds", () => {
	const hide = (): Rule => only(/display: none/, /> \.callout-title$/);
	const titled = (tokens: string[], classes: string[]): Callout => ({ tokens, classes, multi: true });

	it("hides auto and plain titles but never a forced or foldable title row, in both hide paths", () => {
		for (const tokens of subsets(["plain", "title"])) {
			for (const classes of subsets(["gc-no-title", "is-collapsible"])) {
				for (const upper of [false, true]) {
					const written = tokens.map((t) => (upper ? t.toUpperCase() : t));
					const want =
						(classes.includes("gc-no-title") || tokens.includes("plain")) &&
						!tokens.includes("title") &&
						!classes.includes("is-collapsible");
					expect(applies(hide(), titled(written, classes)), `${written} ${classes}`).toBe(want);
				}
			}
		}
		expect(rulesWith(/display: none/, /> \.callout-title$/)).toHaveLength(1);
	});

	it("removes only the callout icon under plain and keeps the fold indicator", () => {
		const icon = only(/display: none/, /> \.callout-title > \.callout-icon$/);
		for (const tokens of subsets(["plain", "title"])) {
			expect(applies(icon, titled(tokens, ["is-collapsible"]))).toBe(tokens.includes("plain"));
		}
		expect(gallery.filter((s) => s.includes("callout-fold"))).toEqual([]);
	});

	it("pads only hidden auto titles at the top and skips plain", () => {
		const pad = only(/padding-top: var\(--gc-titleless-pad-top/);
		for (const tokens of subsets(["plain", "title"])) {
			for (const classes of subsets(["gc-no-title", "is-collapsible"])) {
				const want = classes.includes("gc-no-title") && !classes.includes("is-collapsible") && tokens.length === 0;
				const c = { ...titled(tokens, classes), body: ["gc-titleless-pad"] };
				expect(applies(pad, c), `${tokens} ${classes}`).toBe(want);
			}
		}
	});
});
