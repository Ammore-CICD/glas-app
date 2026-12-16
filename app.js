/*
 * Glas: the phone app for a Glas mirror. Sign in, pair a mirror with the code it shows, then
 * change its settings. The mirror picks up a change within a few seconds.
 *
 * Open it with ?demo to try it without an account. Nothing is saved in the demo.
 */
import { demoBackend, supabaseBackend } from "./backend.js";

const api = new URLSearchParams(location.search).has("demo") ? demoBackend() : supabaseBackend();
const root = document.getElementById("app");

const NEWS = [["nyt", "NYT"], ["bbc", "BBC"], ["npr", "NPR"], ["none", "Off"]];
const SLEEP = [[30, "30 s"], [60, "1 min"], [120, "2 min"], [300, "5 min"]];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MANAGED = ["ownerName", "birthday", "location", "units", "timeFormat", "holidays", "calendars", "news", "sleepAfterSeconds"];
const ONLINE_MS = 30000;
const REFRESH_MS = 15000;

const state = {
	screen: "loading", // loading, auth, checkEmail, pair, choose, settings
	authMode: "signIn", // signIn or signUp
	email: "",
	password: "",
	code: "",
	mirrors: [],
	mirrorId: null,
	draft: null, // the settings form while it's being edited
	saved: "", // the draft as last saved, to tell whether anything changed
	locationOpen: false,
	places: [],
	placesMessage: "",
	error: "",
	notice: "",
	busy: false
};

// ---------- helpers ----------

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const current = () => state.mirrors.find((mirror) => mirror.id === state.mirrorId);
const dirty = () => state.draft !== null && JSON.stringify(state.draft) !== state.saved;

function ago (ms) {
	const minutes = Math.round(ms / 60000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

function status (mirror) {
	if (!mirror?.last_seen_at) return { online: false, text: "Hasn't connected yet" };
	const age = Date.now() - Date.parse(mirror.last_seen_at);
	return age < ONLINE_MS ? { online: true, text: "Online" } : { online: false, text: `Offline · last seen ${ago(age)}` };
}

// The form's values, from a mirror's saved settings. Unset settings show the mirror's defaults.
function toDraft (mirror) {
	const settings = mirror.settings ?? {};
	const [month, day] = (settings.birthday ?? "").split("-");
	return {
		name: mirror.name ?? "Mirror",
		ownerName: settings.ownerName ?? "",
		birthdayMonth: Number(month) || 0,
		birthdayDay: Number(day) || 0,
		location: settings.location ?? null,
		units: settings.units ?? "imperial",
		timeFormat: settings.timeFormat ?? 12,
		holidays: settings.holidays ?? true,
		calendarUrl: settings.calendars?.[0]?.url ?? "",
		news: settings.news ?? "nyt",
		sleepAfterSeconds: settings.sleepAfterSeconds ?? 30
	};
}

// The settings to save, from the form. Settings this app doesn't manage are kept as they were.
function fromDraft (draft, previous) {
	const settings = { ...previous };
	for (const key of MANAGED) delete settings[key];

	const ownerName = draft.ownerName.trim();
	if (ownerName) settings.ownerName = ownerName;
	if (draft.birthdayMonth && draft.birthdayDay) settings.birthday = `${pad(draft.birthdayMonth)}-${pad(draft.birthdayDay)}`;
	if (draft.location) settings.location = draft.location;
	const calendarUrl = draft.calendarUrl.trim();
	settings.calendars = calendarUrl ? [{ name: "Calendar", url: calendarUrl }] : [];
	Object.assign(settings, {
		units: draft.units,
		timeFormat: draft.timeFormat,
		holidays: draft.holidays,
		news: draft.news,
		sleepAfterSeconds: draft.sleepAfterSeconds
	});
	return settings;
}

function validate (draft) {
	if (!draft.name.trim()) return "Give the mirror a name.";
	if (draft.name.trim().length > 60) return "Keep the mirror's name under 60 characters.";
	if (draft.ownerName.trim().length > 40) return "Keep your name under 40 characters.";
	if (Boolean(draft.birthdayMonth) !== Boolean(draft.birthdayDay)) return "Choose both the month and the day of your birthday, or neither.";
	const url = draft.calendarUrl.trim();
	if (url && !(/^(https?|webcal):\/\/\S+$/i).test(url)) return "That doesn't look like a calendar link. Paste the whole link, from https:// or webcal:// to the end.";
	return "";
}

// ---------- flow ----------

function show (screen) {
	state.screen = screen;
	render();
}

async function boot () {
	try {
		if (!(await api.session())) return show("auth");
		await loadMirrors();
	} catch (error) {
		state.error = error.message;
		show("auth");
	}
}

async function loadMirrors (selectId) {
	state.mirrors = await api.mirrors();
	if (state.mirrors.length === 0) return show("pair");
	const mirror = state.mirrors.find((candidate) => candidate.id === (selectId ?? state.mirrorId))
		?? (state.mirrors.length === 1 ? state.mirrors[0] : null);
	if (!mirror) return show("choose");
	openMirror(mirror);
}

function openMirror (mirror) {
	state.mirrorId = mirror.id;
	state.draft = toDraft(mirror);
	state.saved = JSON.stringify(state.draft);
	state.locationOpen = false;
	state.places = [];
	state.error = "";
	show("settings");
}

// Run an action that talks to the cloud, showing it's busy and any error it ends with.
async function busy (work) {
	state.busy = true;
	state.error = "";
	render();
	try {
		await work();
	} catch (error) {
		state.error = error.message;
	} finally {
		state.busy = false;
		render();
	}
}

const actions = {
	async auth () {
		const { email, password } = state;
		if (!email.trim() || !password) {
			state.error = "Enter your email and a password.";
			return render();
		}
		if (state.authMode === "signUp" && password.length < 8) {
			state.error = "Use a password of at least 8 characters.";
			return render();
		}
		await busy(async () => {
			if (state.authMode === "signIn") {
				await api.signIn(email.trim(), password);
				state.password = "";
				await loadMirrors();
			} else {
				const { needsConfirmation } = await api.signUp(email.trim(), password);
				state.password = "";
				if (needsConfirmation) show("checkEmail");
				else await loadMirrors();
			}
		});
	},

	switchAuth () {
		state.authMode = state.authMode === "signIn" ? "signUp" : "signIn";
		state.error = "";
		show("auth");
	},

	backToSignIn () {
		state.authMode = "signIn";
		state.error = "";
		show("auth");
	},

	async pair () {
		if (state.code.replace(/[^a-z0-9]/gi, "").length !== 6) {
			state.error = "Enter the six characters the mirror shows.";
			return render();
		}
		await busy(async () => {
			const { id } = await api.pair(state.code);
			state.code = "";
			await loadMirrors(id);
		});
	},

	addMirror () {
		state.error = "";
		state.code = "";
		show("pair");
	},

	cancelPair () {
		state.error = "";
		if (current()) show("settings");
		else show("choose");
	},

	choose (element) {
		openMirror(state.mirrors.find((mirror) => mirror.id === element.dataset.id));
	},

	allMirrors () {
		if (dirty() && !confirm("Leave without saving your changes?")) return;
		state.mirrorId = null;
		show("choose");
	},

	set (element) {
		const { field, value } = element.dataset;
		state.draft[field] = element.dataset.number === undefined ? value : Number(value);
		render();
	},

	toggle (element) {
		const { field } = element.dataset;
		state.draft[field] = !state.draft[field];
		render();
	},

	changeLocation () {
		state.locationOpen = !state.locationOpen;
		state.places = [];
		state.placesMessage = "";
		render();
		root.querySelector("[data-field='placeQuery']")?.focus();
	},

	pickPlace (element) {
		const place = state.places[Number(element.dataset.index)];
		state.draft.location = { name: place.name, lat: place.lat, lon: place.lon };
		state.locationOpen = false;
		state.places = [];
		render();
	},

	async save () {
		const problem = validate(state.draft);
		if (problem) {
			state.error = problem;
			return render();
		}
		const mirror = current();
		await busy(async () => {
			const updated = await api.save(mirror.id, state.draft.name.trim(), fromDraft(state.draft, mirror.settings ?? {}));
			state.mirrors = state.mirrors.map((candidate) => (candidate.id === updated.id ? updated : candidate));
			state.draft = toDraft(updated);
			state.saved = JSON.stringify(state.draft);
			flash("Saved. Your mirror updates in a few seconds.");
		});
	},

	async remove () {
		if (!confirm("Remove this mirror from your account? Its settings are deleted, and it goes back to showing a pairing code.")) return;
		const id = state.mirrorId;
		await busy(async () => {
			await api.unpair(id);
			state.mirrorId = null;
			await loadMirrors();
		});
	},

	async signOut () {
		if (dirty() && !confirm("Sign out without saving your changes?")) return;
		await api.signOut();
		Object.assign(state, { mirrors: [], mirrorId: null, draft: null, saved: "", authMode: "signIn", error: "" });
		show("auth");
	}
};

function flash (message) {
	state.notice = message;
	setTimeout(() => {
		state.notice = "";
		root.querySelector(".toast")?.remove();
	}, 4000);
}

// ---------- location search (Open-Meteo's free geocoder) ----------

let searchTimer = null;

function searchPlaces (query) {
	clearTimeout(searchTimer);
	const text = query.trim();
	if (text.length < 2) {
		state.places = [];
		state.placesMessage = "";
		return renderPlaces();
	}
	searchTimer = setTimeout(async () => {
		try {
			const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=6&language=en&format=json`;
			const data = await (await fetch(url)).json();
			state.places = (data.results ?? []).map((place) => ({
				name: [place.name, place.admin1].filter(Boolean).join(", "),
				country: place.country ?? "",
				lat: Math.round(place.latitude * 10000) / 10000,
				lon: Math.round(place.longitude * 10000) / 10000
			}));
			state.placesMessage = state.places.length ? "" : "No places match that name.";
		} catch {
			state.places = [];
			state.placesMessage = "Can't search right now. Check your connection.";
		}
		renderPlaces();
	}, 300);
}

function renderPlaces () {
	const list = root.querySelector("#places");
	if (list) list.innerHTML = placesHtml();
}

function placesHtml () {
	if (state.placesMessage) return `<div class="row muted">${escapeHtml(state.placesMessage)}</div>`;
	return state.places.map((place, index) => `
		<button class="row place" data-action="pickPlace" data-index="${index}">
			<span>${escapeHtml(place.name)}</span><span class="muted">${escapeHtml(place.country)}</span>
		</button>`).join("");
}

// ---------- screens ----------

function segmented (field, options, label, numeric = false) {
	return `<div class="segmented" role="group" aria-label="${escapeHtml(label)}">${options.map(([value, text]) => `
		<button type="button" data-action="set" data-field="${field}" data-value="${value}" ${numeric ? "data-number" : ""}
			aria-pressed="${String(state.draft[field]) === String(value)}">${escapeHtml(text)}</button>`).join("")}
	</div>`;
}

function errorHtml () {
	return state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : "";
}

function demoBanner () {
	return api.demo ? "<div class=\"demo\">Demo · nothing is saved</div>" : "";
}

const screens = {
	loading: () => "<div class=\"center\"><div class=\"wordmark\">Glas</div></div>",

	auth: () => {
		const signUp = state.authMode === "signUp";
		return `
		<div class="intro">
			<div class="wordmark">Glas</div>
			<p class="lead">${signUp ? "Create an account to set up your mirror." : "Sign in to set up and control your mirror."}</p>
		</div>
		<form data-submit="auth" novalidate>
			<div class="group">
				<label class="row"><span class="label">Email</span>
					<input type="email" data-auth="email" value="${escapeHtml(state.email)}" autocomplete="email" autocapitalize="off" inputmode="email" placeholder="you@example.com"></label>
				<label class="row"><span class="label">Password</span>
					<input type="password" data-auth="password" value="${escapeHtml(state.password)}" autocomplete="${signUp ? "new-password" : "current-password"}" placeholder="${signUp ? "8 characters or more" : "Required"}"></label>
			</div>
			${errorHtml()}
			<button class="button" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "One moment…" : signUp ? "Create account" : "Sign in"}</button>
		</form>
		<p class="switch-line">${signUp ? "Already have an account?" : "New to Glas?"}
			<button class="link" data-action="switchAuth">${signUp ? "Sign in" : "Create an account"}</button></p>`;
	},

	checkEmail: () => `
		<div class="intro">
			<div class="wordmark">Glas</div>
			<h1>Check your email</h1>
			<p class="lead">We sent a link to ${escapeHtml(state.email)}. Open it to confirm your account, then come back here and sign in.</p>
		</div>
		<button class="button" data-action="backToSignIn">Sign in</button>`,

	pair: () => `
		<div class="intro">
			<h1>Add your mirror</h1>
			<p class="lead">Stand in front of your mirror. It shows a six-character code in its bottom-right corner.</p>
		</div>
		<form data-submit="pair" novalidate>
			<input class="code-input" data-code value="${escapeHtml(state.code)}" maxlength="7" autocomplete="one-time-code"
				autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABC 123" aria-label="Pairing code">
			${errorHtml()}
			<button class="button" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Pairing…" : "Pair mirror"}</button>
		</form>
		${state.mirrors.length ? "<p class=\"switch-line\"><button class=\"link\" data-action=\"cancelPair\">Cancel</button></p>" : `
		<p class="switch-line"><button class="link" data-action="signOut">Sign out</button></p>`}`,

	choose: () => `
		<div class="intro"><h1>Your mirrors</h1></div>
		<div class="group">${state.mirrors.map((mirror) => {
			const { online, text } = status(mirror);
			return `<button class="row place" data-action="choose" data-id="${escapeHtml(mirror.id)}">
				<span>${escapeHtml(mirror.name)}</span><span class="muted"><span class="dot ${online ? "on" : ""}"></span>${escapeHtml(text)}</span></button>`;
		}).join("")}</div>
		<div class="footer">
			<button class="link" data-action="addMirror">Add a mirror</button>
			<button class="link" data-action="signOut">Sign out</button>
		</div>`,

	settings: () => {
		const draft = state.draft;
		const { online, text } = status(current());
		const days = Array.from({ length: 31 }, (_, i) => i + 1);
		return `
		<header class="top">
			${state.mirrors.length > 1 ? "<button class=\"link back\" data-action=\"allMirrors\">‹ Mirrors</button>" : ""}
			<input class="title-input" data-field="name" value="${escapeHtml(draft.name)}" maxlength="60" aria-label="Mirror name">
			<div class="status" id="status"><span class="dot ${online ? "on" : ""}"></span>${escapeHtml(text)}</div>
		</header>

		<h2 class="section-title">Greeting</h2>
		<div class="group">
			<label class="row"><span class="label">Your name</span>
				<input type="text" data-field="ownerName" value="${escapeHtml(draft.ownerName)}" maxlength="40" placeholder="Optional" autocomplete="given-name"></label>
			<div class="row"><span class="label">Birthday</span>
				<span class="selects">
					<select data-field="birthdayMonth" aria-label="Birthday month"><option value="0">Month</option>${MONTHS.map((month, i) => `<option value="${i + 1}" ${draft.birthdayMonth === i + 1 ? "selected" : ""}>${month}</option>`).join("")}</select>
					<select data-field="birthdayDay" aria-label="Birthday day"><option value="0">Day</option>${days.map((day) => `<option value="${day}" ${draft.birthdayDay === day ? "selected" : ""}>${day}</option>`).join("")}</select>
				</span></div>
		</div>
		<p class="hint">The mirror greets you by name, and wishes you a happy birthday on the day.</p>

		<h2 class="section-title">Weather</h2>
		<div class="group">
			<div class="row"><span class="label">Location</span>
				<button class="value-button" data-action="changeLocation">${escapeHtml(draft.location?.name || "Philadelphia")} <span class="chevron">${state.locationOpen ? "⌃" : "›"}</span></button></div>
			${state.locationOpen ? `
			<div class="row"><input type="search" class="search" data-field="placeQuery" placeholder="Search for a city" autocomplete="off" aria-label="Search for a city"></div>
			<div id="places">${placesHtml()}</div>` : ""}
			<div class="row"><span class="label">Units</span>${segmented("units", [["imperial", "°F"], ["metric", "°C"]], "Units")}</div>
		</div>

		<h2 class="section-title">Clock</h2>
		<div class="group">
			<div class="row"><span class="label">Format</span>${segmented("timeFormat", [[12, "12-hour"], [24, "24-hour"]], "Clock format", true)}</div>
		</div>

		<h2 class="section-title">Calendar</h2>
		<div class="group">
			<div class="row"><span class="label">US holidays</span>
				<button class="switch" role="switch" aria-checked="${draft.holidays}" aria-label="US holidays" data-action="toggle" data-field="holidays"></button></div>
			<label class="row stacked"><span class="label">Your calendar's private link</span>
				<input type="url" data-field="calendarUrl" value="${escapeHtml(draft.calendarUrl)}" placeholder="https://… or webcal://…" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
		</div>
		<details class="hint">
			<summary>Where do I find this link?</summary>
			<p><b>Google Calendar</b>, on a computer: Settings, then your calendar, then "Secret address in iCal format".</p>
			<p><b>Outlook.com</b>: Settings, Calendar, Shared calendars, then publish your calendar and copy the ICS link.</p>
			<p><b>iCloud</b>: in the Calendar app, share the calendar as a public calendar and copy its link.</p>
			<p>Anyone with this link can see your calendar. Glas keeps it only in your account and on your mirror.</p>
		</details>

		<h2 class="section-title">News</h2>
		<div class="group">
			<div class="row"><span class="label">Headlines</span>${segmented("news", NEWS, "News source")}</div>
		</div>

		<h2 class="section-title">Sleep</h2>
		<div class="group">
			<div class="row stacked"><span class="label">Sleep after</span>${segmented("sleepAfterSeconds", SLEEP, "Sleep after", true)}</div>
		</div>
		<p class="hint">How long the mirror waits after everyone has left before it goes dark.</p>

		<div class="footer">
			<button class="link" data-action="addMirror">Add another mirror</button>
			<button class="link danger" data-action="remove">Remove this mirror</button>
			<button class="link" data-action="signOut">Sign out</button>
		</div>

		<div class="savebar">
			${errorHtml()}
			<button class="button" data-action="save" ${state.busy || !dirty() ? "disabled" : ""}>${state.busy ? "Saving…" : "Save changes"}</button>
		</div>`;
	}
};

function render () {
	const focused = document.activeElement?.dataset?.field;
	root.innerHTML = demoBanner() + screens[state.screen]()
		+ (state.notice ? `<div class="toast" role="status">${escapeHtml(state.notice)}</div>` : "");
	if (focused) root.querySelector(`[data-field='${focused}']`)?.focus();
}

// ---------- events ----------

root.addEventListener("click", (event) => {
	const element = event.target.closest("[data-action]");
	if (!element) return;
	event.preventDefault();
	actions[element.dataset.action](element);
});

root.addEventListener("submit", (event) => {
	event.preventDefault();
	actions[event.target.dataset.submit]();
});

root.addEventListener("input", (event) => {
	const target = event.target;
	if (target.dataset.auth) {
		state[target.dataset.auth] = target.value;
	} else if (target.dataset.code !== undefined) {
		state.code = target.value.toUpperCase();
		target.value = state.code;
	} else if (target.dataset.field === "placeQuery") {
		searchPlaces(target.value);
	} else if (target.dataset.field && state.draft) {
		state.draft[target.dataset.field] = target.tagName === "SELECT" ? Number(target.value) : target.value;
		if (state.error) {
			state.error = "";
			root.querySelector(".savebar .error")?.remove();
		}
		const save = root.querySelector("[data-action='save']");
		if (save && !state.busy) save.disabled = !dirty();
	}
});

// Keep the mirror's online status current without disturbing the form.
setInterval(async () => {
	if (state.screen !== "settings" || state.busy || document.hidden) return;
	try {
		const fresh = (await api.mirrors()).find((mirror) => mirror.id === state.mirrorId);
		if (!fresh) return;
		state.mirrors = state.mirrors.map((mirror) => (mirror.id === fresh.id ? { ...mirror, last_seen_at: fresh.last_seen_at } : mirror));
		const { online, text } = status(fresh);
		const line = root.querySelector("#status");
		if (line) line.innerHTML = `<span class="dot ${online ? "on" : ""}"></span>${escapeHtml(text)}`;
	} catch {
		// Offline for a moment: try again next time.
	}
}, REFRESH_MS);

boot();
