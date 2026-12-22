/* Made by cloud/build-previews.js from modules/weathermotion/icons.js. Change it there, then run that again. */
/*
 * The animated weather icons: which icon a weather module icon name gets, and its SVG.
 *
 * The weather module names its icons after the Weather Icons font ("day-sunny", "night-showers",
 * "snow-wind", ...), and each provider picks from about 200 of them. Rather than list them all,
 * this reads the name: what's falling, if anything, then cloud, then a clear sky; and whether
 * it's day or night, for the sun or moon behind the cloud. Names it can't read (like "na") keep
 * the font's icon.
 *
 * Every icon is drawn on a 64 x 64 grid in currentColor, so the weather module's bright and
 * dimmed classes still apply. The motion is in icons.css.
 */
(function (root) {
	/**
	 * What to draw for a Weather Icons name.
	 * @param {string} name A Weather Icons name without its "wi-" prefix, like "day-showers".
	 * @returns {{weather: string, sky: ("day"|"night"|null)} | null} null to keep the font's icon.
	 */
	function iconFor (name) {
		if (typeof name !== "string") return null;
		name = name.toLowerCase();
		const sky = name.startsWith("night") || name.includes("moon") ? "night" : name.startsWith("day") || name.includes("sun") ? "day" : null;
		const icon = (weather, withSky = sky) => ({ weather, sky: withSky });

		// Snow first: some providers name heavy snow "snow-thunderstorm".
		if ((/snow/).test(name)) return icon("snow");
		if ((/thunderstorm|lightning|storm/).test(name)) return icon("storm");
		if ((/sleet|rain-mix|hail/).test(name)) return icon("sleet");
		if ((/sprinkle|drizzle/).test(name)) return icon("drizzle");
		if ((/rain|showers/).test(name)) return icon("rain");
		if ((/fog|haze|smoke|smog|dust|sandstorm/).test(name)) return icon("fog");
		if ((/wind|gust|tornado|hurricane/).test(name)) return icon("wind", null);
		if ((/overcast/).test(name)) return icon("cloudy", null);
		if ((/cloud/).test(name)) return sky ? icon("partly-cloudy") : icon("cloudy");
		if (name === "day-sunny" || name === "sunny" || name === "day-clear") return icon("clear", "day");
		if (name === "night-clear" || name === "clear" || (/^moon/).test(name)) return icon("clear", "night");
		return null;
	}

	// A cloud with a flat bottom: three circles (10, 13 and 11 wide) on the line y = 46.
	const CLOUD = "M20 46a10 10 0 0 1-.96-19.95a13 13 0 0 1 25.61-2.05a11 11 0 1 1 .35 22H20z";
	// A crescent: a circle of 14 at (30, 34) less one of 12 at (38, 27).
	const MOON = "M28.17 20.12A14 14 0 1 0 43.51 37.66A12 12 0 0 1 28.17 20.12z";
	const STAR = "M0-4l1 3 3 1-3 1-1 3-1-3-3-1 3-1z";
	const BOLT = "M33 34l-8 13h7l-4 13 12-16h-7l4-10z";

	const LINE = 3.2; // line width, like the Weather Icons font's
	const GAP = 3; // clear space between a shape and what's behind it
	const round = (v) => Math.round(v * 100) / 100;

	/**
	 * An outlined shape, moved and scaled, with its line kept LINE wide.
	 * @param {string} d the shape's path
	 * @param {number} x where to move it
	 * @param {number} y where to move it
	 * @param {number} scale how much to scale it
	 * @param {string} motion its animation class
	 * @param {string} [inside] more SVG to move with it
	 * @returns {string} SVG content
	 */
	function outline (d, x, y, scale, motion, inside = "") {
		return `<g transform="translate(${x} ${y}) scale(${scale})"><g class="${motion}">`
			+ `<path class="gap" style="stroke-width:${round((LINE + 2 * GAP) / scale)}" d="${d}"/>`
			+ `<path class="o" style="stroke-width:${round(LINE / scale)}" d="${d}"/>${inside}</g></g>`;
	}

	const cloud = (x, y, scale, motion = "drift") => outline(CLOUD, x, y, scale, motion);
	// A storm cloud lights up when the bolt flashes.
	const stormCloud = (x, y, scale) => outline(CLOUD, x, y, scale, "drift", `<path class="f lit" d="${CLOUD}"/>`);
	const moon = (x, y, scale) => outline(MOON, x, y, scale, "rock");

	// A sun of radius r at (cx, cy), its eight rays turning.
	function sun (cx, cy, r) {
		let rays = "";
		for (let i = 0; i < 8; i++) {
			const [cos, sin] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
			rays += `<line x1="${round(cx + 1.5 * r * cos)}" y1="${round(cy + 1.5 * r * sin)}" x2="${round(cx + 1.95 * r * cos)}" y2="${round(cy + 1.95 * r * sin)}"/>`;
		}
		return `<g class="s spin">${rays}</g><circle class="gap" cx="${cx}" cy="${cy}" r="${r}"/><circle class="o" cx="${cx}" cy="${cy}" r="${r}"/>`;
	}

	// Falling things: [x, delay in seconds]. Negative delays start them mid-fall.
	const drops = (spots, length = 6) => spots.map(([x, delay]) => `<line class="s drop" style="animation-delay:${delay}s" x1="${x}" y1="42" x2="${x - 2}" y2="${42 + length}"/>`).join("");
	const flakes = (spots) => spots.map(([x, delay]) => `<circle class="f flake" style="animation-delay:${delay}s" cx="${x}" cy="44" r="2.3"/>`).join("");

	/**
	 * A raised cloud over what's falling, with the sun or moon peeking out behind it.
	 * @param {string} sky "day", "night" or null
	 * @param {string} below what falls from the cloud
	 * @param {Function} over the cloud to draw
	 * @returns {string} SVG content
	 */
	function precipitation (sky, below, over = cloud) {
		if (!sky) return `${below}${over(0, -8, 1)}`;
		const behind = sky === "day" ? sun(19, 17, 6.5) : moon(-1, -9, 0.62);
		return `${behind}${below}${over(6, -3, 0.88)}`;
	}

	const FOG = "<g class=\"s\"><line class=\"slide\" x1=\"12\" y1=\"44\" x2=\"44\" y2=\"44\"/><line class=\"slide rev\" x1=\"20\" y1=\"51\" x2=\"52\" y2=\"51\"/><line class=\"slide late\" x1=\"14\" y1=\"58\" x2=\"40\" y2=\"58\"/></g>";

	const DRAW = {
		clear: (sky) => (sky === "night"
			? `${moon(2, -2, 1)}<path class="f twinkle" transform="translate(48 16)" d="${STAR}"/><path class="f twinkle late" transform="translate(53 31) scale(.7)" d="${STAR}"/>`
			: sun(32, 32, 10.5)),
		"partly-cloudy": (sky) => `${sky === "night" ? moon(-4, -8, 0.8) : sun(23, 22, 8)}${cloud(8, 11, 0.84)}`,
		cloudy: () => `<g class="back">${cloud(22, 2, 0.66, "drift-back")}</g>${cloud(-1, 10, 0.86)}`,
		drizzle: (sky) => precipitation(sky, drops([[24, -0.2], [34, -1.0], [44, -0.6]], 3.5)),
		rain: (sky) => precipitation(sky, drops([[22, 0], [30, -0.5], [38, -0.25], [46, -0.75]])),
		storm: (sky) => precipitation(sky, `<path class="f flash" d="${BOLT}"/>${drops([[21, -0.3], [47, -0.8]])}`, stormCloud),
		snow: (sky) => precipitation(sky, flakes([[22, 0], [30, -1.6], [39, -0.8], [47, -2.4]])),
		sleet: (sky) => precipitation(sky, `${drops([[22, 0], [38, -0.5]])}${flakes([[30, -1.2], [46, -2.4]])}`),
		fog: (sky) => `${sky === "day" ? sun(32, 21, 8) : sky === "night" ? moon(4, -12, 0.8) : cloud(4, -9, 0.88)}${FOG}`,
		wind: () => "<g class=\"s\"><path class=\"gust\" d=\"M8 24h28a6 6 0 1 0-6-6\"/><path class=\"gust late\" d=\"M8 34h40a5 5 0 1 1-5 5\"/><path class=\"gust rev\" d=\"M14 44h22\"/></g>"
	};

	/**
	 * The SVG for an icon from iconFor.
	 * @param {{weather: string, sky: (string|null)}} icon what to draw
	 * @returns {string} an <svg> element
	 */
	function svgFor (icon) {
		return `<svg viewBox="0 0 64 64" class="${icon.weather}" aria-hidden="true">${DRAW[icon.weather](icon.sky)}</svg>`;
	}

	/**
	 * Draw animated icons over the weather module's icons under root.
	 *
	 * Each icon's span is left as it is and gets the SVG in a shadow root. MagicMirror only redraws
	 * a module when its HTML changes, and shadow roots aren't part of the HTML: so unchanged weather
	 * isn't redrawn (no fade every 10 minutes) and the motion carries on.
	 * @param {Element} root where to look, like a weather module's content
	 * @param {CSSStyleSheet} sheet icons.css
	 */
	function animateIcons (root, sheet) {
		for (const span of root.querySelectorAll(".weathericon")) {
			if (span.shadowRoot) continue;
			const name = [...span.classList].find((c) => c.startsWith("wi-"));
			const icon = name && iconFor(name.slice(3));
			if (!icon) continue;
			const shadow = span.attachShadow({ mode: "open" });
			shadow.adoptedStyleSheets = [sheet];
			shadow.innerHTML = svgFor(icon);
		}
	}

	const WeatherMotion = { iconFor, svgFor, animateIcons };
	if (typeof module !== "undefined" && module.exports) {
		module.exports = WeatherMotion;
	} else {
		root.WeatherMotion = WeatherMotion;
	}
}(globalThis));
