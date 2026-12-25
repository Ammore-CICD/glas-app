/* Made by cloud/build-previews.js from modules/widgets/dev/sample.js. Change it there, then run that again. */
/*
 * One made-up morning, for looking at the widgets without a cloud, a calendar or the weather.
 * It's always Tuesday, December 22, 2026, 8:12 AM. Used by the sample mirror (widgetssample) and
 * the comparison page (gallery.html).
 */
(function (root) {
	const at = (time, day = 22) => new Date(`2026-12-${day}T${time}:00`);

	const Sample = {
		at,
		now: at("08:12"),
		place: "Philadelphia",

		weather: { type: "day-cloudy", temperature: 43, feelsLike: 38, low: 34, high: 49, rainChance: 20 },
		forecast: [
			{ date: at("00:00", 22), type: "day-cloudy", low: 34, high: 49 },
			{ date: at("00:00", 23), type: "day-showers", low: 39, high: 46 },
			{ date: at("00:00", 24), type: "rain", low: 36, high: 44 },
			{ date: at("00:00", 25), type: "day-snow-wind", low: 25, high: 35 },
			{ date: at("00:00", 26), type: "day-sunny", low: 22, high: 38 }
		],

		events: [
			{ subject: "Quarterly planning", start: at("09:00").toISOString(), end: at("10:00").toISOString(), allDay: false },
			{ subject: "Design review with Priya", start: at("10:30").toISOString(), end: at("11:00").toISOString(), allDay: false },
			{ subject: "Lunch, Marcus", start: at("12:30").toISOString(), end: at("13:30").toISOString(), allDay: false },
			{ subject: "1:1 with Dana", start: at("15:00").toISOString(), end: at("15:30").toISOString(), allDay: false }
		],

		mail: [
			{ from: "Priya Shah", subject: "Slides for this morning's planning", received: at("08:04").toISOString() },
			{ from: "Marcus Webb", subject: "Re: Lunch today, 12:30 still good?", received: at("07:41").toISOString() },
			{ from: "Dana Ortiz", subject: "Budget draft for your comments", received: at("06:55").toISOString() },
			{ from: "Travel Desk", subject: "Your January 6 itinerary", received: at("05:30").toISOString() },
			{ from: "Lena Fischer", subject: "Notes from Monday", received: at("05:02").toISOString() }
		],

		calendarName: "US Holidays",
		calendar: [
			{ title: "Christmas Eve", start: new Date("2026-12-24T00:00:00"), end: new Date("2026-12-25T00:00:00"), allDay: true },
			{ title: "Christmas Day", start: new Date("2026-12-25T00:00:00"), end: new Date("2026-12-26T00:00:00"), allDay: true },
			{ title: "New Year's Eve", start: new Date("2026-12-31T00:00:00"), end: new Date("2027-01-01T00:00:00"), allDay: true },
			{ title: "New Year's Day", start: new Date("2027-01-01T00:00:00"), end: new Date("2027-01-02T00:00:00"), allDay: true },
			{ title: "Martin Luther King Jr. Day", start: new Date("2027-01-18T00:00:00"), end: new Date("2027-01-19T00:00:00"), allDay: true },
			{ title: "Valentine's Day", start: new Date("2027-02-14T00:00:00"), end: new Date("2027-02-15T00:00:00"), allDay: true }
		],

		// As the cloud answers: it knows each commute by its place in the owner's list.
		commute: { index: 0, minutes: 24, typicalMinutes: 23, via: "I-76 E" },

		// What's due at 8:12, and still to come today. dev/config.preview.js has the same as settings.
		medication: {
			due: [{ at: at("08:00"), medications: [{ name: "Lisinopril", dose: "10 mg" }, { name: "Metformin", dose: "500 mg", note: "With food" }] }],
			later: [
				{ at: at("19:00"), medications: [{ name: "Metformin", dose: "500 mg", note: "With food" }] },
				{ at: at("22:00"), medications: [{ name: "Atorvastatin", dose: "20 mg" }] }
			]
		},

		newsSource: "New York Times",
		news: [
			{ title: "City Council Approves Plan to Extend the Riverfront Trail by Four Miles", minutesAgo: 18 },
			{ title: "Researchers Map the Ocean Floor Off Antarctica in the Finest Detail Yet", minutesAgo: 42 },
			{ title: "Why Small Bookstores Are Having Their Best Winter in a Decade", minutesAgo: 65 },
			{ title: "A Quiet Shift in How Offices Are Designed, and Who They're For", minutesAgo: 95 },
			{ title: "The Orchestra's New Season Opens With a Piece Written in 1911", minutesAgo: 130 },
			{ title: "Airlines Expect Lighter Holiday Crowds Than Last Year", minutesAgo: 180 }
		],

		greeting: "Good Morning Emily!",
		pairingCode: "K7M4PX",
		pairingLink: "https://example.com/?pair=K7M4PX",
		alert: { title: "Front door", message: "A package was delivered at 8:10 AM." }
	};

	if (typeof module !== "undefined" && module.exports) module.exports = Sample;
	else root.WidgetSample = Sample;
}(globalThis));
