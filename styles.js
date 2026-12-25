/*
 * Choosing how the mirror looks. The settings show the styles side by side, like Appearance on a
 * Mac. Customize opens them as a gallery to swipe through, like the faces of an Apple Watch, where
 * single widgets can have another design too. Each style remembers its own changes.
 *
 * The previews are drawn by the mirror's own code, in mirror/ (made by cloud/build-previews.js).
 */
import "./mirror/designs.js";
import "./mirror/sample.js";
import "./mirror/stage.js";
import "./mirror/icons.js";

const { CATALOG, SETS, designsOf, has } = globalThis.WidgetDesigns;
const { WidgetStage, WeatherMotion } = globalThis;

// The notices, like "No internet", go with the style.
const WIDGETS = ["clock", "greeting", "agenda", "calendar", "weather", "forecast", "commute", "medication", "mail", "news"];
const STILL = "svg * { animation: none !important; }"; // Nine moving mirrors would wear on a phone's battery.
const SETTLE_MS = 120; // how long after the last bit of a swipe the gallery has come to rest

const usual = (set, widget) => SETS[set].designs[widget] ?? "original";
const designName = (widget, design) => (design === "original" ? "Original" : CATALOG[widget].designs[design].name);

// Only real changes, always in the same order, so that equal styles look equal.
function tidy (set, changes) {
	return Object.fromEntries(WIDGETS
		.map((widget) => [widget, changes?.[widget]])
		.filter(([widget, design]) => (design === "original" || has(widget, design)) && design !== usual(set, widget)));
}

/**
 * @param {object} [saved] the style in a mirror's settings
 * @returns {{set: string, changes: object}} the style to edit, with the changes to every set
 */
export function readStyle (saved) {
	return {
		set: Object.hasOwn(SETS, saved?.set) ? saved.set : "original",
		changes: Object.fromEntries(Object.keys(SETS).map((set) => [set, tidy(set, saved?.changes?.[set])]))
	};
}

/**
 * @param {{set: string, changes: object}} style the style as edited
 * @returns {object|undefined} what to save, or undefined for the original without changes
 */
export function styleToSave ({ set, changes }) {
	const changed = Object.entries(changes).filter(([, widgets]) => Object.keys(widgets).length > 0);
	return set === "original" && changed.length === 0 ? undefined : { set, changes: Object.fromEntries(changed) };
}

/**
 * @param {object} app the parts of app.js this uses
 * @returns {object} the styles in the settings, their own screen, and what app.js tells them
 */
export function createStyles (app) {
	const { state, actions, root, escapeHtml } = app;
	const style = () => state.draft.style;
	let openWidget = null; // the widget whose designs are showing
	let settling = null;

	// ---------- the previews ----------

	const kept = new Map(); // Each preview's element, moved to the new page whenever the screen is drawn again.
	let assets = null;
	let loading = null;

	async function load () {
		const text = async (name) => {
			const response = await fetch(new URL(`mirror/${name}`, import.meta.url));
			if (!response.ok) throw new Error(`${name}: ${response.status}`);
			return response.text();
		};
		const sheet = (css) => {
			const made = new CSSStyleSheet();
			made.replaceSync(css);
			return made;
		};
		const fonts = document.createElement("link");
		fonts.rel = "stylesheet";
		fonts.href = new URL("mirror/fonts.css", import.meta.url).href;
		document.head.append(fonts);
		const [css, icons, originals] = await Promise.all(["mirror.css", "icons.css", "originals.json"].map(text));
		assets = { css: sheet(css), icons: sheet(icons + STILL), originals: JSON.parse(originals) };
	}

	// Shrink what's drawn to the room there is.
	const fit = new ResizeObserver((entries) => requestAnimationFrame(() => {
		for (const { target } of entries) {
			const drawn = target.shadowRoot?.firstElementChild;
			if (!drawn || target.clientWidth === 0) continue;
			const scale = target.clientWidth / drawn.offsetWidth;
			drawn.style.transform = `scale(${scale})`;
			if (target.dataset.tile) target.style.height = `${Math.ceil(drawn.offsetHeight * scale)}px`;
		}
	}));

	function preview (slot) {
		const { mirror, set, tile } = slot.dataset;
		const key = tile ?? `${mirror} ${set}`;
		let host = kept.get(key);
		if (!host) {
			host = document.createElement("span");
			host.className = "preview";
			host.setAttribute("aria-hidden", "true");
			if (tile) host.dataset.tile = tile;
			host.attachShadow({ mode: "open" });
			kept.set(key, host);
		}
		if (host.parentNode !== slot) slot.replaceChildren(host);
		if (!assets) return;

		const { ownerName, location } = state.draft;
		const options = { originals: assets.originals, owner: ownerName.trim(), place: location?.name.split(",")[0] };
		const html = tile ? WidgetStage.tile(...tile.split(" "), options) : WidgetStage.mirror(designsOf(set, style().changes[set]), options);
		if (host.drawn === html) return;
		host.drawn = html;
		host.shadowRoot.adoptedStyleSheets = [assets.css];
		host.shadowRoot.innerHTML = html;
		WeatherMotion.animateIcons(host.shadowRoot, assets.icons);
		fit.unobserve(host);
		fit.observe(host);
	}

	// Draw the previews on the page. Without a connection they stay dark, and choosing still works.
	function drawPreviews () {
		const slots = root.querySelectorAll("[data-mirror], [data-tile-slot]");
		if (slots.length === 0) return;
		for (const slot of slots) preview(slot);
		if (assets) return;
		loading ??= load().then(drawPreviews, () => {
			loading = null; // Try again the next time the screen is drawn.
		});
	}

	// ---------- the gallery ----------

	const faces = () => root.querySelector("[data-faces]");
	const faceOf = (set) => faces().querySelector(`[data-set="${set}"]`);
	// How far a row is scrolled when one of the things in it is in the middle.
	const middle = (item) => item.offsetLeft + item.offsetWidth / 2 - item.parentNode.clientWidth / 2;
	const glide = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
	const showDesign = (design, behavior) => design.parentNode.scrollTo({ left: middle(design), behavior });

	function showChosen (behavior = "instant") {
		faces().scrollTo({ left: middle(faceOf(style().set)), behavior });
	}

	function choose (set) {
		if (set === style().set) return;
		style().set = set;
		for (const element of root.querySelectorAll("[data-faces] [data-set], .pages [data-set]")) element.classList.toggle("chosen", element.dataset.set === set);
		for (const face of faces().children) {
			face.setAttribute("aria-checked", String(face.dataset.set === set));
			face.tabIndex = face.dataset.set === set ? 0 : -1;
		}
		drawWidgets();
		app.changed();
	}

	// Whichever mirror a swipe leaves in the middle is the chosen one.
	root.addEventListener("scroll", (event) => {
		if (!event.target.hasAttribute?.("data-faces")) return;
		clearTimeout(settling);
		settling = setTimeout(() => {
			if (state.screen !== "style" || !faces()) return;
			const distance = (face) => Math.abs(middle(face) - faces().scrollLeft);
			choose([...faces().children].reduce((a, b) => (distance(b) < distance(a) ? b : a)).dataset.set);
		}, SETTLE_MS);
	}, true); // Scrolling doesn't bubble.

	// On a keyboard the mirrors are one stop, and the arrows go from one to the next. As separate
	// stops, passing over them would scroll them past, which chooses them.
	root.addEventListener("keydown", (event) => {
		const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
		const face = event.target.closest?.("[data-faces] [data-set]");
		if (!step || !face) return;
		event.preventDefault();
		const next = step < 0 ? face.previousElementSibling : face.nextElementSibling;
		if (!next) return;
		choose(next.dataset.set);
		next.focus({ preventScroll: true });
		showChosen(glide());
	});

	function drawWidgets () {
		root.querySelector("#widgets").innerHTML = widgetsHtml();
		drawPreviews();
	}

	Object.assign(actions, {
		setStyle (element) {
			style().set = element.dataset.set;
			app.render();
		},

		openStyle () {
			openWidget = null;
			state.error = "";
			state.settingsScroll = window.scrollY;
			app.show("style");
		},

		closeStyle () {
			state.error = "";
			app.show("settings", state.settingsScroll);
		},

		showFace (element) {
			choose(element.dataset.set);
			showChosen(glide());
		},

		openWidget (element) {
			const { widget } = element.dataset;
			openWidget = openWidget === widget ? null : widget;
			drawWidgets();
			root.querySelector(`[data-action="openWidget"][data-widget="${widget}"]`).focus({ preventScroll: true });
			const chosen = root.querySelector(".design[aria-pressed='true']");
			if (chosen) showDesign(chosen, "instant");
		},

		setDesign (element) {
			const { widget, design } = element.dataset;
			const { set, changes } = style();
			changes[set] = tidy(set, { ...changes[set], [widget]: design });
			for (const button of element.parentNode.children) button.setAttribute("aria-pressed", String(button === element));
			showDesign(element, glide());
			root.querySelector(`[data-design-of="${widget}"]`).textContent = designName(widget, design);
			root.querySelector("[data-action='resetStyle']").hidden = Object.keys(changes[set]).length === 0;
			drawPreviews();
			app.changed();
		},

		resetStyle () {
			style().changes[style().set] = {};
			drawWidgets();
			app.changed();
		}
	});

	// ---------- what's on the screen ----------

	const sets = Object.entries(SETS);

	function widgetsHtml () {
		const { set, changes } = style();
		const designs = designsOf(set, changes[set]);
		const row = (widget) => {
			const open = openWidget === widget;
			const design = designs[widget] ?? "original";
			return `
			<div class="widget-choice">
				<button type="button" class="row" data-action="openWidget" data-widget="${widget}" aria-expanded="${open}">
					<span class="label">${escapeHtml(CATALOG[widget].name)}</span>
					<span class="muted"><span data-design-of="${widget}">${escapeHtml(designName(widget, design))}</span> <span class="chevron">${open ? "⌃" : "›"}</span></span></button>
				${open ? `
				<div class="designs ${widget === "news" ? "wide" : ""}" role="group" aria-label="${escapeHtml(CATALOG[widget].name)}">${["original", ...Object.keys(CATALOG[widget].designs)].map((name) => `
					<button type="button" class="design" data-action="setDesign" data-widget="${widget}" data-design="${name}" aria-pressed="${name === design}">
						<span class="design-art" data-tile-slot data-tile="${widget} ${name}"></span><span class="design-name">${escapeHtml(designName(widget, name))}</span></button>`).join("")}
				</div>` : ""}
			</div>`;
		};
		return `
			<div class="group">${WIDGETS.map(row).join("")}</div>
			<p class="switch-line"><button type="button" class="link" data-action="resetStyle" ${Object.keys(changes[set]).length > 0 ? "" : "hidden"}>Undo my changes to ${escapeHtml(SETS[set].name)}</button></p>`;
	}

	return {
		// The screen was just drawn: fill in its previews.
		mount () {
			drawPreviews();
			if (state.screen === "style") showChosen();
		},

		// The styles side by side, in the mirror's settings.
		section () {
			const { set, changes } = style();
			const count = Object.keys(changes[set]).length;
			return `
			<h2 class="section-title">Style</h2>
			<div class="group">
				<div class="looks" role="group" aria-label="Style">${sets.map(([name, { name: title }]) => `
					<button type="button" class="look" data-action="setStyle" data-set="${name}" aria-pressed="${name === set}">
						<span class="look-mirror" data-mirror="small" data-set="${name}"></span><span>${escapeHtml(title)}</span></button>`).join("")}
				</div>
				<button type="button" class="row" data-action="openStyle"><span class="label">Customize</span>
					<span class="muted">${count > 0 ? `${count} ${count === 1 ? "change" : "changes"} ` : ""}<span class="chevron">›</span></span></button>
			</div>`;
		},

		screen () {
			const { set } = style();
			const chosen = (name) => (name === set ? "chosen" : "");
			return `
			<header class="top">
				<button type="button" class="link back" data-action="closeStyle">‹ ${escapeHtml(state.draft.name.trim() || "Mirror")}</button>
				<h1>Style</h1>
			</header>
			<div class="faces" data-faces role="radiogroup" aria-label="Style">${sets.map(([name, { name: title, about }]) => `
				<button type="button" class="face ${chosen(name)}" data-action="showFace" data-set="${name}" role="radio" aria-checked="${name === set}" tabindex="${name === set ? 0 : -1}">
					<span class="face-mirror" data-mirror="large" data-set="${name}"></span>
					<span class="face-name">${escapeHtml(title)}</span><span class="muted">${escapeHtml(about)}</span></button>`).join("")}
			</div>
			<div class="pages" aria-hidden="true">${sets.map(([name]) => `<span class="${chosen(name)}" data-set="${name}"></span>`).join("")}</div>
			<p class="hint sample">The previews show a sample morning.</p>

			<h2 class="section-title">Widgets</h2>
			<div id="widgets">${widgetsHtml()}</div>
			${app.saveBar()}`;
		}
	};
}
