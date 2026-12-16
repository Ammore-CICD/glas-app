/*
 * The app's two backends, with the same methods: Mirror OS Cloud (Supabase), and a demo that
 * keeps everything in memory so the app can be tried without an account.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";
import { SUPABASE_KEY, SUPABASE_URL } from "./config.js";

const MIRROR_COLUMNS = "id, name, settings, settings_version, last_seen_at";

// Supabase's messages, in plainer words.
const MESSAGES = [
	[/invalid login credentials/i, "That email and password don't match an account."],
	[/email not confirmed/i, "Confirm your email first: open the link we sent you, then sign in."],
	[/already registered/i, "There's already an account with that email. Sign in instead."],
	[/password should be at least/i, "Use a password of at least 8 characters."],
	[/rate limit|too many requests/i, "Too many tries. Wait a minute, then try again."],
	[/failed to fetch|network/i, "Can't reach Glas. Check your connection and try again."]
];

function friendly (error) {
	const message = error?.message ?? String(error);
	const match = MESSAGES.find(([pattern]) => pattern.test(message));
	return new Error(match ? match[1] : message);
}

function check ({ data, error }) {
	if (error) throw friendly(error);
	return data;
}

export function supabaseBackend () {
	const client = createClient(SUPABASE_URL, SUPABASE_KEY);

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
				options: { emailRedirectTo: location.origin + location.pathname }
			}));
			return { needsConfirmation: !data.session };
		},

		async signOut () {
			await client.auth.signOut();
		},

		async mirrors () {
			return check(await client.from("mirrors").select(MIRROR_COLUMNS).order("created_at"));
		},

		async pair (code) {
			return check(await client.rpc("pair_mirror", { p_code: code }));
		},

		async save (id, name, settings) {
			return check(await client.from("mirrors").update({ name, settings }).eq("id", id).select(MIRROR_COLUMNS).single());
		},

		async unpair (id) {
			check(await client.rpc("unpair_mirror", { p_mirror_id: id }));
		}
	};
}

export function demoBackend () {
	const pause = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));
	const copy = (value) => JSON.parse(JSON.stringify(value));
	let signedIn = false;
	let mirrors = [];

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

		async mirrors () {
			await pause(150);
			return copy(mirrors);
		},

		// Any six letters or digits pair in the demo.
		async pair (code) {
			await pause();
			if (code.replace(/[^a-z0-9]/gi, "").length !== 6) {
				throw new Error("No mirror is showing that code. Check the code on the mirror and try again.");
			}
			const mirror = { id: `demo-${Date.now()}`, name: "Mirror", settings: {}, settings_version: 1, last_seen_at: new Date().toISOString() };
			mirrors.push(mirror);
			return { id: mirror.id, name: mirror.name };
		},

		async save (id, name, settings) {
			await pause();
			const mirror = mirrors.find((candidate) => candidate.id === id);
			Object.assign(mirror, { name, settings: copy(settings), settings_version: mirror.settings_version + 1, last_seen_at: new Date().toISOString() });
			return copy(mirror);
		},

		async unpair (id) {
			await pause();
			mirrors = mirrors.filter((mirror) => mirror.id !== id);
		}
	};
}
