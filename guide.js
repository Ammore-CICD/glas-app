/*
 * Setting up a mirror for the first time, one question to a screen. It opens once a mirror is
 * paired. Each answer is saved as it's given, so it appears on the mirror while they're standing
 * at it. Every question can be skipped, and all of it is in the mirror's settings afterwards.
 */
const GUIDE_KEY = "lumina.guide";
const GUIDE_MS = 60 * 60000; // Left for longer than this, the app opens the settings instead.
const SAVE_MS = 600; // how long after the last key an answer is saved
const STEPS = ["connected", "name", "city", "calendar", "commute", "keep", "away", "welcome"];
const NO_BACK = ["connected", "name", "away", "welcome"];

const onAndroid = (/Android/i).test(navigator.userAgent);
// An iPad says it's a Mac, but only an iPad has a touchscreen.
const onIos = !onAndroid && ((/iPhone|iPad|iPod/).test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const onHomeScreen = () => navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;

// The Lumina logo: two frames, one inside the other. While pairing, the mirror is the outer one
// and the phone the inner one.
const mark = (label = "") => `
	<svg class="mark" ${label ? `role="img" aria-label="${label}"` : "aria-hidden=\"true\""} viewBox="91 32 330 448">
		<rect x="99" y="40" width="314" height="432" rx="24"/>
		<rect class="inner" x="137" y="78" width="238" height="356" rx="16"/>
	</svg>`;

// A room from above: the mirror on its wall, how far it senses, and someone walking away.
const ROOM = `
	<svg class="room" viewBox="0 0 294 200" role="img" aria-label="Seen from above: the mirror on the wall wakes when someone comes within about four feet">
		<path class="near" d="M61 18a86 86 0 0 0 172 0z"/>
		<path class="wall" d="M97 8h100"/>
		<path class="path" d="M147 160V98"/>
		<circle class="person" cx="147" cy="70" r="15"/>
		<circle class="gone" cx="147" cy="182" r="13"/>
	</svg>`;

/**
 * @param {object} app the parts of app.js the guide uses
 * @returns {object} the guide: its screen, its actions, and what app.js tells it
 */
export function createGuide (app) {
	const { state, actions, escapeHtml } = app;
	let step = null;
	let entering = false; // whether the step has just come up, and should slide in
	let linkOpen = false; // whether the box for a calendar link is showing
	let timer = null;
	let saving = Promise.resolve();

	// ---------- where they are, kept on the phone: connecting Outlook leaves the app and comes back ----------

	function remembered () {
		try {
			const saved = JSON.parse(localStorage.getItem(GUIDE_KEY) ?? "null");
			return saved && STEPS.includes(saved.step) && Date.now() - saved.at < GUIDE_MS ? saved : null;
		} catch {
			return null; // Nothing saved, or no storage.
		}
	}

	function remember (mirrorId, at) {
		try {
			if (at) localStorage.setItem(GUIDE_KEY, JSON.stringify({ mirrorId, step: at, at: Date.now() }));
			else localStorage.removeItem(GUIDE_KEY);
		} catch {
			// No storage, as in some private windows: the guide lasts as long as the page.
		}
	}

	// ---------- saving ----------

	// Save what they've given so far, one save at a time. Something half done, like part of a
	// calendar link, waits until it's finished.
	function saveNow () {
		clearTimeout(timer);
		saving = saving.catch(() => {}).then(async () => {
			if (state.draft && app.dirty() && !app.validate(state.draft)) await app.saveDraft();
		});
		return saving;
	}

	function saveSoon () {
		clearTimeout(timer);
		// If it fails it's still unsaved, so Continue tries again and says what's wrong.
		timer = setTimeout(() => saveNow().catch(() => {}), SAVE_MS);
	}

	// ---------- moving between steps ----------

	// Saving the app to the home screen is for a phone's browser, not the app that's already there.
	const steps = () => STEPS.filter((name) => name !== "keep" || ((onIos || onAndroid) && !onHomeScreen()));

	function enter (name) {
		step = name;
		remember(state.mirrorId, name);
		state.error = "";
		state.search = null;
		if (name === "city" && !state.draft.location) state.search = { target: "location", query: "", results: [], message: "" };
		if (name === "commute") {
			if (state.draft.commutes.length === 0) state.draft.commutes.push(app.newCommute());
			state.commuteIndex = 0;
		}
		linkOpen = state.draft.calendarUrl !== "";
		// Saving may draw the step once more in this same moment, so stop only after that.
		entering = true;
		setTimeout(() => {
			entering = false;
			app.root.querySelector("[data-guide-focus]")?.focus({ preventScroll: true });
		});
		app.show("guide");
	}

	// Don't take half an answer along: it would stop the next ones from being saved.
	function leave () {
		if (step === "commute") {
			if (!state.draft.home) state.draft.commutes[0].placeId = ""; // Nowhere to drive from.
			app.leaveCommute();
		}
		if (step === "calendar" && app.validate(state.draft)) state.draft.calendarUrl = JSON.parse(state.saved).calendarUrl;
	}

	function go (by) {
		leave();
		const all = steps();
		const next = all[all.indexOf(step) + by];
		if (next) {
			enter(next);
			return saveSoon();
		}
		clearTimeout(timer); // From here on it's theirs to save, in the settings.
		step = null;
		remember(null, null);
		app.show("settings");
	}

	Object.assign(actions, {
		async guideNext () {
			if (state.busy) return;
			// The one question whose answer can be wrong.
			const problem = step === "calendar" ? app.validate(state.draft) : "";
			if (problem) {
				state.error = problem;
				return app.render();
			}
			await app.busy(async () => {
				await saveNow();
				go(1);
			});
		},

		guideSkip () {
			go(1);
		},

		guideBack () {
			go(-1);
		},

		guideLink () {
			linkOpen = true;
			app.render();
			app.root.querySelector("[data-field='calendarUrl']")?.focus();
		},

		// Connecting Outlook leaves the app, so save first.
		async guideOutlook () {
			state.error = "";
			try {
				await saveNow();
			} catch (error) {
				state.error = error.message;
				return app.render();
			}
			await actions.connectOutlook();
		}
	});

	// ---------- the steps ----------

	const heading = (title, lead = "", focus = true) => `
		<h1 tabindex="-1" ${focus ? "data-guide-focus" : ""}>${title}</h1>
		${lead ? `<p class="lead">${lead}</p>` : ""}`;

	// Continue, once there's an answer, and a way past without one.
	const nextButton = (text, { ready = true, submit = false } = {}) => `
		<button class="button" ${submit ? "type=\"submit\"" : "type=\"button\" data-action=\"guideNext\""} ${ready && !state.busy ? "" : "disabled"}>${state.busy ? "Saving…" : text}</button>`;
	const question = (ready, skip, options) => `
		${nextButton("Continue", { ready, ...options })}
		<button type="button" class="quiet ${ready ? "unneeded" : ""}" data-action="guideSkip" ${ready ? "disabled" : ""}>${skip}</button>`;

	const place = (target, label) => {
		const open = state.search?.target === target;
		return `<button type="button" class="value-button" data-action="openSearch" data-target="${target}">${label ? escapeHtml(label) : "Add"} <span class="chevron">${open ? "⌃" : "›"}</span></button>`;
	};

	const views = {
		connected: {
			body: () => `
				<div class="guide-center">
					${mark("Lumina")}
					${heading("Connected", "Next, a few things about your mornings. Watch the mirror as you go.")}
				</div>`,
			foot: () => nextButton("Continue")
		},

		name: {
			body: () => `
				${heading("What should it call you?", "Watch the mirror as you type.", false)}
				<label class="answer"><span>First name</span>
					<input type="text" data-field="ownerName" data-guide-focus value="${escapeHtml(state.draft.ownerName)}" maxlength="40"
						autocomplete="given-name" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next"></label>`,
			foot: () => question(state.draft.ownerName.trim() !== "", "Skip", { submit: true })
		},

		city: {
			body: (note) => {
				const { location } = state.draft;
				const open = state.search?.target === "location";
				return `
				${heading("Where is your mirror?", "For your weather and clock.")}
				<div class="group">
					${location ? `<div class="row"><span class="label">City</span>${place("location", location.name)}</div>` : ""}
					${open ? app.searchHtml("Search for a city") : ""}
				</div>
				${note}`;
			},
			note: () => (state.draft.location && !state.search ? "Look at the mirror. Your weather is on its way." : ""),
			foot: () => question(Boolean(state.draft.location), "Skip")
		},

		calendar: {
			body: (note) => {
				const account = state.outlook;
				const connected = account && !account.needsReconnect;
				const connect = state.outlookBusy ? "One moment…" : account ? "Reconnect" : "Connect";
				return `
				${heading("Bring in your day", "See today's meetings while you get ready.")}
				<div class="group">
					<div class="row tall"><span class="stack"><span>Outlook</span>${account ? `<span class="muted">${escapeHtml(account.email)}</span>` : ""}</span>
						${connected
							? "<span class=\"done\">Connected</span>"
							: `<button type="button" class="act" data-action="guideOutlook" ${state.outlookBusy ? "disabled" : ""}>${connect}</button>`}</div>
					${linkOpen ? `
					<label class="row stacked"><span class="label">Your calendar's private link</span>
						<input type="url" data-field="calendarUrl" value="${escapeHtml(state.draft.calendarUrl)}" placeholder="https://… or webcal://…" inputmode="url"
							autocapitalize="off" autocorrect="off" spellcheck="false"></label>` : `
					<div class="row tall"><span>Google, iCloud or another</span><button type="button" class="act" data-action="guideLink">Add a link</button></div>`}
				</div>
				${state.outlookError ? `<p class="error" role="alert">${escapeHtml(state.outlookError)}</p>` : ""}
				${note}
				${linkOpen ? app.calendarHelp() : ""}
				<p class="hint">Outlook also shows who new mail is from. Lumina can read your calendar and mail, never change them. Anyone standing at the mirror can see what it shows.</p>`;
			},
			note: () => (state.outlook && !state.outlook.needsReconnect ? "Look at the mirror. Today's meetings are on their way." : ""),
			foot: () => question(Boolean(state.outlook && !state.outlook.needsReconnect) || state.draft.calendarUrl.trim() !== "", "Skip")
		},

		commute: {
			body: (note) => {
				const { home, commutes: [commute] } = state.draft;
				const search = (target, text) => (state.search?.target === target ? app.searchHtml(text) : "");
				return `
				${heading("Where are home and work?", "The mirror shows your drive, with today's traffic.")}
				<div class="group">
					<div class="row tall"><span class="label">Home</span>${place("home", home && app.shortPlace(home.label))}</div>
					${search("home", "Search for your address")}
					<div class="row tall"><span class="label">Work</span>${place("commute", commute.label && app.shortPlace(commute.label))}</div>
					${search("commute", "Search for an address or a place")}
				</div>
				${note}`;
			},
			note: () => {
				const { home, commutes: [commute], timeFormat } = state.draft;
				return home && commute.placeId
					? `You'll see it on weekdays, ${app.hoursText(commute.from, commute.until, timeFormat)}. Change that any time in the mirror's settings.`
					: "";
			},
			foot: () => question(Boolean(state.draft.home && state.draft.commutes[0].placeId), "Skip")
		},

		keep: {
			body: () => `
				<img class="app-icon" src="icon-180.png" alt="" width="88" height="88">
				${heading("Keep Lumina on your phone", "It's where you change anything about your mirror.")}
				<ol class="group how">
					${onIos ? "<li class=\"row tall\">Tap Share, or ••• and then Share</li>" : "<li class=\"row tall\">Open your browser's menu</li>"}
					<li class="row tall">Choose ${onIos ? "Add to Home Screen" : "Add to Home screen"}</li>
				</ol>
				${onIos ? "<p class=\"hint\">The first time you open it from there, you'll sign in once more.</p>" : ""}`,
			foot: () => nextButton("Continue")
		},

		away: {
			body: () => `
				${heading("Now walk away", `Leave the room for a moment. The mirror goes dark about ${app.sleepText(state.draft.sleepAfterSeconds)} after you've gone. Come back, and it wakes.`)}
				<div class="group picture">${ROOM}<span class="muted">It wakes when you're within about four feet.</span></div>
				<p class="hint">The mirror senses that someone is there, not who. It has no camera.</p>`,
			foot: () => nextButton("I'm back")
		},

		welcome: {
			body: () => `
				<div class="guide-center">
					${mark()}
					<h1 class="lockup" tabindex="-1" data-guide-focus><img src="wordmark.png" alt="Lumina" width="226" height="56"><span>Mirror</span></h1>
					<p class="lead">You're all set. Change anything here, any time.</p>
				</div>`,
			foot: () => nextButton("Done")
		}
	};

	const footHtml = () => (state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : "") + views[step].foot();
	const noteHtml = () => escapeHtml(views[step].note?.() ?? "");

	return {
		// The mirror being set up, if one is.
		mirrorId: () => remembered()?.mirrorId ?? null,

		// A mirror has just been paired: set it up when its settings open.
		begin (mirrorId) {
			remember(mirrorId, STEPS[0]);
		},

		// Opens the guide where they left it.
		resume () {
			const at = remembered().step;
			enter(steps().includes(at) ? at : "away");
		},

		// Saves what's changed now, in turn with the answers.
		save: saveNow,

		// They typed or picked something. The question isn't drawn again, only what follows from it.
		changed () {
			app.root.querySelector(".guide-foot").innerHTML = footHtml();
			const note = app.root.querySelector(".guide-note");
			if (note) note.innerHTML = noteHtml();
			saveSoon();
		},

		screen () {
			const tag = step === "name" ? "form" : "div"; // So the keyboard's Next key continues.
			return `
			<${tag} class="guide ${entering ? "entering" : ""}" ${tag === "form" ? "data-submit=\"guideNext\" novalidate" : ""}>
				<div class="guide-top">${NO_BACK.includes(step) ? "" : "<button type=\"button\" class=\"guide-back\" data-action=\"guideBack\" aria-label=\"Back\"><svg viewBox=\"0 0 12 20\" aria-hidden=\"true\"><path d=\"M10 2 2 10l8 8\"/></svg></button>"}</div>
				<div class="guide-body guide-${step}">${views[step].body(`<p class="guide-note" role="status">${noteHtml()}</p>`)}</div>
				<div class="guide-foot">${footHtml()}</div>
			</${tag}>`;
		}
	};
}
