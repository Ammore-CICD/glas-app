/* Made by cloud/build-previews.js from modules/widgets/dev/stage.js. Change it there, then run that again. */
/* global WidgetDesigns, WidgetSample */

/*
 * A mirror drawn on a page, wearing any mix of designs, with the sample morning in sample.js. The
 * comparison page (gallery.html) and the previews in the phone app share this file. It makes HTML
 * for a shadow root with stage.css, because the mirror's own styles would restyle the page.
 */
(function (root) {
	// Where config.js puts each widget, and the module that draws it.
	const PLACES = {
		network: ["top center", "networkmonitor"],
		clock: ["top left", "clock"],
		greeting: ["top left", "compliments"],
		agenda: ["top left", "outlook"],
		calendar: ["top left", "calendar"],
		weather: ["top right", "weather"],
		forecast: ["top right", "weather"],
		commute: ["top right", "commute"],
		mail: ["top right", "outlook"],
		medication: ["bottom left", "medication"],
		news: ["bottom bar", "newsfeed"],
		setup: ["bottom right", "cloud"]
	};
	const PERSON = "<svg class=\"person\" viewBox=\"0 0 400 700\" aria-hidden=\"true\"><path d=\"M200 40c52 0 84 40 84 98 0 40-14 74-38 94v36c0 14 10 24 30 32l60 24c40 16 62 46 62 92v284H2V416c0-46 22-76 62-92l60-24c20-8 30-18 30-32v-36c-24-20-38-54-38-94 0-58 32-98 84-98z\"/></svg>";

	const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	const greeting = (owner) => (owner ? `Good Morning ${owner}!` : "Good Morning!");

	/**
	 * The sample morning for one widget, as readers.js would hand it over.
	 * @param {string} widget a key of CATALOG in designs.js
	 * @param {object} options as for onPage()
	 * @returns {object} what the widget has to show
	 */
	function data (widget, { leaving, owner, place, qr }) {
		const S = WidgetSample;
		const now = leaving ? S.at("08:40") : S.now;
		switch (widget) {
			case "clock": return { now, hour24: false };
			case "greeting": return { now, text: greeting(owner) };
			case "agenda": return { now, hour24: false, events: S.events.map((event) => ({ ...event, start: new Date(event.start), end: new Date(event.end) })) };
			case "calendar": return { now, hour24: false, name: S.calendarName, events: S.calendar };
			case "weather": return { ...S.weather, place };
			case "forecast": return { now, days: S.forecast };
			case "commute": return { now, hour24: false, trips: [{ ...S.commute, name: "Work", arriveBy: S.at("09:00") }] };
			case "medication": return { now, hour24: false, ...S.medication };
			case "mail": return { now, more: false, messages: S.mail.map((message) => ({ ...message, received: new Date(message.received) })) };
			case "news": return { now, index: 0, items: S.news.map((item) => ({ title: item.title, source: S.newsSource, published: new Date(S.now - item.minutesAgo * 60000) })) };
			case "setup": return { code: S.pairingCode, qr, offline: false };
			case "alert": return { kind: "notification", ...S.alert };
			default: return {};
		}
	}

	/**
	 * One widget as it sits on the mirror's page.
	 * @param {string} widget a key of CATALOG in designs.js
	 * @param {string} [design] one of its designs; without one, or "original", what the module draws itself
	 * @param {object} options what to draw with
	 * @param {object} options.originals originals.json
	 * @param {boolean} [options.leaving] when it's time to leave, instead of earlier that morning
	 * @param {string} [options.owner] who the mirror greets; "" for nobody by name
	 * @param {string} [options.place] the city
	 * @param {string[]} [options.qr] qr.json, for the setup screen
	 * @returns {string} HTML
	 */
	function onPage (widget, design = "original", { originals, leaving = false, owner = "Emily", place = WidgetSample.place, qr } = {}) {
		if (design === "original") {
			return originals[leaving ? "leaving" : "morning"][widget]
				.replaceAll(WidgetSample.greeting, () => escapeHtml(greeting(owner)))
				.replaceAll(WidgetSample.place, () => escapeHtml(place));
		}
		const drawn = WidgetDesigns.draw(widget, design, data(widget, { leaving, owner, place, qr })).outerHTML;
		if (widget === "alert") return `<div class="ns-box"><div class="ns-box-inner">${drawn}</div></div>`;
		return `<div class="module ${PLACES[widget][1]}"><div class="module-content">${drawn}</div></div>`;
	}

	/**
	 * One widget on its own, 340 pixels wide (the news is as wide as the mirror).
	 * @param {string} name a key of CATALOG in designs.js
	 * @param {string} design one of its designs, or "original"
	 * @param {object} options as for onPage()
	 * @returns {string} HTML
	 */
	function tile (name, design, options) {
		const region = PLACES[name]?.[0] ?? "top center";
		return `<div class="tile-inner ${name === "news" ? "is-wide" : name === "setup" ? "is-setup" : ""} ${region}">${onPage(name, design, options)}</div>`;
	}

	/**
	 * The whole mirror, 1080 by 1920 pixels, with someone faintly in front of it.
	 * @param {object} designs the design each widget has; one that isn't there has its original design
	 * @param {object} options as for onPage(), and `moment`: "morning", "leaving", "offline", "alert" or "setup"
	 * @returns {string} HTML
	 */
	function mirror (designs, options) {
		const { moment = "morning" } = options;
		const setup = moment === "setup";
		const shown = Object.keys(PLACES).filter((name) => (name === "setup" ? setup : !setup && (name !== "network" || moment === "offline")));
		const drawAll = (region) => shown
			.filter((name) => PLACES[name][0] === region)
			.map((name) => onPage(name, designs[name], { ...options, leaving: moment === "leaving" }))
			.join("");
		const at = (region) => `<div class="region ${region}"><div class="container">${drawAll(region)}</div></div>`;
		return `<div class="mirror">${setup ? "" : PERSON}<div class="screen">
			<div class="region top bar"><div class="container"></div>${at("top left")}${at("top center")}${at("top right")}</div>
			<div class="region bottom bar"><div class="container">${drawAll("bottom bar")}</div>${at("bottom left")}${at("bottom right")}</div>
			${moment === "alert" ? onPage("alert", designs.alert, options) : ""}</div></div>`;
	}

	root.WidgetStage = { mirror, tile };
}(globalThis));
