/* Made by cloud/build-previews.js from modules/widgets/designs.js. Change it there, then run that again. */
/*
 * The widget designs: each one draws a widget from plain data, and knows nothing about the module
 * the data came from (readers.js does that). The mirror and the comparison page share this file.
 *
 * Two families, after the iPhone's:
 * - "lock", like Lock Screen widgets: no background, straight on the glass;
 * - "home", like Home Screen widgets: a rounded card.
 *
 * Everything is white on black. The one color, --widget-attention, is for what can't wait: it's
 * time to leave or to take a medication, or the internet is gone.
 */
(function (root) {
	const MINUTE = 60 * 1000;
	const DAY = 24 * 60 * MINUTE;
	const TRAFFIC_MINUTES = 3; // Less extra time than this counts as light traffic.

	/* Elements */

	/**
	 * @param {string} classes the element's classes
	 * @param {...(Node|string|null)} children what goes in it; empty ones are left out
	 * @returns {HTMLElement} a div
	 */
	function box (classes, ...children) {
		const element = document.createElement("div");
		element.className = classes;
		element.append(...children.filter((child) => child !== null && child !== undefined && child !== ""));
		return element;
	}

	/**
	 * @param {string} classes the element's classes
	 * @param {string} markup the drawing, which never holds anything from outside this file
	 * @param {string} [viewBox] its coordinates
	 * @returns {SVGElement} an svg
	 */
	function drawing (classes, markup, viewBox = "0 0 24 24") {
		const holder = document.createElement("div");
		holder.innerHTML = `<svg class="${classes}" viewBox="${viewBox}" aria-hidden="true">${markup}</svg>`;
		return holder.firstChild;
	}

	// Our own glyphs: Apple's SF Symbols may only be used on Apple's platforms.
	const GLYPHS = {
		sun: "<circle cx=\"12\" cy=\"12\" r=\"4.6\"/><g class=\"line\"><path d=\"M12 2.2v2.2M12 19.6v2.2M2.2 12h2.2M19.6 12h2.2M5.1 5.1l1.5 1.5M17.4 17.4l1.5 1.5M5.1 18.9l1.5-1.5M17.4 6.6l1.5-1.5\"/></g>",
		sunrise: "<path d=\"M6.8 16.5a5.2 5.2 0 0 1 10.4 0z\"/><g class=\"line\"><path d=\"M2 20.4h20M12 4.6v3M3.6 11.2l2 1.2M20.4 11.2l-2 1.2\"/></g>",
		moon: "<path d=\"M20.3 14.7A8.9 8.9 0 0 1 9.3 3.7a.6.6 0 0 0-.8-.7A9.6 9.6 0 1 0 21 15.5a.6.6 0 0 0-.7-.8z\"/>",
		mail: "<path d=\"M2.6 6.3 11 13.1a1.6 1.6 0 0 0 2 0l8.4-6.8A2.6 2.6 0 0 0 19 4.7H5a2.6 2.6 0 0 0-2.4 1.6z\"/><path d=\"M2.3 8.4v8.3A2.6 2.6 0 0 0 5 19.3h14a2.6 2.6 0 0 0 2.7-2.6V8.4l-7.6 6.2a3.4 3.4 0 0 1-4.2 0z\"/>",
		car: "<path d=\"M5.4 5.9 3.9 10A2.8 2.8 0 0 0 2 12.6v5.2c0 .7.5 1.2 1.2 1.2h1.3c.7 0 1.2-.5 1.2-1.2v-1h12.6v1c0 .7.5 1.2 1.2 1.2h1.3c.7 0 1.2-.5 1.2-1.2v-5.2A2.8 2.8 0 0 0 20.1 10l-1.5-4.1A2.4 2.4 0 0 0 16.4 4.300H7.600a2.400 2.400 0 0 0-2.200 1.600zM6 9.800l1.200-3.300a.7.7 0 0 1 .6-.4h8.400c.3 0 .5.1.6.4L18 9.800zM6 14.700a1.300 1.300 0 1 1 0-2.600 1.300 1.300 0 0 1 0 2.600zm12 0a1.300 1.300 0 1 1 0-2.600 1.300 1.300 0 0 1 0 2.600z\" fill-rule=\"evenodd\"/>",
		noWifi: "<g class=\"line\"><path d=\"M4.600 11.600a10.600 10.600 0 0 1 3.300-2.200M12.300 8.500a10.600 10.600 0 0 1 7.100 3.100M7.800 14.900a6 6 0 0 1 3.200-1.700M1.500 8.200A15 15 0 0 1 5 5.800M9.600 4.400a15 15 0 0 1 12.900 3.800M4 3l16 18\"/></g><circle cx=\"12\" cy=\"18.600\" r=\"1.700\"/>",
		pill: "<g transform=\"rotate(45 12 12)\"><path d=\"M7 12V7a5 5 0 0 1 10 0v5z\"/><path class=\"line\" d=\"M8 12v5a4 4 0 0 0 8 0v-5\"/></g>",
		bell: "<path d=\"M12 2.500a6.300 6.300 0 0 0-6.300 6.300c0 4.700-1.600 6.200-2.500 7.200-.7.800-.2 2 .9 2h15.800c1.100 0 1.600-1.200.9-2-.9-1-2.500-2.500-2.500-7.200A6.300 6.300 0 0 0 12 2.500zM9.400 19.300a2.700 2.700 0 0 0 5.200 0z\"/>"
	};
	const glyph = (name) => drawing("w-glyph", GLYPHS[name]);
	const tile = (name) => box("w-tile", glyph(name));

	// The weather module's icon names; weathermotion draws over these with its moving icons.
	function weatherIcon (type) {
		const icon = document.createElement("span");
		if ((/^[\w-]+$/).test(type || "")) icon.className = `wi weathericon wi-${type}`;
		return icon;
	}

	const point = (radius, degrees) => {
		const angle = (degrees * Math.PI) / 180;
		return [50 + radius * Math.sin(angle), 50 - radius * Math.cos(angle)].map((value) => value.toFixed(2)).join(" ");
	};

	/* Words */

	const inLocale = (options) => {
		const formats = {};
		return (date, locale = "en-US") => (formats[locale] ??= new Intl.DateTimeFormat(locale, options)).format(date);
	};
	const weekday = inLocale({ weekday: "long" });
	const shortWeekday = inLocale({ weekday: "short" });
	const narrowWeekday = inLocale({ weekday: "narrow" });
	const month = inLocale({ month: "long" });
	const shortMonth = inLocale({ month: "short" });
	const longDate = inLocale({ weekday: "long", month: "long", day: "numeric" });
	const shortDate = inLocale({ month: "short", day: "numeric" });

	/**
	 * @param {Date} date a time
	 * @param {boolean} hour24 whether the owner uses a 24-hour clock
	 * @param {boolean} [period] whether to say AM or PM
	 * @returns {string} "8:12 AM", "8:12" or "08:12"
	 */
	function clock (date, hour24, period = true) {
		const minutes = String(date.getMinutes()).padStart(2, "0");
		if (hour24) return `${String(date.getHours()).padStart(2, "0")}:${minutes}`;
		return `${date.getHours() % 12 || 12}:${minutes}${period ? date.getHours() < 12 ? " AM" : " PM" : ""}`;
	}

	/**
	 * @param {Date} start when it starts
	 * @param {Date} end when it ends
	 * @param {boolean} hour24 whether the owner uses a 24-hour clock
	 * @returns {string} "10:30 – 11:00 AM": AM or PM once if it's the same for both
	 */
	function clockRange (start, end, hour24) {
		const sameHalf = (start.getHours() < 12) === (end.getHours() < 12);
		return `${clock(start, hour24, !sameHalf)} – ${clock(end, hour24)}`;
	}

	const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
	// Rounded, because a day is 23 or 25 hours long when the clocks change.
	const daysUntil = (date, now) => Math.round((startOfDay(date) - startOfDay(now)) / DAY);

	/**
	 * @param {Date} date a day
	 * @param {Date} now the time now
	 * @returns {string} "Today", "Tomorrow", "In 3 days", then "In 2 weeks"
	 */
	function dayAway (date, now) {
		const days = daysUntil(date, now);
		if (days <= 0) return "Today";
		if (days === 1) return "Tomorrow";
		if (days < 14) return `In ${days} days`;
		if (days < 60) return `In ${Math.round(days / 7)} weeks`;
		return `In ${Math.round(days / 30)} months`;
	}

	/**
	 * @param {number} minutes how long until something
	 * @returns {string} "in 5 min", "in 2 hr" or "in 1 hr 20 min"
	 */
	function timeAway (minutes) {
		if (minutes < 1) return "now";
		if (minutes < 60) return `in ${minutes} min`;
		const rest = minutes % 60;
		return `in ${Math.floor(minutes / 60)} hr${rest > 0 ? ` ${rest} min` : ""}`;
	}

	/**
	 * @param {Date} date when something arrived or was published
	 * @param {Date} now the time now
	 * @returns {string} "now", "8m", "3h" or "2d"
	 */
	function age (date, now) {
		const minutes = Math.max(0, Math.round((now - date) / MINUTE));
		if (minutes < 1) return "now";
		if (minutes < 60) return `${minutes}m`;
		if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h`;
		return `${Math.round(minutes / (24 * 60))}d`;
	}

	/**
	 * What the weather is like, in a word or two, from the name of its icon.
	 * @param {string} type a Weather Icons name, like "day-showers"
	 * @returns {string} the words, or "" for a name it doesn't know
	 */
	function conditions (type) {
		const name = type || "";
		if (name === "snowflake-cold") return "Freezing drizzle";
		if (name === "night-alt-partly-cloudy" || (/overcast/).test(name)) return "Cloudy";
		if ((/sleet|rain-mix|hail/).test(name)) return "Wintry mix";
		if ((/snow/).test(name)) return "Snow";
		// Open-Meteo's heavy rain and its thunderstorms share this icon.
		if ((/thunderstorm|lightning|storm/).test(name)) return "Heavy rain";
		if ((/sprinkle|drizzle/).test(name)) return "Light rain";
		if ((/rain|showers/).test(name)) return "Rain";
		if ((/fog|haze|smoke|smog|dust/).test(name)) return "Fog";
		if ((/wind|gust/).test(name)) return "Windy";
		if ((/cloud/).test(name)) return (/^(day|night)/).test(name) ? "Partly cloudy" : "Cloudy";
		if ((/night|moon/).test(name) || name === "clear") return "Clear";
		if ((/sun|clear/).test(name)) return "Sunny";
		return "";
	}

	const degrees = (value) => (Number.isFinite(value) ? `${Math.round(value) || 0}°` : "–"); // `|| 0`: never "-0°"

	/**
	 * Tells the hello from the name in a greeting, so they can be drawn differently.
	 * @param {string} text what the compliments module wants to say
	 * @returns {{hello: string, name: string}|null} null when it isn't "Good Morning Emily!"
	 */
	function greetingParts (text) {
		const match = (/^good (morning|afternoon|evening),? (.+?)[!.]?$/i).exec(text);
		return match && { hello: `Good ${match[1].toLowerCase()}`, name: match[2] };
	}

	/**
	 * When to leave, and what to say about it.
	 * @param {object} trip minutes, typicalMinutes, via and arriveBy (a Date, or null)
	 * @param {Date} now the time now
	 * @returns {object} leaveAt and arriveAt (Dates, or null), late, and the traffic in words
	 */
	function tripTimes (trip, now) {
		const extra = trip.minutes - (trip.typicalMinutes ?? trip.minutes);
		const traffic = extra >= TRAFFIC_MINUTES ? `${extra} min of traffic` : "Light traffic";
		if (!trip.arriveBy || trip.arriveBy <= now) return { leaveAt: null, arriveAt: null, late: false, traffic };
		const leaveAt = new Date(trip.arriveBy - trip.minutes * MINUTE);
		const late = leaveAt <= now;
		return { leaveAt, late, arriveAt: late ? new Date(now.getTime() + trip.minutes * MINUTE) : trip.arriveBy, traffic };
	}

	/* Clock: { now, hour24 } */

	function clockLock ({ now, hour24 }) {
		return box("",
			box("w-heading", longDate(now)),
			box("w-clock-time", clock(now, hour24, false)));
	}

	function clockStandby ({ now, hour24 }) {
		const [hours, minutes] = clock(now, hour24, false).split(":");
		return box("",
			box("w-standby-digits", box("", hours.padStart(2, "0")), box("w-soft", minutes)),
			box("w-standby-date", box("w-soft", shortWeekday(now)), box("w-standby-day", String(now.getDate())), box("w-soft", shortMonth(now))));
	}

	function clockAnalog ({ now, hour24 }) {
		let face = "";
		for (let minute = 0; minute < 60; minute++) {
			face += `<path class="${minute % 5 === 0 ? "major" : "minor"}" d="M${point(47.5, minute * 6)}L${point(minute % 5 === 0 ? 43 : 45, minute * 6)}"/>`;
		}
		for (let hour = 1; hour <= 12; hour++) {
			const [x, y] = point(35.5, hour * 30).split(" ");
			face += `<text x="${x}" y="${y}">${hour}</text>`;
		}
		// Thin at the centre and thick along most of its length, like the hands in Apple's clock.
		const hand = (length, angle) => `<path class="stem" d="M50 50L${point(9, angle)}"/><path class="hand" d="M${point(10, angle)}L${point(length, angle)}"/>`;
		const minutes = now.getMinutes();
		face += hand(26, (now.getHours() % 12) * 30 + minutes / 2) + hand(41, minutes * 6);
		return box("w-card w-analog",
			drawing("w-analog-face", `${face}<circle class="pin" cx="50" cy="50" r="2.4"/>`, "0 0 100 100"),
			box("w-analog-side",
				box("w-label", weekday(now)),
				box("w-analog-day", String(now.getDate())),
				box("w-label", month(now)),
				box("w-title", clock(now, hour24))));
	}

	/* Greeting: { text, now } */

	function greetingGlyph (now) {
		const hour = now.getHours();
		return glyph(hour < 5 || hour >= 18 ? "moon" : hour < 9 ? "sunrise" : "sun");
	}

	function greetingLine ({ text, now }) {
		const parts = greetingParts(text);
		return box("w-row", greetingGlyph(now), box("w-title", parts ? `${parts.hello}, ${parts.name}` : text));
	}

	function greetingLarge ({ text }) {
		const parts = greetingParts(text);
		if (!parts) return box("", box("w-large", text));
		return box("", box("w-greeting-hello", `${parts.hello},`), box("w-large", parts.name));
	}

	/* Agenda: { events: [{ subject, start, end, allDay }], now, hour24 } */

	const eventRow = (title, detail, strong) => box(`w-event${strong ? " w-strong" : ""}`, box("w-event-text", box("w-event-title", title), box("w-detail", detail)));

	function agendaUpNext ({ events, now, hour24 }) {
		// An all-day event is never what's next while there's a meeting to get to.
		const next = events.find((event) => !event.allDay) ?? events[0];
		if (!next) return box("", box("w-label", "Today"), box("w-title w-soft", "No more events"));
		const started = next.start <= now;
		const minutes = Math.ceil((next.start - now) / MINUTE);
		const when = next.allDay ? "All day" : clockRange(next.start, next.end, hour24);
		const rest = events.filter((event) => event !== next).slice(0, 4);
		return box("",
			box("w-label", next.allDay ? "Today" : started ? "Now" : `Up next, ${timeAway(minutes)}`),
			box("w-upnext-title", next.subject),
			box("w-heading w-soft", when),
			rest.length > 0 ? box("w-lines", ...rest.map((event) => box("w-line", box("w-line-time", event.allDay ? "All day" : clock(event.start, hour24)), box("w-line-text", event.subject)))) : null);
	}

	function agendaDay ({ events, now, hour24 }) {
		const rows = events.slice(0, 4).map((event) => eventRow(
			event.subject,
			event.allDay ? "All day" : event.start <= now ? `Now, until ${clock(event.end, hour24)}` : clockRange(event.start, event.end, hour24),
			event.start <= now
		));
		return box("w-card w-day",
			box("w-day-date", box("w-label", shortWeekday(now)), box("w-day-number", String(now.getDate()))),
			box("w-day-events", ...(rows.length > 0 ? rows : [box("w-title w-soft", "No more events")]), events.length > 4 ? box("w-detail", `${events.length - 4} more`) : null));
	}

	/* Calendar: { name, events: [{ title, start, end, allDay }], now, hour24 } */

	function calendarUpcoming ({ name, events, now, hour24 }) {
		if (events.length === 0) return box("", box("w-label", name), box("w-title w-soft", "Nothing coming up"));
		return box("",
			box("w-label", name),
			...events.slice(0, 4).map((event) => {
				// A trip that's already under way is about today, not the day it began.
				const day = event.start < now ? now : event.start;
				return box("w-upcoming",
					box("w-upcoming-date", box("w-upcoming-day", String(day.getDate())), box("w-detail", shortMonth(day))),
					box("w-event-text", box("w-event-title", event.title), box("w-detail", event.allDay ? dayAway(day, now) : `${dayAway(day, now)}, ${clock(event.start, hour24)}`)));
			}));
	}

	function calendarMonth ({ events, now, hour24 }) {
		const first = new Date(now.getFullYear(), now.getMonth(), 1);
		const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
		const busy = new Set();
		for (const event of events) {
			// An event that ends at midnight isn't on that next day.
			for (let day = startOfDay(event.start); day < event.end || +day === +startOfDay(event.start); day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
				if (day.getMonth() === now.getMonth() && day.getFullYear() === now.getFullYear()) busy.add(day.getDate());
				if (day - event.start > 62 * DAY) break;
			}
		}
		const cells = [];
		for (let i = 0; i < 7; i++) cells.push(box("w-month-head", narrowWeekday(new Date(2026, 1, 1 + i)))); // February 1, 2026 is a Sunday.
		for (let i = 0; i < first.getDay(); i++) cells.push(box(""));
		for (let day = 1; day <= days; day++) {
			const state = day === now.getDate() ? " w-today" : day < now.getDate() ? " w-past" : "";
			cells.push(box(`w-month-day${state}${busy.has(day) ? " w-busy" : ""}`, String(day)));
		}
		const next = events.find((event) => event.end > now);
		return box("w-card",
			box("w-title", month(now)),
			box("w-month", ...cells),
			next ? box("w-month-next", eventRow(next.title, next.start <= now ? "Today" : `${weekday(next.start)}, ${shortDate(next.start)}${next.allDay ? "" : `, ${clock(next.start, hour24)}`}`, true)) : null);
	}

	/* Weather: { place, type, temperature, feelsLike, low, high, rainChance } */

	const highLow = ({ low, high }) => (Number.isFinite(low) && Number.isFinite(high) ? `High ${degrees(high)}, low ${degrees(low)}` : "");

	function weatherLarge (weather) {
		return box("w-right",
			box("w-heading", conditions(weather.type)),
			box("w-weather-now", weatherIcon(weather.type), box("w-clock-time", degrees(weather.temperature))),
			box("w-heading w-soft", highLow(weather)));
	}

	function weatherGauge (weather) {
		const { temperature, low, high } = weather;
		const span = Math.max(high, temperature) - Math.min(low, temperature);
		const at = span > 0 ? (temperature - Math.min(low, temperature)) / span : 0.5;
		const angle = -135 + 270 * at;
		const [x, y] = point(43, angle).split(" ");
		const arc = `<path class="track" d="M${point(43, -135)}A43 43 0 1 1 ${point(43, 135)}"/><circle class="gap" cx="${x}" cy="${y}" r="9.5"/><circle class="dot" cx="${x}" cy="${y}" r="6"/>`;
		return box("w-row w-gauge-row",
			box("w-gauge", drawing("w-dial", arc, "0 0 100 100"), box("w-gauge-value", degrees(temperature)), box("w-gauge-ends", box("", degrees(low)), box("", degrees(high)))),
			box("", box("w-row w-tight", weatherIcon(weather.type), box("w-title", conditions(weather.type))), box("w-heading w-soft", `Feels like ${degrees(weather.feelsLike)}`),
				Number.isFinite(weather.rainChance) ? box("w-heading w-soft", `${Math.round(weather.rainChance)}% chance of rain`) : null));
	}

	function weatherCard (weather) {
		return box("w-card w-weather-card",
			box("", box("w-title", weather.place || "Now"), box("w-weather-card-temp", degrees(weather.temperature))),
			box("w-weather-card-side", weatherIcon(weather.type), box("w-strong-text", conditions(weather.type)), box("w-detail", highLow(weather))));
	}

	/* Forecast: { days: [{ date, type, low, high }], now } */

	const dayName = (date, now) => (daysUntil(date, now) <= 0 ? "Today" : shortWeekday(date));

	function forecastColumns ({ days, now }) {
		return box("w-columns", ...days.map((day) => box("w-column",
			box("w-detail", dayName(day.date, now)), weatherIcon(day.type), box("w-column-high", degrees(day.high)), box("w-soft", degrees(day.low)))));
	}

	function forecastRange ({ days, now }) {
		const lowest = Math.min(...days.map((day) => day.low));
		const span = Math.max(...days.map((day) => day.high)) - lowest || 1;
		const percent = (value) => `${(((value - lowest) / span) * 100).toFixed(1)}%`;
		return box("w-card", ...days.map((day) => {
			const bar = box("w-range-bar");
			bar.style.left = percent(day.low);
			bar.style.right = `${(100 - parseFloat(percent(day.high))).toFixed(1)}%`;
			return box("w-range", box("w-strong-text", dayName(day.date, now)), weatherIcon(day.type), box("w-soft w-end", degrees(day.low)), box("w-range-track", bar), box("w-strong-text w-end", degrees(day.high)));
		}));
	}

	/* Commute: { trips: [{ name, minutes, typicalMinutes, via, arriveBy, meeting }], now, hour24 }. `meeting` is whether arriveBy is when a meeting starts. */

	function commuteRing ({ trips, now, hour24 }) {
		return box("", ...trips.map((trip) => {
			const { leaveAt, late, traffic } = tripTimes(trip, now);
			// The ring is the last hour before it's time to go, running out.
			const left = late ? 1 : leaveAt ? Math.min(1, (leaveAt - now) / (60 * MINUTE)) : 0;
			const ring = `<circle class="track" cx="50" cy="50" r="43"/><circle class="fill" cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${(left * 100).toFixed(1)} 100" transform="rotate(-90 50 50)"/>`;
			return box(`w-row w-gauge-row${late ? " w-attention" : ""}`,
				box("w-gauge", drawing("w-dial", ring, "0 0 100 100"), box("w-gauge-value", String(trip.minutes)), box("w-gauge-unit", "min")),
				box("", box("w-title w-call", late ? "Leave now" : leaveAt ? `Leave by ${clock(leaveAt, hour24)}` : trip.name), box("w-heading w-soft", leaveAt ? `${trip.name}, ${trip.meeting ? `for your ${clock(trip.arriveBy, hour24, false)}` : traffic.toLowerCase()}` : traffic)));
		}));
	}

	function commuteTrip ({ trips, now, hour24 }) {
		return box("w-stack", ...trips.map((trip) => {
			const { leaveAt, late, arriveAt, traffic } = tripTimes(trip, now);
			const wait = box("w-trip-wait");
			const drive = box("w-trip-drive");
			if (leaveAt) {
				wait.style.flexGrow = late ? 0 : Math.round((leaveAt - now) / MINUTE);
				drive.style.flexGrow = trip.minutes;
			}
			return box(`w-card${late ? " w-attention" : ""}`,
				box("w-between", box("", box("w-title", trip.name), box("w-detail", trip.via ? `${traffic} on ${trip.via}` : traffic)), box("w-trip-minutes", String(trip.minutes), box("w-detail", "min"))),
				leaveAt ? box("w-trip-bar", ...(late ? [drive] : [wait, drive])) : null,
				leaveAt ? box("w-between", box("w-strong-text w-call", late ? "Leave now" : `Leave by ${clock(leaveAt, hour24, false)}`), box("w-soft", trip.meeting && !late ? `For your ${clock(arriveAt, hour24, false)}` : `Arrive ${clock(arriveAt, hour24, false)}`)) : null);
		}));
	}

	/*
	 * Medication: { due, later, now, hour24 }. Both lists are [{ at, medications: [{ name, dose, note }] }],
	 * by time. Everything that's due is there in full, however much it is: a dose cut short, or left out,
	 * is a mistake waiting to happen. What's later is a summary.
	 */

	const DUE_ROWS = 6; // More than this at once close up: a line each, under their time.
	const named = ({ name, dose }) => [name, dose].filter(Boolean).join(" ");

	function some (medications, most) {
		const more = medications.length - most;
		return medications.slice(0, most).map(named).join(", ") + (more > 0 ? ` and ${more} more` : "");
	}

	function dueDoses ({ due, hour24 }) {
		const crowded = due.reduce((count, { medications }) => count + medications.length, 0) > DUE_ROWS;
		return box("w-doses", ...due.flatMap(({ at, medications }) => {
			const time = () => box("w-detail", clock(at, hour24));
			if (crowded) return [box("w-dose", time(), ...medications.map((medication) => box("w-dose-name w-dose-line", named(medication) + (medication.note ? ` (${medication.note})` : ""))))];
			return medications.map((medication) => box("w-dose", box("w-between", box("w-dose-name", named(medication)), time()), medication.note ? box("w-soft", medication.note) : null));
		}));
	}

	const laterDoses = (later, hour24) => (later.length > 0
		? box("w-lines", ...later.slice(0, 3).map(({ at, medications }) => box("w-line", box("w-line-time", clock(at, hour24)), box("w-line-text", some(medications, 1)))))
		: null);

	function medicationNext ({ due, later, now, hour24 }) {
		if (due.length > 0) return box("", box("w-row w-tight w-attention", glyph("pill"), box("w-title w-call", "Take now")), dueDoses({ due, hour24 }), laterDoses(later, hour24));
		const [next, ...rest] = later;
		return box("",
			box("w-label", `Medication ${timeAway(Math.ceil((next.at - now) / MINUTE))}`),
			box("w-upnext-title", some(next.medications, 2)),
			box("w-heading w-soft", clock(next.at, hour24)),
			laterDoses(rest, hour24));
	}

	function medicationCard ({ due, later, now, hour24 }) {
		const [next] = later;
		if (due.length === 0) {
			return box("w-card w-notice", tile("pill"),
				box("w-event-text", box("w-between", box("w-event-title", "Next dose"), box("w-detail", clock(next.at, hour24))), box("w-soft", some(next.medications, 2))));
		}
		return box("w-card",
			box("w-row w-attention", tile("pill"), box("w-title w-call", "Take now")),
			dueDoses({ due, hour24 }),
			next ? box("w-detail w-dose-next", `Next at ${clock(next.at, hour24)}: ${some(next.medications, 1)}`) : null);
	}

	/* Mail: { messages: [{ from, subject, received }], more, now } */

	function mailInbox ({ messages, more, now }) {
		return box("",
			box("w-label", `${messages.length}${more ? "+" : ""} unread`),
			...messages.slice(0, 3).map((message) => box("w-message",
				box("w-between", box("w-event-title", message.from), box("w-detail", age(message.received, now))),
				box("w-message-subject", message.subject))));
	}

	function mailStack ({ messages, more, now }) {
		const [latest, ...others] = messages;
		const names = [...new Set(others.map((message) => message.from))];
		const front = box("w-card w-notice", tile("mail"),
			box("w-event-text", box("w-between", box("w-event-title", latest.from), box("w-detail", age(latest.received, now))), box("w-message-subject", latest.subject)));
		return box("w-pile",
			front,
			others.length > 0 ? box("w-pile-edge") : null,
			others.length > 1 ? box("w-pile-edge w-far") : null,
			others.length > 0 ? box("w-detail w-pile-more", `${others.length}${more ? "+" : ""} more from ${names[0]}${names.length > 1 || more ? " and others" : ""}`) : null);
	}

	/* News: { items: [{ title, source, published }], index, now } */

	function newsHeadline ({ items, index, now }) {
		const item = items[index % items.length];
		return box("", box("w-news-title", item.title), box("w-detail", [item.source, age(item.published, now)].filter(Boolean).join(" · ")));
	}

	function newsStories ({ items, index, now }) {
		const shown = Math.min(3, items.length);
		// The module moves on every ten seconds: too soon for three headlines, so wait for three.
		const start = Math.floor(index / shown) * shown;
		const stories = Array.from({ length: shown }, (_, i) => items[(start + i) % items.length]);
		return box("w-card w-stories", ...stories.map((item) => box("w-story", box("w-story-title", item.title), box("w-detail", [item.source, age(item.published, now)].filter(Boolean).join(" · ")))));
	}

	/* Network: no data. It's only drawn while the internet is gone. */

	const networkIsland = () => box("w-island w-attention", glyph("noWifi"), box("w-strong-text", "No internet"), box("w-soft", "Reconnecting…"));

	const networkBanner = () => box("w-card w-notice w-attention", tile("noWifi"), box("w-event-text", box("w-event-title", "No internet connection"), box("w-message-subject", "Reconnecting…")));

	/* Setup: { code, qr (rows of "1" and "0"), offline } */

	function qrCode (rows) {
		const quiet = 4; // Scanners need this much white around the code.
		const size = rows.length + quiet * 2;
		let shape = "";
		rows.forEach((row, y) => {
			for (const run of row.matchAll(/1+/g)) shape += `M${run.index + quiet} ${y + quiet}h${run[0].length}v1h-${run[0].length}z`;
		});
		const code = drawing("w-qr", `<path d="${shape}"/>`, `0 0 ${size} ${size}`);
		code.setAttribute("shape-rendering", "crispEdges");
		return code;
	}

	const setupWaiting = (offline) => box("w-heading w-soft", offline ? "Waiting for an internet connection…" : "Connecting…");

	function setupCode ({ code, qr, offline }) {
		return box("",
			box("w-large", "Set up your mirror"),
			code
				? box("",
					box("w-heading w-soft", qr ? "Scan this with your phone's camera." : "Open the Lumina app on your phone, sign in, and enter this code."),
					qr ? qrCode(qr) : null,
					qr ? box("w-heading w-soft", "Or open the Lumina app and enter this code.") : null,
					box("w-digits", ...[...code].map((character) => box("w-digit", character))))
				: setupWaiting(offline));
	}

	function setupSheet ({ code, qr, offline }) {
		return box("w-card w-sheet",
			box("w-large", "Set up your mirror"),
			code
				? box("",
					box("w-heading w-soft", qr ? "Point your phone's camera at the code." : "Enter this code in the Lumina app."),
					qr ? qrCode(qr) : null,
					qr ? box("w-detail", "No camera? Enter this in the Lumina app") : null,
					box("w-sheet-code", `${code.slice(0, 3)} ${code.slice(3)}`))
				: setupWaiting(offline));
	}

	/* Alert: { title, message, kind ("notification" or "alert") }, both already safe elements or text */

	const alertBanner = ({ title, message, kind }) => (kind === "alert"
		? box("w-card w-dialog", title ? box("w-title", title) : null, message ? box("w-message-subject", message) : null)
		: box("w-card w-notice", tile("bell"), box("w-event-text", title ? box("w-event-title", title) : null, message ? box("w-message-subject", message) : null)));

	const alertIsland = ({ title, message, kind }) => (kind === "alert"
		? box("w-island w-island-open", glyph("bell"), title ? box("w-title", title) : null, message ? box("w-message-subject", message) : null)
		: box("w-island w-island-tall", glyph("bell"), box("", title ? box("w-strong-text", title) : null, message ? box("w-message-subject", message) : null)));

	/*
	 * Every design. The first of a widget's is in the lock family. `name` and `about` are for
	 * people choosing between them.
	 */
	const CATALOG = {
		clock: {
			name: "Clock",
			designs: {
				lockscreen: { family: "lock", name: "Lock Screen", about: "The date over a big, plain time.", draw: clockLock },
				standby: { family: "lock", name: "StandBy", about: "Hours over minutes, readable from across the room.", draw: clockStandby },
				analog: { family: "home", name: "Analog", about: "A round face with the date beside it.", draw: clockAnalog }
			}
		},
		greeting: {
			name: "Greeting",
			designs: {
				line: { family: "lock", name: "One line", about: "A small sun or moon and the greeting.", draw: greetingLine },
				large: { family: "home", name: "Large title", about: "The name gets the size.", draw: greetingLarge }
			}
		},
		agenda: {
			name: "Today",
			designs: {
				upnext: { family: "lock", name: "Up next", about: "The next meeting large, the rest in short lines.", draw: agendaUpNext },
				day: { family: "home", name: "Day", about: "The date beside today's meetings.", draw: agendaDay }
			}
		},
		calendar: {
			name: "Calendar",
			designs: {
				upcoming: { family: "lock", name: "Upcoming", about: "The next four days that matter.", draw: calendarUpcoming },
				month: { family: "home", name: "Month", about: "The whole month, with a dot on busy days.", draw: calendarMonth }
			}
		},
		weather: {
			name: "Weather",
			designs: {
				large: { family: "lock", name: "Large", about: "Pairs with the Lock Screen clock.", draw: weatherLarge },
				gauge: { family: "lock", name: "Gauge", about: "Where the temperature is between today's low and high.", draw: weatherGauge },
				card: { family: "home", name: "Card", about: "City, temperature and conditions.", draw: weatherCard }
			}
		},
		forecast: {
			name: "Forecast",
			designs: {
				columns: { family: "lock", name: "Columns", about: "Five days side by side.", draw: forecastColumns },
				range: { family: "home", name: "Range", about: "A bar from each day's low to its high.", draw: forecastRange }
			}
		},
		commute: {
			name: "Commute",
			designs: {
				ring: { family: "lock", name: "Ring", about: "The ring runs out as it gets close to leaving.", draw: commuteRing },
				trip: { family: "home", name: "Trip", about: "The wait, then the drive, up to when you arrive.", draw: commuteTrip }
			}
		},
		medication: {
			name: "Medications",
			designs: {
				next: { family: "lock", name: "Next dose", about: "What to take now, then the rest of the day.", draw: medicationNext },
				card: { family: "home", name: "Reminder", about: "A card with what to take now, or next.", draw: medicationCard }
			}
		},
		mail: {
			name: "Mail",
			designs: {
				inbox: { family: "lock", name: "Inbox", about: "The latest three, with who and what.", draw: mailInbox },
				stack: { family: "home", name: "Stack", about: "The latest, with the others piled behind it.", draw: mailStack }
			}
		},
		news: {
			name: "News",
			designs: {
				headline: { family: "lock", name: "Headline", about: "One headline at a time.", draw: newsHeadline },
				stories: { family: "home", name: "Top stories", about: "Three headlines across the bottom.", draw: newsStories }
			}
		},
		network: {
			name: "No internet",
			designs: {
				island: { family: "lock", name: "Island", about: "A small capsule at the top.", draw: networkIsland },
				banner: { family: "home", name: "Banner", about: "A notification that says what it means.", draw: networkBanner }
			}
		},
		alert: {
			name: "Alerts",
			designs: {
				island: { family: "lock", name: "Island", about: "A capsule that opens for longer messages.", draw: alertIsland },
				banner: { family: "home", name: "Banner", about: "A notification card.", draw: alertBanner }
			}
		},
		setup: {
			name: "Set up your mirror",
			designs: {
				code: { family: "lock", name: "Code", about: "The code in separate boxes, like a passcode.", draw: setupCode },
				sheet: { family: "home", name: "Sheet", about: "One centered card, like pairing AirPods.", draw: setupSheet }
			}
		}
	};

	/*
	 * The sets the owner chooses from in the phone app, in the order it shows them. The setup screen
	 * isn't in any: a mirror showing it has no owner yet to have chosen one.
	 */
	const setOf = (family) => Object.fromEntries(Object.entries(CATALOG)
		.filter(([widget]) => widget !== "setup")
		.map(([widget, { designs }]) => [widget, Object.keys(designs).find((design) => designs[design].family === family)]));
	const SETS = {
		original: { name: "Original", about: "Thin, quiet type.", designs: {} },
		lock: { name: "Lock Screen", about: "Bright type on the glass.", designs: setOf("lock") },
		home: { name: "Home Screen", about: "Everything on rounded cards.", designs: setOf("home") }
	};

	/**
	 * @param {string} set a key of SETS; anything else counts as the original
	 * @param {object} [changes] the widgets the owner changed in that set, and the design each has instead
	 * @returns {object} the design each widget has. One that isn't there has its original design.
	 */
	function designsOf (set, changes) {
		return { ...(Object.hasOwn(SETS, set) ? SETS[set].designs : {}), ...changes };
	}

	/**
	 * Draws a widget.
	 * @param {string} widget which widget, a key of CATALOG
	 * @param {string} design which of its designs
	 * @param {object|null} data what to show, or null when there's nothing to
	 * @returns {HTMLElement} the widget, or an empty element
	 */
	function draw (widget, design, data) {
		if (data === null) return box("widget-empty");
		const { family, draw: drawDesign } = CATALOG[widget].designs[design];
		return box(`widget w-family-${family} w-${widget} w-${widget}-${design}`, drawDesign(data));
	}

	const WidgetDesigns = {
		CATALOG,
		SETS,
		designsOf,
		draw,
		has: (widget, design) => Boolean(CATALOG[widget] && Object.hasOwn(CATALOG[widget].designs, design)),
		words: { age, clock, clockRange, conditions, dayAway, degrees, greetingParts, timeAway, tripTimes }
	};
	if (typeof module !== "undefined" && module.exports) module.exports = WidgetDesigns;
	else root.WidgetDesigns = WidgetDesigns;
}(globalThis));
