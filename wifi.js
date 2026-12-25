/*
 * The mirror's Wi-Fi: which network it's on, switching it to another one around it, and saving one for
 * later, before a move. The mirror has to be online for this. When it isn't, it shows a code of its
 * own to scan, and this says so.
 *
 * What to ask the mirror, and what it answers, is in modules/cloud/wifi-link.js.
 */
const SLOW_MS = { looking: 25000, switching: 4 * 60000 }; // then it says what may be wrong
const WEAK = 35; // out of 100
const MAX_NAME_BYTES = 32;
const MIN_PASSWORD = 8;

/**
 * @param {object} app the parts of app.js this uses
 * @returns {{screen: Function, input: Function}} the screen, and what app.js tells it
 */
export function createWifi (app) {
	const { state, actions, root, api, show, render, current, status, flash, escapeHtml } = app;
	let wifi = null; // what the open page knows, or null

	const blank = () => ({
		phase: "looking", // looking, ready, switching, offline, noWifi or ended
		slow: false,
		link: null, // the conversation with the mirror
		has: null, // how things stood in its last answer
		target: "", // the network it's switching to
		pick: null, // the network whose row is open
		wrong: [], // saved networks whose password turned out to be wrong, so it asks for it again
		adding: false, // whether the form for another network is open
		name: "",
		password: "",
		hidden: false,
		visible: false, // whether the password shows
		busy: false,
		message: "" // what went wrong
	});

	// ---------- talking to the mirror ----------

	function enter (phase) {
		clearTimeout(wifi.timer);
		Object.assign(wifi, { phase, slow: false });
		const page = wifi;
		if (SLOW_MS[phase]) {
			wifi.timer = setTimeout(() => {
				if (page !== wifi) return;
				wifi.slow = true;
				render();
			}, SLOW_MS[phase]);
		}
		render();
	}

	function end () {
		clearTimeout(wifi?.timer);
		wifi?.link?.close();
		wifi = null;
	}

	async function begin () {
		end();
		wifi = blank();
		const page = wifi;
		show("wifi");
		enter("looking");
		try {
			const mirror = (await api.mirrors()).find(({ id }) => id === state.mirrorId);
			if (page !== wifi) return;
			if (!status(mirror).online) return enter("offline");
			const link = await api.openWifi(mirror.id);
			if (page !== wifi) return link.close();
			wifi.link = link;
			take(page, await link.answer());
		} catch (error) {
			fail(page, error);
		}
	}

	function fail (page, error) {
		if (page !== wifi) return;
		wifi.message = error.message;
		enter("ended");
	}

	// The mirror's answer, unless they've left the page meanwhile.
	function take (page, has) {
		if (page !== wifi || !has) return;
		wifi.busy = false;
		if (has.error) return enter("noWifi");
		wifi.has = has;
		if (has.lost) wifi.message = "Your mirror started again before it got to that. See how it stands below.";
		enter("ready");
	}

	async function ask (question, phase = null) {
		const page = wifi;
		wifi.busy = true;
		wifi.message = "";
		if (phase) enter(phase);
		else render();
		try {
			const has = await wifi.link.ask(question);
			take(page, has);
			return page === wifi ? has : null;
		} catch (error) {
			fail(page, error);
			return null;
		}
	}

	function problem (name, { result, on }) {
		const words = {
			password: `${name} didn't take that password.`,
			notFound: `Your mirror can't find ${name} any more.`,
			noInternet: `${name} has no internet right now.`
		};
		return `${words[result] ?? `Your mirror couldn't join ${name}.`}${on ? ` It's back on ${on}.` : ""}`;
	}

	// A network the mirror has a password for, as far as anyone knows a right one.
	const knownNetwork = (ssid) => (wifi.wrong.includes(ssid) ? undefined : wifi.has.saved.find((network) => network.ssid === ssid));

	const closeForms = () => Object.assign(wifi, { pick: null, adding: false, name: "", password: "", hidden: false, visible: false });
	const say = (message) => {
		wifi.message = message;
		render();
	};

	// ---------- what they tap ----------

	Object.assign(actions, {
		async openWifi () {
			state.settingsScroll = window.scrollY;
			state.error = "";
			await begin();
		},

		closeWifi () {
			end();
			show("settings", state.settingsScroll);
		},

		retryWifi: begin,

		async lookForWifi () {
			await ask({ do: "look" }, "looking");
		},

		pickWifi (element) {
			const { ssid } = element.dataset;
			const open = wifi.pick === ssid;
			closeForms();
			wifi.pick = open ? null : ssid;
			say("");
			root.querySelector("[data-wifi='password']")?.focus();
		},

		addWifi () {
			const open = wifi.adding;
			closeForms();
			wifi.adding = !open;
			say("");
			root.querySelector("[data-wifi='name']")?.focus();
		},

		toggleWifi (element) {
			const { field } = element.dataset;
			wifi[field] = !wifi[field];
			render();
		},

		async joinWifi () {
			const network = wifi.has.networks.find(({ ssid }) => ssid === wifi.pick);
			const known = knownNetwork(wifi.pick);
			const { password } = wifi;
			if (!known && network.kind === "wpa" && password.length < MIN_PASSWORD) return say(`Wi-Fi passwords have at least ${MIN_PASSWORD} characters.`);
			if (!known && network.kind !== "open" && !password) return say("Enter the network's password.");

			wifi.target = network.name;
			const has = await ask({ do: "join", ...known ? { id: known.id } : { ssid: network.ssid, password } }, "switching");
			if (!has || has.lost || has.error) return;
			if (has.result === "joined") {
				closeForms();
				wifi.wrong = wifi.wrong.filter((ssid) => ssid !== network.ssid);
				flash(`Your mirror is on ${network.name}.`);
				render();
			} else {
				if (known && has.result === "password") wifi.wrong.push(network.ssid);
				say(problem(network.name, has)); // The form is still there, with what they typed.
			}
		},

		async saveWifi () {
			const { name, password, hidden } = wifi;
			if (!name) return say("Enter the network's name.");
			if (new TextEncoder().encode(name).length > MAX_NAME_BYTES) return say("That's too long for a Wi-Fi network's name. Check it.");
			if (password && password.length < MIN_PASSWORD) return say(`Wi-Fi passwords have at least ${MIN_PASSWORD} characters.`);
			const seen = wifi.has.networks.find((network) => network.name === name);
			if (seen && seen.kind !== "open" && !password) return say(`${name} needs a password.`);

			const has = await ask({ do: "save", name, password, hidden });
			if (!has || has.lost || has.error) return;
			if (has.result !== "saved") return say("Your mirror couldn't save that. Check the name and the password.");
			closeForms();
			flash(`Saved. Your mirror joins ${name} when it's in range.`);
			render();
		},

		async forgetWifi (element) {
			const { id, name } = wifi.has.saved.find((network) => network.id === element.dataset.id);
			if (!confirm(`Forget ${name}? Your mirror won't join it by itself any more.`)) return;
			const has = await ask({ do: "forget", id });
			if (has && !has.lost && has.result !== "forgotten") say(`Your mirror couldn't forget ${name}.`);
		}
	});

	// ---------- the screen ----------

	const messageHtml = () => (wifi.message ? `<p class="error" role="alert">${escapeHtml(wifi.message)}</p>` : "");

	const passwordRow = (placeholder) => `
		<div class="row"><label class="label" for="wifi-password">Password</label>
			<input id="wifi-password" type="${wifi.visible ? "text" : "password"}" data-wifi="password" value="${escapeHtml(wifi.password)}" maxlength="64" placeholder="${placeholder}"
				autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
			<button type="button" class="link" data-action="toggleWifi" data-field="visible" aria-label="${wifi.visible ? "Hide" : "Show"} password">${wifi.visible ? "Hide" : "Show"}</button></div>`;

	function networkHtml ({ ssid, name, kind, signal }) {
		const known = Boolean(knownNetwork(ssid));
		const open = wifi.pick === ssid;
		const details = [signal < WEAK && "Weak", known ? "Saved" : kind === "open" && "No password"].filter(Boolean).join(" · ");
		return `
			<button class="row place" data-action="pickWifi" data-ssid="${escapeHtml(ssid)}" aria-expanded="${open}">
				<span class="place-name">${escapeHtml(name)}</span><span class="muted place-detail">${details} <span class="chevron">${open ? "⌃" : "›"}</span></span>
			</button>
			${open ? `
			<form class="under" data-submit="joinWifi" novalidate>
				${known || kind === "open" ? "" : passwordRow("Required")}
				<button class="row link-row" type="submit">Switch to ${escapeHtml(name)}</button>
			</form>` : ""}`;
	}

	function laterHtml () {
		const { saved, only24 } = wifi.has;
		return `
		<h2 class="section-title">Saved for later</h2>
		<div class="group">
			${saved.filter(({ on }) => !on).map(({ id, name }) => `
			<div class="row"><span class="place-name">${escapeHtml(name)}</span>
				<button class="link" data-action="forgetWifi" data-id="${escapeHtml(id)}" aria-label="Forget ${escapeHtml(name)}" ${wifi.busy ? "disabled" : ""}>Forget</button></div>`).join("")}
			<button class="row link-row" data-action="addWifi" aria-expanded="${wifi.adding}">Add a network</button>
			${wifi.adding ? `
			<form class="under" data-submit="saveWifi" novalidate>
				<label class="row"><span class="label">Name</span>
					<input type="text" data-wifi="name" value="${escapeHtml(wifi.name)}" maxlength="32" placeholder="Exactly as it's written" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
				${passwordRow("None")}
				<div class="row"><span class="label">Hidden network</span>
					<button type="button" class="switch" role="switch" aria-checked="${wifi.hidden}" aria-label="Hidden network" data-action="toggleWifi" data-field="hidden"></button></div>
				<button class="row link-row" type="submit" ${wifi.busy ? "disabled" : ""}>${wifi.busy ? "Saving…" : "Save for later"}</button>
			</form>` : ""}
		</div>
		${wifi.adding ? messageHtml() : ""}
		<p class="hint">Moving, or getting a new router? Add its Wi-Fi now, and your mirror joins it when it's in range.${only24 ? " It has to be a 2.4 GHz network." : ""} If the password isn't right, the mirror shows a code to scan instead.</p>`;
	}

	const phases = {
		looking: () => `
			<p class="lead" role="status">Asking your mirror what's around it…</p>
			${wifi.slow ? "<p class=\"hint\">It's taking a while. Your mirror may need its next update before it can do this. Updates come overnight.</p>" : ""}`,

		switching: () => `
			<p class="lead" role="status">Switching to ${escapeHtml(wifi.target)}…</p>
			<p class="hint">This can take two minutes, and the mirror goes offline in between.${wifi.has.on ? ` If it doesn't work out, your mirror goes back to ${escapeHtml(wifi.has.on)}.` : ""}</p>
			${wifi.slow ? "<p class=\"hint\">Your mirror hasn't come back yet. If it can't get on any Wi-Fi, it shows a code within about ten minutes. Scan that with your phone's camera.</p>" : ""}`,

		offline: () => `
			<p class="lead">Your mirror is offline, so it can't take a change from here.</p>
			<p class="hint">Plug it in and wait about five minutes. If it can't find its Wi-Fi, it shows a code: scan that with your phone's camera, and choose the new network there.</p>
			<button class="button" data-action="retryWifi">Try again</button>`,

		noWifi: () => "<p class=\"lead\">This mirror doesn't have Wi-Fi to change.</p>",

		ended: () => `
			${messageHtml()}
			<button class="button" data-action="retryWifi">Try again</button>`,

		ready: () => {
			const { on, cable, networks, only24 } = wifi.has;
			const others = networks.filter(({ name }) => name !== on);
			return `
			<h2 class="section-title">Connected to</h2>
			<div class="group">
				${cable ? "<div class=\"row\"><span>A network cable</span><span class=\"done\">Connected</span></div>" : ""}
				${on ? `<div class="row"><span class="place-name">${escapeHtml(on)}</span><span class="done">Connected</span></div>` : ""}
			</div>

			<h2 class="section-title">Around your mirror</h2>
			<div class="group">
				${others.map(networkHtml).join("") || "<div class=\"row muted\">No other networks.</div>"}
			</div>
			${wifi.adding ? "" : messageHtml()}
			<p class="hint">${only24 ? "Your mirror sees only 2.4 GHz networks. " : ""}<button class="link" data-action="lookForWifi">Look again</button></p>
			${laterHtml()}
			<p class="hint">Passwords are locked on this phone, and only your mirror can open them.</p>`;
		}
	};

	return {
		screen: () => `
			<header class="top">
				<button class="link back" data-action="closeWifi">‹ ${escapeHtml(current()?.name ?? "Mirror")}</button>
				<h1>Wi-Fi</h1>
			</header>
			${wifi ? phases[wifi.phase]() : ""}`,

		// Typing doesn't redraw the screen.
		input (target) {
			wifi[target.dataset.wifi] = target.value;
		}
	};
}
