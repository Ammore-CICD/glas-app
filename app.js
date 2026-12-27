/*
 * Lumina: the phone app for a Lumina Mirror. Sign in, pair a mirror with the code it shows, set it
 * up one question at a time (guide.js), then change its settings, commutes and medications whenever
 * they like.
 * The mirror picks up a change within a few seconds.
 *
 * Open it with ?demo to try it without an account. Nothing is saved in the demo.
 */
import { demoBackend, supabaseBackend } from "./backend.js";
import { createFeatures } from "./features.js";
import { createGuide } from "./guide.js";
import { createMedications, medicationProblem, medicationsToSave, readMedications } from "./medications.js";
import { mergeDrafts } from "./merge.js";
import { createStyles, readStyle, styleToSave } from "./styles.js";
import { createWifi } from "./wifi.js";

// What an email link brought the person here for, read before Supabase takes the link apart:
// confirming their account, choosing a new password, or a link that no longer works.
// Or coming back from connecting Outlook.
const OUTLOOK_PROBLEMS = {
	cancelled: "Outlook isn't connected: the Microsoft sign-in was cancelled.",
	expired: "That sign-in took too long. Connect Outlook again.",
	microsoft: "Microsoft didn't connect Outlook. Try again. A work or school account may need its IT admin to approve Lumina."
};
const landing = (() => {
	const params = new URLSearchParams(location.hash.slice(1));
	const error = params.get("error_code") || params.get("error");
	const outlook = params.get("outlook");
	if (error || outlook) history.replaceState(null, "", location.pathname + location.search);
	let message = "";
	if (error === "otp_expired") message = "That link has expired or was already used. Ask for a new one.";
	else if (error) message = params.get("error_description") || "That link didn't work. Ask for a new one.";
	return {
		type: params.get("type"),
		error: message,
		outlookFinish: outlook === "finish" ? { state: params.get("state"), code: params.get("code") } : null,
		outlookError: outlook === "error" ? OUTLOOK_PROBLEMS[params.get("reason")] ?? OUTLOOK_PROBLEMS.microsoft : ""
	};
})();

const api = new URLSearchParams(location.search).has("demo") ? demoBackend() : supabaseBackend();
const root = document.getElementById("app");

// The mirror's QR code opens the app at ?pair=ABC123. The code is kept until it's used, for as long
// as the mirror shows it, so it lasts through signing up and confirming the email. It comes out of
// the address at once, so Add to Home Screen doesn't save the app with it.
// The phone can still open that address again later, from its history or an old tab. So the last
// code stays noted once it's used or too old, to tell an old link from a mirror waiting to be set up.
const PAIR_KEY = "lumina.pairCode";
const PAIR_CODE_MS = 30 * 60000; // how long a mirror shows a code

function savedCode () {
	try {
		const saved = JSON.parse(localStorage.getItem(PAIR_KEY) ?? "null");
		return (/^[A-Z0-9]{6}$/).test(saved?.code) ? saved : null;
	} catch {
		return null; // Nothing saved, or no storage.
	}
}

function saveCode (saved) {
	try {
		localStorage.setItem(PAIR_KEY, JSON.stringify(saved));
	} catch {
		// No storage, as in some private windows: the code lasts as long as the page.
	}
}

function rememberCode (code) {
	// Opening the same link again doesn't make its code last longer, or bring back a used one.
	const saved = savedCode();
	if (saved?.code === code) saveCode({ ...saved, aside: false });
	else saveCode({ code, until: Date.now() + PAIR_CODE_MS });
}

function codeIsSpent (code) {
	const saved = savedCode();
	return saved?.code === code && (saved.used === true || !(saved.until > Date.now()));
}

function rememberedCode () {
	const saved = savedCode();
	return saved && !saved.aside && !codeIsSpent(saved.code) ? saved.code : "";
}

const linkedCode = (() => {
	const params = new URLSearchParams(location.search);
	if (!params.has("pair")) return "";
	const code = params.get("pair").toUpperCase().replace(/[^A-Z0-9]/g, "");
	params.delete("pair");
	const search = params.toString().replace(/=(?=&|$)/g, ""); // "?demo" stays "?demo"
	history.replaceState(null, "", location.pathname + (search ? `?${search}` : "") + location.hash);
	if (code.length !== 6) return "";
	rememberCode(code);
	return code;
})();

const NEWS = [["nyt", "NYT"], ["bbc", "BBC"], ["npr", "NPR"], ["none", "Off"]];
const SLEEP = [[30, "30 s"], [60, "1 min"], [120, "2 min"], [300, "5 min"]];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MANAGED = ["style", "ownerName", "birthday", "location", "timezone", "units", "timeFormat", "holidays", "calendars", "outlookAgenda", "outlookMail", "home", "commutes", "medications", "news", "sleepAfterSeconds", "earlyUpdates"];
const MAX_COMMUTES = 3; // The mirror shows the first three.
const DEFAULT_PLACE = { name: "Philadelphia", lat: 39.9526, lon: -75.1652 }; // The mirror's weather until one is set.
const ONLINE_MS = 30000;
const LOST_MS = 5 * 60000; // By then a mirror that can't find its Wi-Fi shows how to fix it.
const REFRESH_MS = 15000;
const SAVE_TRIES = 4; // when another phone keeps saving the same mirror

const state = {
	screen: "loading", // loading, auth, forgot, checkEmail, newPassword, pair, choose, guide, settings, moved, commute, medication, style, wifi
	authMode: "signIn", // signIn or signUp
	emailSentFor: "signUp", // what the check-your-email screen is about: signUp or reset
	email: "",
	password: "",
	newPassword: "",
	code: "",
	linkedCode: "", // the code from the mirror's QR code, until it's used or set aside
	mirrors: [],
	mirrorId: null,
	draft: null, // the settings form while it's being edited
	saved: "", // the draft as last saved, to tell whether anything changed
	feature: "greeting", // the tab that's open in the settings
	commuteIndex: null, // the commute being edited
	settingsScroll: 0, // where the settings were scrolled to, to come back to from a commute, a medication, the style or the Wi-Fi
	search: null, // an open place search: { target: location, home or commute, query, results, message }
	outlook: null, // the connected Outlook account: { email, needsReconnect }
	outlookError: "",
	outlookBusy: false,
	error: "",
	notice: "",
	busy: false
};

// ---------- helpers ----------

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const current = () => state.mirrors.find((mirror) => mirror.id === state.mirrorId);
const dirty = () => state.draft !== null && JSON.stringify(state.draft) !== state.saved;
const editing = () => state.draft?.commutes[state.commuteIndex];
const shortPlace = (label) => String(label ?? "").split(",")[0];
const spacedCode = (code) => `${code.slice(0, 3)} ${code.slice(3)}`; // as the mirror shows it

function ago (ms) {
	const minutes = Math.round(ms / 60000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

function status (mirror) {
	if (!mirror?.last_seen_at) return { online: false, lost: false, text: "Hasn't connected yet" };
	const age = Date.now() - Date.parse(mirror.last_seen_at);
	return age < ONLINE_MS ? { online: true, lost: false, text: "Online" } : { online: false, lost: age > LOST_MS, text: `Offline · last seen ${ago(age)}` };
}

// "07:30" the way the mirror shows the time: "7:30 am" or "07:30".
function clockTime (time, timeFormat) {
	if (!time) return "";
	if (timeFormat === 24) return time;
	const [hours, minutes] = time.split(":").map(Number);
	return `${(hours + 11) % 12 + 1}:${pad(minutes)} ${hours < 12 ? "am" : "pm"}`;
}

function daysText (days) {
	const sorted = [...days].sort((a, b) => a - b);
	const key = sorted.join();
	if (key === "0,1,2,3,4,5,6") return "Every day";
	if (key === "1,2,3,4,5") return "Weekdays";
	if (key === "0,6") return "Weekends";
	const short = (day) => DAY_NAMES[day].slice(0, 3);
	const run = sorted.length >= 3 && sorted.every((day, i) => i === 0 || day === sorted[i - 1] + 1);
	return run ? `${short(sorted[0])}–${short(sorted.at(-1))}` : sorted.map(short).join(", ");
}

// A commute's hours: "7:00–9:30 am", "11:00 am–1:00 pm" or "07:00–09:30".
function hoursText (from, until, timeFormat) {
	if (timeFormat === 24) return `${from}–${until}`;
	const start = clockTime(from, 12);
	const end = clockTime(until, 12);
	const samePeriod = start.slice(-2) === end.slice(-2);
	return `${samePeriod ? start.slice(0, -3) : start}–${end}`;
}

// The form's values, from a mirror's saved settings. Unset settings show the mirror's defaults.
function toDraft (mirror) {
	const settings = mirror.settings ?? {};
	const [month, day] = (settings.birthday ?? "").split("-");
	return {
		name: mirror.name ?? "Mirror",
		style: readStyle(settings.style),
		ownerName: settings.ownerName ?? "",
		birthdayMonth: Number(month) || 0,
		birthdayDay: Number(day) || 0,
		location: settings.location ?? null,
		timezone: settings.timezone ?? "", // the phone's when it paired the mirror, for until there's a city
		units: settings.units ?? "imperial",
		timeFormat: settings.timeFormat ?? 12,
		holidays: settings.holidays ?? true,
		calendarUrl: settings.calendars?.[0]?.url ?? "",
		outlookAgenda: settings.outlookAgenda ?? true,
		outlookMail: settings.outlookMail ?? true,
		home: settings.home ?? null,
		commutes: (settings.commutes ?? []).map((commute) => ({
			name: commute.name ?? "Commute",
			label: commute.label ?? "",
			placeId: commute.placeId ?? "",
			days: commute.days ?? [1, 2, 3, 4, 5],
			from: commute.from ?? "07:00",
			until: commute.until ?? "09:30",
			arriveBy: commute.arriveBy ?? "",
			firstMeeting: commute.firstMeeting === true
		})),
		medications: readMedications(settings.medications),
		news: settings.news ?? "nyt",
		sleepAfterSeconds: settings.sleepAfterSeconds ?? 30,
		earlyUpdates: settings.earlyUpdates === true
	};
}

// The settings to save, from the form. Settings this app doesn't manage are kept as they were.
function fromDraft (draft, previous) {
	const settings = { ...previous };
	for (const key of MANAGED) delete settings[key];

	const style = styleToSave(draft.style);
	if (style) settings.style = style;
	const ownerName = draft.ownerName.trim();
	if (ownerName) settings.ownerName = ownerName;
	if (draft.birthdayMonth && draft.birthdayDay) settings.birthday = `${pad(draft.birthdayMonth)}-${pad(draft.birthdayDay)}`;
	if (draft.location) settings.location = draft.location;
	if (draft.timezone) settings.timezone = draft.timezone;
	const calendarUrl = draft.calendarUrl.trim();
	settings.calendars = calendarUrl ? [{ name: "Calendar", url: calendarUrl }] : [];
	if (draft.home) settings.home = draft.home;
	settings.commutes = draft.commutes.map((commute) => {
		const saved = {
			name: commute.name.trim(),
			label: commute.label,
			placeId: commute.placeId,
			days: [...commute.days].sort((a, b) => a - b),
			from: commute.from,
			until: commute.until
		};
		if (commute.arriveBy) saved.arriveBy = commute.arriveBy;
		if (commute.firstMeeting) saved.firstMeeting = true;
		return saved;
	});
	if (draft.medications.length > 0) settings.medications = medicationsToSave(draft.medications);
	Object.assign(settings, {
		units: draft.units,
		timeFormat: draft.timeFormat,
		holidays: draft.holidays,
		outlookAgenda: draft.outlookAgenda,
		outlookMail: draft.outlookMail,
		news: draft.news,
		sleepAfterSeconds: draft.sleepAfterSeconds
	});
	if (draft.earlyUpdates) settings.earlyUpdates = true;
	return settings;
}

// What has to be put right before the form can be saved, and the settings tab it's under (none for the
// mirror's name). Null when nothing does.
function findProblem (draft) {
	const at = (feature, message) => ({ feature, message });
	if (!draft.name.trim()) return at(null, "Give the mirror a name.");
	if (draft.name.trim().length > 60) return at(null, "Keep the mirror's name under 60 characters.");
	if (draft.ownerName.trim().length > 40) return at("greeting", "Keep your name under 40 characters.");
	if (Boolean(draft.birthdayMonth) !== Boolean(draft.birthdayDay)) return at("greeting", "Choose both the month and the day of your birthday, or neither.");
	if (draft.birthdayDay > MONTH_DAYS[draft.birthdayMonth - 1]) return at("greeting", `${MONTHS[draft.birthdayMonth - 1]} doesn't have ${draft.birthdayDay} days. Check your birthday.`);
	const url = draft.calendarUrl.trim();
	if (url && !(/^(https?|webcal):\/\/\S+$/i).test(url)) return at("calendar", "That doesn't look like a calendar link. Paste the whole link, from https:// or webcal:// to the end.");
	for (const commute of draft.commutes) {
		const name = commute.name.trim();
		if (!name) return at("commute", "Give each commute a name.");
		if (name.length > 30) return at("commute", `Keep "${name.slice(0, 30)}…" under 30 characters.`);
		if (!commute.placeId) return at("commute", `Choose where ${name} is.`);
		if (commute.days.length === 0) return at("commute", `Choose the days to show ${name}.`);
		if (!commute.from || !commute.until || commute.from >= commute.until) return at("commute", `${name}: the hours to show it need to end after they start.`);
	}
	if (draft.commutes.length > MAX_COMMUTES) return at("commute", "The mirror shows three commutes. Another phone added one too: delete one of them.");
	if (draft.commutes.length > 0 && !draft.home) return at("commute", "Add your home address. Commutes start from there.");
	const medication = medicationProblem(draft.medications);
	return medication ? at("medications", medication) : null;
}

const validate = (draft) => findProblem(draft)?.message ?? "";

// Say what's wrong, with the tab it's under open behind it.
function stopAt ({ feature, message }) {
	state.error = message;
	if (feature) state.feature = feature;
	render();
	if (feature && state.screen === "settings") features.reveal();
}

// ---------- flow ----------

function show (screen, scroll = 0) {
	state.screen = screen;
	render();
	window.scrollTo(0, scroll);
}

async function boot () {
	state.outlookError = landing.outlookError; // shown with the Outlook settings, after signing in if need be
	if (landing.outlookFinish || landing.outlookError) state.feature = "outlook"; // where they left from
	state.linkedCode = rememberedCode() || (codeIsSpent(linkedCode) ? "" : linkedCode);
	try {
		if (landing.error) {
			state.error = landing.error;
			return show("auth");
		}
		if (!(await api.session())) return show("auth");
		if (landing.type === "recovery") return show("newPassword");
		if (landing.type === "signup") flash("Your email is confirmed. Welcome to Lumina.");
		await loadMirrors();
	} catch (error) {
		state.error = error.message;
		show("auth");
	}
}

// Back from signing in with Microsoft: finish connecting Outlook, now they're signed in here too.
// The cloud only takes it from the account that started it.
async function finishOutlook () {
	const answer = landing.outlookFinish;
	if (!answer) return;
	landing.outlookFinish = null;
	try {
		await api.finishOutlook(answer);
		if (!guide.mirrorId()) flash("Outlook is connected. Your mirror shows it within a few minutes.");
	} catch (error) {
		state.outlookError = error.message;
	}
}

async function loadMirrors (selectId) {
	await finishOutlook();
	const [mirrors, outlook] = await Promise.all([api.mirrors(), api.outlook().catch(() => state.outlook)]);
	state.mirrors = mirrors;
	state.outlook = outlook;
	// The code may have been used since this page opened, in another tab, or have run out.
	if (codeIsSpent(state.linkedCode)) state.linkedCode = "";
	// Nothing set up yet: connect a mirror, with the code from its QR code if they came from there.
	// Once they have a mirror they go to its settings, which offer to connect the scanned one.
	if (state.mirrors.length === 0) {
		if (state.linkedCode) state.code = spacedCode(state.linkedCode);
		return show("pair");
	}
	const mirror = state.mirrors.find((candidate) => candidate.id === (selectId ?? state.mirrorId ?? guide.mirrorId()))
		?? (state.mirrors.length === 1 ? state.mirrors[0] : null);
	if (!mirror) return show("choose");
	openMirror(mirror);
}

function openMirror (mirror) {
	state.mirrorId = mirror.id;
	state.draft = toDraft(mirror);
	state.saved = JSON.stringify(state.draft);
	state.commuteIndex = null;
	state.search = null;
	state.error = "";
	if (guide.mirrorId() === mirror.id) guide.resume();
	else show("settings");
}

// Save the form to the cloud, which hands it to the mirror. The cloud only takes it if the settings
// are still the ones this phone started from. If another phone saved in the meantime, both sets of
// changes go together. Returns whether there were any from another phone.
async function saveDraft () {
	const before = JSON.parse(state.saved);
	const sent = JSON.parse(JSON.stringify(state.draft)); // They may type on while it saves.
	let mirror = current();
	let form = sent;
	for (let tries = 0; tries < SAVE_TRIES; tries++) {
		const updated = await api.save(mirror, form.name.trim(), fromDraft(form, mirror.settings ?? {}));
		if (updated) {
			state.mirrors = state.mirrors.map((candidate) => (candidate.id === updated.id ? updated : candidate));
			if (state.mirrorId === updated.id && state.draft) settle(sent, toDraft(updated));
			return JSON.stringify(form) !== JSON.stringify(sent);
		}
		mirror = (await api.mirrors()).find((candidate) => candidate.id === mirror.id);
		if (!mirror) throw new Error("This mirror isn't in your account any more.");
		form = mergeDrafts(before, sent, toDraft(mirror));
	}
	throw new Error("Another phone is changing this mirror too. Try again in a moment.");
}

// The form after a save: as the cloud has it now, with anything they've typed since it was sent.
function settle (sent, saved) {
	const open = editing();
	state.saved = JSON.stringify(saved);
	state.draft = mergeDrafts(sent, state.draft, saved);
	medications.settled();
	if (!open) return;
	// The commute they have open may have moved, or been deleted on the other phone.
	if (editing()?.placeId === open.placeId) return;
	const index = state.draft.commutes.findIndex((commute) => commute.placeId === open.placeId);
	state.commuteIndex = index === -1 ? null : index;
	if (index === -1 && state.screen === "commute") state.screen = "settings";
}

// Ask before leaving changes behind. After a yes they're gone, so nothing asks about them again.
function discardChanges (question) {
	if (!dirty()) return true;
	if (!confirm(question)) return false;
	state.draft = JSON.parse(state.saved);
	return true;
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

// Not now. Scanning the same code again brings it back, for as long as the mirror shows it.
function setLinkedCodeAside () {
	const saved = savedCode();
	if (saved) saveCode({ ...saved, aside: true });
	state.linkedCode = "";
}

function flash (message) {
	state.notice = message;
	setTimeout(() => {
		state.notice = "";
		root.querySelector(".toast")?.remove();
	}, 4000);
}

function newCommute () {
	return {
		name: state.draft.commutes.length === 0 ? "Work" : "Commute",
		label: "",
		placeId: "",
		days: [1, 2, 3, 4, 5],
		from: "07:00",
		until: "09:30",
		arriveBy: "",
		firstMeeting: state.draft.commutes.length === 0 // The first one is the way to work.
	};
}

// After closing a commute that never got a destination, drop it: it was added and abandoned.
function leaveCommute () {
	const commute = editing();
	if (commute && !commute.placeId) state.draft.commutes.splice(state.commuteIndex, 1);
	state.commuteIndex = null;
	state.search = null;
	state.error = "";
}

// Whoever pairs a mirror is standing at it, so it's in their phone's time zone. Its clock is right from
// then on, even if they never choose a city. If this doesn't reach the cloud, their next answer in the
// guide takes it along.
function givePhonesTimeZone () {
	state.draft.timezone = new Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
	guide.save().catch(() => {});
}

async function answerMoved (moved) {
	const id = state.mirrorId;
	await api.answerMoved(id, moved);
	state.mirrors = state.mirrors.map((mirror) => (mirror.id === id ? { ...mirror, moved_at: null } : mirror));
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
				state.emailSentFor = "signUp";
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

	forgot () {
		state.error = "";
		show("forgot");
	},

	async sendReset () {
		if (!(/^\S+@\S+\.\S+$/).test(state.email.trim())) {
			state.error = "Enter the email you use for Lumina.";
			return render();
		}
		await busy(async () => {
			await api.resetPassword(state.email.trim());
			state.emailSentFor = "reset";
			show("checkEmail");
		});
	},

	async savePassword () {
		if (state.newPassword.length < 8) {
			state.error = "Use a password of at least 8 characters.";
			return render();
		}
		await busy(async () => {
			await api.updatePassword(state.newPassword);
			state.newPassword = "";
			flash("Password changed.");
			await loadMirrors();
		});
	},

	async pair () {
		if (state.code.replace(/[^a-z0-9]/gi, "").length !== 6) {
			state.error = "Enter the six characters the mirror shows.";
			return render();
		}
		await busy(async () => {
			const { id } = await api.pair(state.code);
			saveCode({ code: state.code.toUpperCase().replace(/[^A-Z0-9]/g, ""), used: true });
			guide.begin(id);
			state.linkedCode = "";
			state.code = "";
			await loadMirrors(id);
			if (state.mirrorId === id) givePhonesTimeZone();
		});
	},

	addMirror () {
		if (!discardChanges("Add a mirror without saving your changes to this one?")) return;
		state.error = "";
		state.code = state.linkedCode ? spacedCode(state.linkedCode) : "";
		show("pair");
	},

	skipLinkedCode () {
		setLinkedCodeAside();
		render();
	},

	cancelPair () {
		state.error = "";
		state.code = "";
		setLinkedCodeAside();
		if (current()) show("settings");
		else if (state.mirrors.length === 1) openMirror(state.mirrors[0]);
		else show(state.mirrors.length ? "choose" : "pair");
	},

	choose (element) {
		openMirror(state.mirrors.find((mirror) => mirror.id === element.dataset.id));
	},

	allMirrors () {
		if (!discardChanges("Leave without saving your changes?")) return;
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

	// ----- Outlook -----

	async connectOutlook () {
		if (dirty() && !confirm("Connecting Outlook leaves this page. Leave without saving your changes?")) return;
		state.outlookBusy = true;
		state.outlookError = "";
		render();
		try {
			const url = await api.connectOutlook();
			if (url) return location.assign(url); // Microsoft brings them back here.
			state.outlook = await api.outlook();
			if (state.screen !== "guide") flash("Outlook is connected. Your mirror shows it within a few minutes.");
		} catch (error) {
			state.outlookError = error.message;
		}
		state.outlookBusy = false;
		render();
	},

	async disconnectOutlook () {
		if (!confirm("Disconnect Outlook? Your mirrors stop showing your calendar and mail, and Lumina forgets your Microsoft sign-in.")) return;
		state.outlookBusy = true;
		state.outlookError = "";
		render();
		try {
			await api.disconnectOutlook();
			state.outlook = null;
		} catch (error) {
			state.outlookError = error.message;
		}
		state.outlookBusy = false;
		render();
	},

	// ----- place search, for the weather, home and commutes -----

	openSearch (element) {
		const { target } = element.dataset;
		state.search = state.search?.target === target ? null : { target, query: "", results: [], message: "" };
		render();
		root.querySelector("[data-search]")?.focus();
	},

	pickPlace (element) {
		const place = state.search.results[Number(element.dataset.index)];
		const label = place.detail ? `${place.name}, ${place.detail}` : place.name;
		if (state.search.target === "location") state.draft.location = { name: place.name, lat: place.lat, lon: place.lon, timezone: place.timezone };
		else if (state.search.target === "home") state.draft.home = { label, placeId: place.placeId };
		else Object.assign(editing(), { label, placeId: place.placeId });
		state.search = null;
		render();
		changed();
	},

	removeHome () {
		state.draft.home = null;
		state.search = null;
		render();
	},

	// ----- commutes -----

	addCommute () {
		state.draft.commutes.push(newCommute());
		state.commuteIndex = state.draft.commutes.length - 1;
		state.search = { target: "commute", query: "", results: [], message: "" };
		state.error = "";
		state.settingsScroll = window.scrollY;
		show("commute");
		root.querySelector("[data-search]")?.focus();
	},

	editCommute (element) {
		state.commuteIndex = Number(element.dataset.index);
		state.search = null;
		state.error = "";
		state.settingsScroll = window.scrollY;
		show("commute");
	},

	closeCommute () {
		leaveCommute();
		show("settings", state.settingsScroll);
	},

	deleteCommute () {
		state.draft.commutes.splice(state.commuteIndex, 1);
		state.commuteIndex = null;
		state.search = null;
		show("settings", state.settingsScroll);
	},

	toggleDay (element) {
		const day = Number(element.dataset.day);
		const commute = editing();
		commute.days = commute.days.includes(day) ? commute.days.filter((d) => d !== day) : [...commute.days, day];
		render();
	},

	toggleFirstMeeting () {
		const commute = editing();
		commute.firstMeeting = !commute.firstMeeting;
		render();
	},

	clearArrive () {
		editing().arriveBy = "";
		render();
	},

	// ----- after a move -----

	// The city comes first: the search for the address looks near it.
	moved () {
		state.search = null;
		state.error = "";
		show("moved");
	},

	closeMoved () {
		state.search = null;
		state.error = "";
		show("settings");
	},

	async notMoved () {
		await busy(() => answerMoved(false));
	},

	async saveMoved () {
		const problem = findProblem(state.draft);
		if (problem) return stopAt(problem);
		await busy(async () => {
			if (dirty()) await saveDraft();
			await answerMoved(true);
			state.search = null;
			flash("Saved. Your mirror updates in a few seconds.");
			show("settings");
		});
	},

	// ----- saving and the account -----

	async save () {
		const problem = findProblem(state.draft);
		if (problem) return stopAt(problem);
		await busy(async () => {
			const merged = await saveDraft();
			flash(merged ? "Saved, along with the changes from another phone." : "Saved. Your mirror updates in a few seconds.");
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
		if (!discardChanges("Sign out without saving your changes?")) return;
		await api.signOut();
		setLinkedCodeAside();
		Object.assign(state, { mirrors: [], mirrorId: null, draft: null, saved: "", commuteIndex: null, search: null, outlook: null, outlookError: "", authMode: "signIn", error: "" });
		show("auth");
	}
};

// ---------- place search ----------

let searchTimer = null;
let searchTicket = 0;

// US states by their postal abbreviations, so "Austin, TX" finds Austin, Texas.
const US_STATES = {
	AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
	DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
	IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
	MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
	NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
	NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
	RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
	VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming"
};

async function geocode (name) {
	if (name.length < 2) return [];
	const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=20&language=en&format=json`;
	return (await (await fetch(url)).json()).results ?? [];
}

// Whether a place is in the state, province or country typed after its name.
function placeIn (place, where) {
	const text = where.toLowerCase();
	const state = US_STATES[where.toUpperCase()];
	return (state !== undefined && place.country_code === "US" && place.admin1 === state)
		|| place.country_code?.toLowerCase() === text
		|| [place.admin1, place.country].some((name) => name?.toLowerCase().startsWith(text));
}

// Cities for the weather, from Open-Meteo's free geocoder. It only knows places by name, so for
// "Austin, TX" or "Austin Texas" this looks up Austin and keeps the ones in Texas.
async function findCities (text) {
	try {
		const [typed, ...rest] = text.split(",").map((part) => part.trim());
		let name = typed;
		let where = rest.filter(Boolean).join(" ");
		let places = await geocode(name);
		const space = name.lastIndexOf(" ");
		if (places.length === 0 && !where && space > 0) {
			where = name.slice(space + 1);
			name = name.slice(0, space);
			places = await geocode(name);
		}
		if (where) {
			const there = places.filter((place) => placeIn(place, where));
			if (there.length > 0) places = there;
		}
		return places.slice(0, 6).map((place) => ({
			name: [place.name, place.admin1].filter(Boolean).join(", "),
			detail: place.country ?? "",
			lat: Math.round(place.latitude * 10000) / 10000,
			lon: Math.round(place.longitude * 10000) / 10000,
			timezone: place.timezone
		}));
	} catch {
		throw new Error("Can't search right now. Check your connection.");
	}
}

// Addresses for home and commutes, from Google Maps through Mirror OS Cloud.
async function findAddresses (text) {
	const near = state.draft.location ?? DEFAULT_PLACE;
	const places = await api.places(text, { lat: near.lat, lon: near.lon });
	return places.map((place) => ({ name: place.name, detail: place.address, placeId: place.placeId }));
}

// Suggestions as they type. The ones already showing stay until the next ones come.
function searchPlaces (query) {
	const search = state.search;
	if (!search) return;
	search.query = query;
	clearTimeout(searchTimer);
	const cities = search.target === "location";
	const text = query.trim();
	const ticket = ++searchTicket;
	if (text.length < (cities ? 2 : 3)) {
		search.results = [];
		search.message = "";
		return renderResults();
	}
	if (search.results.length === 0) {
		search.message = "Searching…";
		renderResults();
	}
	// Addresses wait a little longer between keys: each Google Maps search costs money.
	searchTimer = setTimeout(async () => {
		let results = [];
		let message = "";
		try {
			results = cities ? await findCities(text) : await findAddresses(text);
			// Two letters only find places with exactly that name, so keep typing.
			if (results.length === 0 && (text.length >= 3 || !cities)) message = "Nothing matches that.";
		} catch (error) {
			message = error.message;
		}
		// Only show the answer to the latest search, still open.
		if (ticket !== searchTicket || state.search !== search) return;
		search.results = results;
		search.message = message;
		renderResults();
	}, cities ? 150 : 300);
}

function renderResults () {
	const list = root.querySelector("#results");
	if (!list) return;
	list.innerHTML = resultsHtml();
	revealSuggestions();
}

// On a phone the keyboard covers the bottom half of the screen, and the suggestions under the
// search box with it. Scroll them up into what's left, without scrolling the box out of the top.
function revealSuggestions () {
	const box = root.querySelector("[data-search]");
	const list = root.querySelector("#results");
	if (!box || !list || document.activeElement !== box) return;
	const view = window.visualViewport;
	const top = view?.offsetTop ?? 0;
	const bottom = top + (view?.height ?? window.innerHeight);
	const hidden = list.getBoundingClientRect().bottom + 12 - bottom;
	const room = box.getBoundingClientRect().top - top - 12;
	const by = Math.min(hidden, room);
	if (by > 0) window.scrollBy({ top: by, behavior: "smooth" });
}

function resultsHtml () {
	const search = state.search;
	if (search.message) return `<div class="row muted">${escapeHtml(search.message)}</div>`;
	return search.results.map((place, index) => `
		<button class="row place" data-action="pickPlace" data-index="${index}">
			<span class="place-name">${escapeHtml(place.name)}</span><span class="muted place-detail">${escapeHtml(place.detail)}</span>
		</button>`).join("");
}

function searchHtml (placeholder) {
	return `
		<div class="row"><input type="search" class="search" data-search value="${escapeHtml(state.search.query)}" placeholder="${escapeHtml(placeholder)}"
			autocomplete="off" autocorrect="off" aria-label="${escapeHtml(placeholder)}"></div>
		<div id="results">${resultsHtml()}</div>`;
}

// ---------- screens ----------

function segmented (field, options, label, numeric = false) {
	return `<div class="segmented" role="group" aria-label="${escapeHtml(label)}">${options.map(([value, text]) => `
		<button type="button" data-action="set" data-field="${field}" data-value="${value}" ${numeric ? "data-number" : ""}
			aria-pressed="${String(state.draft[field]) === String(value)}">${escapeHtml(text)}</button>`).join("")}
	</div>`;
}

// How long the mirror stays on after they leave: "30 seconds", "a minute" or "5 minutes".
const sleepText = (seconds) => (seconds < 60 ? `${seconds} seconds` : seconds === 60 ? "a minute" : `${Math.round(seconds / 60)} minutes`);

function errorHtml () {
	return state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : "";
}

function demoBanner () {
	return api.demo ? "<div class=\"demo\">Demo · nothing is saved</div>" : "";
}

// For someone who already has a mirror and scanned another one's QR code.
function linkedCodeHtml () {
	if (!state.linkedCode) return "";
	return `
		<div class="group linked">
			<button class="row link-row" data-action="addMirror">Connect the mirror showing ${escapeHtml(spacedCode(state.linkedCode))}</button>
			<button class="row link-row" data-action="skipLinkedCode">Not now</button>
		</div>`;
}

function statusHtml () {
	const { online, lost, text } = status(current());
	return `
		<div id="status">
			<div class="status"><span class="dot ${online ? "on" : ""}"></span>${escapeHtml(text)}</div>
			${lost ? "<p class=\"hint\">Moved it, or changed your Wi-Fi? Plug the mirror in, wait about five minutes, and scan the code it shows. Your settings stay.</p>" : ""}
		</div>`;
}

// The mirror is on a network that isn't its home's: it has moved, or has a new router.
function movedHtml () {
	const asks = Boolean(current()?.moved_at);
	return `
		<div id="moved" data-asks="${asks}">${asks ? `
			<div class="group ask">
				<div class="row stacked"><span class="label">Did your mirror move?</span><span class="muted">It's on a different network. In a new home it needs its new city, for the weather and the clock.</span></div>
				<button class="row link-row" data-action="moved">Yes, it moved</button>
				<button class="row link-row" data-action="notMoved" ${state.busy ? "disabled" : ""}>No, it's the same place</button>
			</div>` : ""}
		</div>`;
}

function locationRow () {
	const open = state.search?.target === "location";
	return `
		<div class="row"><span class="label">Location</span>
			<button class="value-button" data-action="openSearch" data-target="location">${escapeHtml(state.draft.location?.name || DEFAULT_PLACE.name)} <span class="chevron">${open ? "⌃" : "›"}</span></button></div>
			${open ? searchHtml("Search for a city") : ""}`;
}

// Where the mirror's time comes from: its city or, until there is one, the phone that paired it.
function clockHint () {
	const { location, timezone } = state.draft;
	if (location || !timezone) return "The clock follows the city you choose under Weather.";
	const zone = timezone.split("/").at(-1).replaceAll("_", " "); // "America/New_York"
	return `The clock is on ${escapeHtml(zone)} time, like your phone when you connected the mirror. Once you choose a city under Weather, it follows that.`;
}

// Slides up when there's something to save, or something wrong with it.
function saveBar () {
	return `
		<div class="savebar ${dirty() || state.error ? "open" : ""}">
			${errorHtml()}
			<button class="button" data-action="save" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Save changes"}</button>
		</div>`;
}

function outlookHtml () {
	const account = state.outlook;
	const problem = state.outlookError ? `<p class="error" role="alert">${escapeHtml(state.outlookError)}</p>` : "";
	const busyText = (text) => (state.outlookBusy ? "One moment…" : text);
	if (!account) {
		return `
		<div class="group">
			<button class="row link-row" data-action="connectOutlook" ${state.outlookBusy ? "disabled" : ""}>${busyText("Connect Outlook")}</button>
		</div>
		${problem}
		<p class="hint">Shows today's Outlook calendar, and who new mail in your Focused Inbox is from. You sign in with Microsoft: Lumina never sees your password.</p>`;
	}
	const draft = state.draft;
	return `
		<div class="group">
			<div class="row"><span class="label">Account</span><span class="muted place-detail">${escapeHtml(account.email)}</span></div>
			${account.needsReconnect ? `
			<button class="row link-row" data-action="connectOutlook" ${state.outlookBusy ? "disabled" : ""}>${busyText("Reconnect Outlook")}</button>` : `
			<div class="row"><span class="label">Today's agenda</span>
				<button class="switch" role="switch" aria-checked="${draft.outlookAgenda}" aria-label="Today's agenda" data-action="toggle" data-field="outlookAgenda"></button></div>
			<div class="row"><span class="label">New mail</span>
				<button class="switch" role="switch" aria-checked="${draft.outlookMail}" aria-label="New mail" data-action="toggle" data-field="outlookMail"></button></div>`}
			<button class="row link-row danger" data-action="disconnectOutlook" ${state.outlookBusy ? "disabled" : ""}>Disconnect Outlook</button>
		</div>
		${problem}
		<p class="hint">${account.needsReconnect
			? "Microsoft signed Lumina out of Outlook. Connect again to keep it on your mirror."
			: "New mail shows who it's from and the subject, never the message."}</p>`;
}

function calendarHelp () {
	return `
		<details class="hint">
			<summary>Where do I find this link?</summary>
			<p><b>Google Calendar</b>, on a computer: Settings, then your calendar, then "Secret address in iCal format".</p>
			<p><b>Outlook.com</b>: Settings, Calendar, Shared calendars, then publish your calendar and copy the ICS link.</p>
			<p><b>iCloud</b>: in the Calendar app, share the calendar as a public calendar and copy its link.</p>
			<p>Anyone with this link can see your calendar. Lumina keeps it only in your account and on your mirror.</p>
		</details>`;
}

// What a commute's arrival settings do, or what following the first meeting still needs.
function arrivalHint (commute) {
	if (!commute.firstMeeting) return "Optional. The mirror then tells you when to leave.";
	if (!state.outlook) return "To follow your meetings, connect Outlook in the mirror's settings.";
	if (state.outlook.needsReconnect) return "To follow your meetings, reconnect Outlook in the mirror's settings.";
	if (!state.draft.outlookAgenda) return "To follow your meetings, turn on Today's agenda under Outlook in the mirror's settings.";
	return commute.arriveBy
		? "The mirror tells you when to leave for your first meeting or for this time, whichever is sooner."
		: "The mirror tells you when to leave for your first meeting. Add a time for days without one.";
}

function homeRow () {
	const open = state.search?.target === "home";
	const home = state.draft.home;
	return `
		<div class="row"><span class="label">Home</span>
			<button class="value-button" data-action="openSearch" data-target="home">${home ? escapeHtml(shortPlace(home.label)) : "Add"} <span class="chevron">${open ? "⌃" : "›"}</span></button></div>
		${open ? searchHtml("Search for your address") + (home ? "<button class=\"row link-row danger\" data-action=\"removeHome\">Remove home address</button>" : "") : ""}`;
}

// What there is to set about each feature, under its tab in the settings (features.js).
const panels = {
	greeting: () => {
		const draft = state.draft;
		const days = Array.from({ length: 31 }, (_, i) => i + 1);
		return `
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
		<p class="hint">The mirror greets you by name, and wishes you a happy birthday on the day.</p>`;
	},

	weather: () => `
		<h2 class="section-title">Weather</h2>
		<div class="group">
			${locationRow()}
			<div class="row"><span class="label">Units</span>${segmented("units", [["imperial", "°F"], ["metric", "°C"]], "Units")}</div>
		</div>
		<p class="hint">${state.draft.location ? "The clock is set to this city's time zone." : "Choose your mirror's city. The clock follows it too."}</p>`,

	clock: () => `
		<h2 class="section-title">Clock</h2>
		<div class="group">
			<div class="row"><span class="label">Format</span>${segmented("timeFormat", [[12, "12-hour"], [24, "24-hour"]], "Clock format", true)}</div>
		</div>
		<p class="hint">${clockHint()}</p>`,

	calendar: () => `
		<h2 class="section-title">Calendar</h2>
		<div class="group">
			<div class="row"><span class="label">US holidays</span>
				<button class="switch" role="switch" aria-checked="${state.draft.holidays}" aria-label="US holidays" data-action="toggle" data-field="holidays"></button></div>
			<label class="row stacked"><span class="label">Your calendar's private link</span>
				<input type="url" data-field="calendarUrl" value="${escapeHtml(state.draft.calendarUrl)}" placeholder="https://… or webcal://…" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
		</div>
		${calendarHelp()}`,

	outlook: () => `
		<h2 class="section-title">Outlook</h2>
		${outlookHtml()}`,

	commute: () => {
		const draft = state.draft;
		return `
		<h2 class="section-title">Commute</h2>
		<div class="group">
			${homeRow()}
			${draft.commutes.map((commute, index) => `
			<button class="row place" data-action="editCommute" data-index="${index}">
				<span class="place-name">${escapeHtml(commute.name)}</span>
				<span class="muted place-detail">${escapeHtml(daysText(commute.days))} · ${escapeHtml(hoursText(commute.from, commute.until, draft.timeFormat))} <span class="chevron">›</span></span>
			</button>`).join("")}
			${draft.commutes.length < MAX_COMMUTES ? "<button class=\"row link-row\" data-action=\"addCommute\">Add a commute</button>" : ""}
		</div>
		<p class="hint">At those times, the mirror shows the drive from home with today's traffic.</p>`;
	},

	medications: () => medications.section(),

	news: () => `
		<h2 class="section-title">News</h2>
		<div class="group">
			<div class="row"><span class="label">Headlines</span>${segmented("news", NEWS, "News source")}</div>
		</div>
		<p class="hint">The latest headlines, along the bottom of the mirror.</p>`,

	sleep: () => `
		<h2 class="section-title">Sleep</h2>
		<div class="group">
			<div class="row stacked"><span class="label">Sleep after</span>${segmented("sleepAfterSeconds", SLEEP, "Sleep after", true)}</div>
		</div>
		<p class="hint">How long the mirror waits after everyone has left before it goes dark.</p>`,

	wifi: () => `
		<h2 class="section-title">Wi-Fi</h2>
		<div class="group">
			<button class="row place" data-action="openWifi"><span>Change Wi-Fi</span><span class="muted"><span class="chevron">›</span></span></button>
		</div>
		<p class="hint">Switch your mirror to another network, or add the next one before you move.</p>`,

	software: () => `
		<h2 class="section-title">Software</h2>
		<div class="group">
			<div class="row"><span class="label">Get updates early</span>
				<button class="switch" role="switch" aria-checked="${state.draft.earlyUpdates}" aria-label="Get updates early" data-action="toggle" data-field="earlyUpdates"></button></div>
		</div>
		<p class="hint">Your mirror updates itself overnight, or while nobody's around. Turn this on to get each update as soon as it's out, before most mirrors.</p>`
};

const screens = {
	loading: () => "<div class=\"center\"><div class=\"wordmark\">Lumina</div></div>",

	auth: () => {
		const signUp = state.authMode === "signUp";
		return `
		<div class="intro">
			<div class="wordmark">Lumina</div>
			<p class="lead">${state.linkedCode
				? `${signUp ? "Create an account" : "Sign in"} to connect your mirror.`
				: signUp ? "Create an account to set up your mirror." : "Sign in to set up and control your mirror."}</p>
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
		${signUp ? "" : "<p class=\"switch-line\"><button class=\"link\" data-action=\"forgot\">Forgot your password?</button></p>"}
		<p class="switch-line">${signUp ? "Already have an account?" : "New to Lumina?"}
			<button class="link" data-action="switchAuth">${signUp ? "Sign in" : "Create an account"}</button></p>`;
	},

	forgot: () => `
		<div class="intro">
			<h1>Reset your password</h1>
			<p class="lead">We'll email you a link to choose a new one.</p>
		</div>
		<form data-submit="sendReset" novalidate>
			<div class="group">
				<label class="row"><span class="label">Email</span>
					<input type="email" data-auth="email" value="${escapeHtml(state.email)}" autocomplete="email" autocapitalize="off" inputmode="email" placeholder="you@example.com"></label>
			</div>
			${errorHtml()}
			<button class="button" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Sending…" : "Send link"}</button>
		</form>
		<p class="switch-line"><button class="link" data-action="backToSignIn">Back to sign in</button></p>`,

	checkEmail: () => `
		<div class="intro">
			<div class="wordmark">Lumina</div>
			<h1>Check your email</h1>
			<p class="lead">${state.emailSentFor === "reset"
				? `If ${escapeHtml(state.email)} has a Lumina account, we've sent it a link. Open it on this phone to choose a new password.`
				: `We sent a link to ${escapeHtml(state.email)}. Open it to confirm your account, then come back here and sign in.`}</p>
		</div>
		<button class="button" data-action="backToSignIn">Sign in</button>`,

	newPassword: () => `
		<div class="intro">
			<h1>Choose a new password</h1>
			<p class="lead">You'll use it to sign in to Lumina from now on.</p>
		</div>
		<form data-submit="savePassword" novalidate>
			<div class="group">
				<label class="row"><span class="label">New password</span>
					<input type="password" data-auth="newPassword" value="${escapeHtml(state.newPassword)}" autocomplete="new-password" placeholder="8 characters or more"></label>
			</div>
			${errorHtml()}
			<button class="button" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Save password"}</button>
		</form>`,

	pair: () => {
		const linked = Boolean(state.linkedCode);
		return `
		<div class="intro">
			<h1>${linked ? "Connect your mirror" : "Add your mirror"}</h1>
			<p class="lead">${linked
				? "Check that your mirror shows this code, then connect it to your account."
				: "Stand in front of your mirror. Enter the six-character code under its QR code."}</p>
		</div>
		<form data-submit="pair" novalidate>
			<input class="code-input" data-code value="${escapeHtml(state.code)}" maxlength="7" autocomplete="one-time-code"
				autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABC 123" aria-label="Pairing code">
			${errorHtml()}
			<button class="button" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Connecting…" : linked ? "Connect mirror" : "Pair mirror"}</button>
		</form>
		${state.mirrors.length || linked ? "<p class=\"switch-line\"><button class=\"link\" data-action=\"cancelPair\">Cancel</button></p>" : `
		<p class="switch-line"><button class="link" data-action="signOut">Sign out</button></p>`}`;
	},

	choose: () => `
		<div class="intro"><h1>Your mirrors</h1></div>
		${linkedCodeHtml()}
		<div class="group">${state.mirrors.map((mirror) => {
			const { online, text } = status(mirror);
			return `<button class="row place" data-action="choose" data-id="${escapeHtml(mirror.id)}">
				<span>${escapeHtml(mirror.name)}</span><span class="muted"><span class="dot ${online ? "on" : ""}"></span>${escapeHtml(text)}</span></button>`;
		}).join("")}</div>
		<div class="footer">
			<button class="link" data-action="addMirror">Add a mirror</button>
			<button class="link" data-action="signOut">Sign out</button>
		</div>`,

	settings: () => `
		<header class="top">
			${state.mirrors.length > 1 ? "<button class=\"link back\" data-action=\"allMirrors\">‹ Mirrors</button>" : ""}
			<input class="title-input" data-field="name" value="${escapeHtml(state.draft.name)}" maxlength="60" aria-label="Mirror name">
			${statusHtml()}
		</header>
		${movedHtml()}
		${linkedCodeHtml()}

		${styles.section()}

		${features.section()}

		<div class="footer">
			<button class="link" data-action="addMirror">Add another mirror</button>
			<button class="link danger" data-action="remove">Remove this mirror</button>
			<button class="link" data-action="signOut">Sign out</button>
		</div>
		${saveBar()}`,

	moved: () => {
		const { home, commutes, name } = state.draft;
		return `
		<header class="top">
			<button class="link back" data-action="closeMoved">‹ ${escapeHtml(name.trim() || "Mirror")}</button>
			<h1>Your mirror's new home</h1>
		</header>
		<div class="group">
			${locationRow()}
			${home || commutes.length > 0 ? homeRow() : ""}
		</div>
		<p class="hint">The weather and the clock go by the city.${home || commutes.length > 0 ? " Your commutes start from home. If where they go has changed too, change that in the mirror's settings." : ""}</p>
		${errorHtml()}
		<button class="button" data-action="saveMoved" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Save"}</button>`;
	},

	commute: () => {
		const draft = state.draft;
		const commute = editing();
		const open = state.search?.target === "commute";
		return `
		<header class="top">
			<button class="link back" data-action="closeCommute">‹ ${escapeHtml(draft.name.trim() || "Mirror")}</button>
			<input class="title-input" data-commute-field="name" value="${escapeHtml(commute.name)}" maxlength="30" placeholder="Work" aria-label="Commute name">
		</header>

		<h2 class="section-title">Where to</h2>
		<div class="group">
			${draft.home ? "" : homeRow()}
			<div class="row"><span class="label">Destination</span>
				<button class="value-button" data-action="openSearch" data-target="commute">${commute.label ? escapeHtml(shortPlace(commute.label)) : "Choose"} <span class="chevron">${open ? "⌃" : "›"}</span></button></div>
			${open ? searchHtml("Search for an address or a place") : ""}
		</div>
		<p class="hint">${draft.home ? `By car from home, ${escapeHtml(shortPlace(draft.home.label))}.` : "Commutes start from your home address."}</p>

		<h2 class="section-title">When to show it</h2>
		<div class="group">
			<div class="row days" role="group" aria-label="Days">${[0, 1, 2, 3, 4, 5, 6].map((day) => `
				<button class="day" data-action="toggleDay" data-day="${day}" aria-pressed="${commute.days.includes(day)}" aria-label="${DAY_NAMES[day]}">${DAY_NAMES[day][0]}</button>`).join("")}
			</div>
			<label class="row"><span class="label">From</span><input type="time" data-commute-field="from" value="${escapeHtml(commute.from)}"></label>
			<label class="row"><span class="label">Until</span><input type="time" data-commute-field="until" value="${escapeHtml(commute.until)}"></label>
		</div>

		<h2 class="section-title">Arrival</h2>
		<div class="group">
			<div class="row"><span class="label">First Outlook meeting</span>
				<button class="switch" role="switch" aria-checked="${commute.firstMeeting}" aria-label="First Outlook meeting" data-action="toggleFirstMeeting"></button></div>
			<label class="row"><span class="label">Arrive by</span><input type="time" data-commute-field="arriveBy" value="${escapeHtml(commute.arriveBy)}" aria-label="Arrive by (optional)"></label>
		</div>
		<p class="hint">${arrivalHint(commute)}${commute.arriveBy ? " <button class=\"link\" data-action=\"clearArrive\">Clear</button>" : ""}</p>

		<div class="footer">
			<button class="link danger" data-action="deleteCommute">Delete this commute</button>
		</div>
		${saveBar()}`;
	}
};

// The input that had focus, so it can have it back after the screen is redrawn.
function focusKey (element) {
	for (const attribute of ["data-field", "data-commute-field", "data-medication-field", "data-medication-time", "data-auth", "data-wifi"]) {
		const value = element?.getAttribute?.(attribute);
		if (value) return `[${attribute}='${value}']`;
	}
	if (element?.hasAttribute?.("data-search")) return "[data-search]";
	if (element?.hasAttribute?.("data-code")) return "[data-code]";
	return null;
}

function render () {
	const active = document.activeElement;
	const focused = focusKey(active);
	const caret = focused ? [active.selectionStart, active.selectionEnd] : []; // Nulls for an email box.
	root.classList.toggle("guided", state.screen === "guide");
	root.innerHTML = demoBanner() + screens[state.screen]()
		+ (state.notice ? `<div class="toast" role="status">${escapeHtml(state.notice)}</div>` : "");
	if (focused) {
		const input = root.querySelector(focused);
		input?.focus();
		// Keep typing where they were, not at the start.
		if (Number.isInteger(caret[0])) input?.setSelectionRange?.(...caret);
	}
	styles.mount();
	features.mount();
}

// Typing doesn't redraw the screen; it only updates the save bar. The guide saves as they go.
function changed () {
	if (state.error) {
		state.error = "";
		root.querySelector(".savebar .error")?.remove();
	}
	root.querySelector(".savebar")?.classList.toggle("open", dirty());
	if (state.screen === "guide") guide.changed();
}

const guide = createGuide({
	state, actions, root, show, render, busy, dirty, validate, saveDraft, newCommute, leaveCommute,
	escapeHtml, searchHtml, calendarHelp, shortPlace, hoursText, sleepText
});
screens.guide = guide.screen;
const medications = createMedications({ state, actions, root, show, render, changed, saveBar, escapeHtml, clockTime, daysText, dayNames: DAY_NAMES });
screens.medication = medications.screen;
const styles = createStyles({ state, actions, root, show, render, changed, saveBar, escapeHtml });
screens.style = styles.screen;
const features = createFeatures({ state, actions, root, panels, needsAttention: (feature) => feature === "outlook" && state.outlook?.needsReconnect === true });
const wifi = createWifi({ state, actions, root, api, show, render, current, status, flash, escapeHtml });
screens.wifi = wifi.screen;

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

function onInput (event) {
	const target = event.target;
	if (target.dataset.auth) {
		state[target.dataset.auth] = target.value;
	} else if (target.dataset.code !== undefined) {
		state.code = target.value.toUpperCase();
		target.value = state.code;
	} else if (target.hasAttribute("data-search")) {
		searchPlaces(target.value);
	} else if (target.dataset.wifi) {
		wifi.input(target);
	} else if (target.dataset.medicationField || target.dataset.medicationTime) {
		medications.input(target);
	} else if (target.dataset.commuteField && editing()) {
		editing()[target.dataset.commuteField] = target.value;
		changed();
	} else if (target.dataset.field && state.draft) {
		state.draft[target.dataset.field] = target.tagName === "SELECT" ? Number(target.value) : target.value;
		changed();
	}
}

root.addEventListener("input", onInput);
// The keyboard coming up leaves less of the screen for suggestions.
window.visualViewport?.addEventListener("resize", revealSuggestions);
// iOS's date and time pickers sometimes report only a change, not each input.
root.addEventListener("change", (event) => {
	if (event.target.type === "time") onInput(event);
});

// Keep the mirror's online status current without disturbing the form.
setInterval(async () => {
	if (!["settings", "commute", "medication"].includes(state.screen) || state.busy || document.hidden) return;
	try {
		const fresh = (await api.mirrors()).find((mirror) => mirror.id === state.mirrorId);
		if (!fresh) return;
		state.mirrors = state.mirrors.map((mirror) => (mirror.id === fresh.id ? { ...mirror, last_seen_at: fresh.last_seen_at, moved_at: fresh.moved_at } : mirror));
		const line = root.querySelector("#status");
		if (line) line.outerHTML = statusHtml();
		const moved = root.querySelector("#moved");
		if (moved && moved.dataset.asks !== String(Boolean(fresh.moved_at))) moved.outerHTML = movedHtml();
	} catch {
		// Offline for a moment: try again next time.
	}
}, REFRESH_MS);

boot();
