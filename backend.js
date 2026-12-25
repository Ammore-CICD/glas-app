/*
 * The app's two backends, with the same methods: Mirror OS Cloud (Supabase), and a demo that
 * keeps everything in memory so the app can be tried without an account.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { SUPABASE_KEY, SUPABASE_URL } from "./config.js";
import { openWifiLink } from "./wifi-link.js";

const MIRROR_COLUMNS = "id, name, settings, settings_version, last_seen_at, moved_at";

// Supabase's messages, in plainer words.
const MESSAGES = [
	[/invalid login credentials/i, "That email and password don't match an account."],
	[/email not confirmed/i, "Confirm your email first: open the link we sent you, then sign in."],
	[/already registered/i, "There's already an account with that email. Sign in instead."],
	[/password should be at least/i, "Use a password of at least 8 characters."],
	[/should be different/i, "Choose a password you haven't used for Lumina before."],
	[/only request this after|rate limit|too many requests/i, "Too many tries. Wait a minute, then try again."],
	[/mirrors_settings_check/i, "That's more than one mirror has room for. Remove something, then save again."],
	[/failed to fetch|failed to send|network/i, "Can't reach Lumina. Check your connection and try again."]
];

// Where email links should bring people back to: this app, wherever it's served from.
const appUrl = () => location.origin + location.pathname;

function friendly (error) {
	const message = error?.message ?? String(error);
	const match = MESSAGES.find(([pattern]) => pattern.test(message));
	return new Error(match ? match[1] : message);
}

function check ({ data, error }) {
	if (error) throw friendly(error);
	return data;
}

// A Mirror OS Cloud function's answer, or its error in its own words.
async function invoke (client, name, body) {
	const { data, error } = await client.functions.invoke(name, { body });
	if (error) {
		let message = error.message;
		try {
			message = (await error.context.json()).error || message;
		} catch {
			// Not an answer from the function: keep the client's message.
		}
		throw friendly(new Error(message));
	}
	return data;
}

export function supabaseBackend () {
	// Implicit flow: an email link carries the session itself, so it works even when it opens in
	// Safari rather than in the app on the home screen.
	const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: "implicit", detectSessionInUrl: true } });

	return {
		demo: false,

		async session () {
			const { data } = await client.auth.getSession();
			return data.session;
		},

		async signIn (email, password) {
			check(await client.auth.signInWithPassword({ email, password }));
		},

		async signUp (email, password) {
			const data = check(await client.auth.signUp({
				email,
				password,
				options: { emailRedirectTo: appUrl() }
			}));
			return { needsConfirmation: !data.session };
		},

		async signOut () {
			await client.auth.signOut();
		},

		async resetPassword (email) {
			check(await client.auth.resetPasswordForEmail(email, { redirectTo: appUrl() }));
		},

		async updatePassword (password) {
			check(await client.auth.updateUser({ password }));
		},

		// Address suggestions from Google Maps, through Mirror OS Cloud, which holds the key.
		async places (input, near) {
			return (await invoke(client, "commute", { action: "places", input, near })).places;
		},

		// The connected Outlook account, { email, needsReconnect }, or null.
		async outlook () {
			return check(await client.rpc("outlook_account"));
		},

		// Where to sign in with Microsoft. It comes back to this app when done.
		async connectOutlook () {
			return (await invoke(client, "outlook", { action: "connect", returnTo: appUrl() + location.search })).url;
		},

		// Hand Microsoft's answer to the cloud, with this session, to finish connecting.
		async finishOutlook ({ state, code }) {
			await invoke(client, "outlook", { action: "finish", state, code });
		},

		async disconnectOutlook () {
			check(await client.rpc("disconnect_outlook"));
		},

		async mirrors () {
			return check(await client.from("mirrors").select(MIRROR_COLUMNS).order("created_at"));
		},

		async pair (code) {
			return check(await client.rpc("pair_mirror", { p_code: code }));
		},

		// Saves only if the settings are still the version this phone has. Null if they've changed.
		async save (mirror, name, settings) {
			return check(await client.from("mirrors").update({ name, settings })
				.eq("id", mirror.id).eq("settings_version", mirror.settings_version)
				.select(MIRROR_COLUMNS).maybeSingle());
		},

		// Whether the mirror moved, once it's on a network that isn't its home. See moved_at.
		async answerMoved (id, moved) {
			check(await client.rpc("answer_moved", { p_mirror_id: id, p_moved: moved }));
		},

		// A conversation with the mirror about its Wi-Fi: see wifi-link.js.
		openWifi (id) {
			return openWifiLink(async (name, values) => check(await client.rpc(name, values)), id);
		},

		async unpair (id) {
			check(await client.rpc("unpair_mirror", { p_mirror_id: id }));
		}
	};
}

const DEMO_PLACES = [
	{ placeId: "demo-place-pine", name: "120 Pine Street", address: "Philadelphia, PA, USA" },
	{ placeId: "demo-place-market", name: "1600 Market Street", address: "Philadelphia, PA, USA" },
	{ placeId: "demo-place-station", name: "30th Street Station", address: "Philadelphia, PA, USA" }
];

// The demo's mirror and the networks around it. "Rowhouse Guest" has no internet, "Linden 2" takes no
// password, and every other one takes any.
function demoWifi (pause) {
	const hex = (name) => [...new TextEncoder().encode(name)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
	const around = [["Rowhouse", 82, "wpa"], ["Rowhouse Guest", 71, "open"], ["Café 24", 55, "wpa"], ["Linden 2", 28, "wpa"]]
		.map(([name, signal, kind]) => ({ ssid: hex(name), name, signal, kind }));
	let saved = [{ id: "rowhouse", ssid: hex("Rowhouse"), name: "Rowhouse", on: true }];
	const standing = (result) => ({ ...result, on: saved.find(({ on }) => on).name, cable: false, only24: true, networks: around, saved: saved.map((network) => ({ ...network })) });
	const add = (name) => {
		const network = { id: `demo-${Date.now()}`, ssid: hex(name), name, on: false };
		saved = [...saved.filter((other) => other.name !== name), network];
		return network;
	};
	const does = {
		look: () => ({}),
		save: ({ name }) => add(name) && { result: "saved" },
		forget ({ id }) {
			saved = saved.filter((network) => network.id !== id);
			return { result: "forgotten" };
		},
		join ({ id, ssid }) {
			const { name } = [...saved, ...around].find((network) => (id ? network.id === id : network.ssid === ssid));
			if (name === "Rowhouse Guest") return { result: "noInternet", back: true };
			if (name === "Linden 2") return { result: "password", back: true };
			const network = saved.find((other) => other.id === id) ?? add(name);
			saved = saved.map((other) => ({ ...other, on: other.id === network.id }));
			return { result: "joined" };
		}
	};
	return () => ({
		async answer () {
			await pause(1500);
			return standing();
		},
		async ask (question) {
			await pause(question.do === "join" ? 3000 : 900);
			return standing(does[question.do](question));
		},
		close () {}
	});
}

export function demoBackend () {
	const pause = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));
	const copy = (value) => JSON.parse(JSON.stringify(value));
	let signedIn = false;
	let mirrors = [];
	let outlook = null;
	const openWifi = demoWifi(pause);

	return {
		demo: true,

		async session () {
			return signedIn ? { user: { email: "you@example.com" } } : null;
		},

		async signIn () {
			await pause();
			signedIn = true;
		},

		async signUp () {
			await pause();
			return { needsConfirmation: true };
		},

		async signOut () {
			signedIn = false;
		},

		async resetPassword () {
			await pause();
		},

		async updatePassword () {
			await pause();
		},

		async places (input) {
			await pause(200);
			const words = input.toLowerCase().split(/\s+/).filter(Boolean);
			const matches = DEMO_PLACES.filter((place) => words.some((word) => `${place.name} ${place.address}`.toLowerCase().includes(word)));
			return matches.length ? matches : DEMO_PLACES;
		},

		async mirrors () {
			await pause(150);
			for (const mirror of mirrors) mirror.last_seen_at = new Date().toISOString();
			return copy(mirrors);
		},

		async outlook () {
			return copy(outlook);
		},

		// No Microsoft sign-in in the demo: it connects straight away.
		async connectOutlook () {
			await pause(600);
			outlook = { email: "you@outlook.com", needsReconnect: false };
			return null;
		},

		async finishOutlook () {
			await pause();
		},

		async disconnectOutlook () {
			await pause();
			outlook = null;
		},

		// Any six letters or digits pair in the demo.
		async pair (code) {
			await pause();
			if (code.replace(/[^a-z0-9]/gi, "").length !== 6) {
				throw new Error("No mirror is showing that code. Check the code on the mirror and try again.");
			}
			const mirror = { id: `demo-${Date.now()}`, name: "Mirror", settings: {}, settings_version: 1, last_seen_at: new Date().toISOString(), moved_at: null };
			if (new URLSearchParams(location.search).has("moved")) mirror.moved_at = mirror.last_seen_at;
			mirrors.push(mirror);
			return { id: mirror.id, name: mirror.name };
		},

		async save ({ id }, name, settings) {
			await pause();
			const mirror = mirrors.find((candidate) => candidate.id === id);
			Object.assign(mirror, { name, settings: copy(settings), settings_version: mirror.settings_version + 1, last_seen_at: new Date().toISOString() });
			return copy(mirror);
		},

		async answerMoved (id) {
			await pause();
			mirrors.find((mirror) => mirror.id === id).moved_at = null;
		},

		async openWifi () {
			return openWifi();
		},

		async unpair (id) {
			await pause();
			mirrors = mirrors.filter((mirror) => mirror.id !== id);
		}
	};
}
