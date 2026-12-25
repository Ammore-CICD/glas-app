/*
 * The medications the mirror reminds its owner to take: the list in the settings, and a screen to add
 * one or change it. There's no limit on how many, or on how many times a day.
 *
 * Each has an id, so that it stays the same medication when its name, dose or times change, here or on
 * another phone (merge.js). The mirror has no use for the id.
 */
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const USUAL_TIMES = ["08:00", "20:00", "12:00", "16:00"]; // what a new time starts as, in this order
const LONGEST = { name: 60, dose: 40, note: 80 }; // As in modules/cloud/settings.js.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Not crypto.randomUUID: it's missing when the app is opened from a Mac on the same Wi-Fi, over http.
const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * @param {object[]} [saved] the medications in a mirror's settings
 * @returns {object[]} the same for the form, with every field there
 */
export function readMedications (saved) {
	return (Array.isArray(saved) ? saved : []).map((medication, index) => ({
		id: medication.id ?? `medication-${index}`,
		name: medication.name ?? "",
		dose: medication.dose ?? "",
		note: medication.note ?? "",
		days: medication.days ?? EVERY_DAY,
		times: medication.times ?? []
	}));
}

/**
 * @param {object[]} medications the medications in the form
 * @returns {object[]} the same for the mirror's settings, without the fields left empty
 */
export function medicationsToSave (medications) {
	return medications.map(({ id, name, dose, note, days, times }) => {
		const saved = { id, name: name.trim(), days: [...days].sort((a, b) => a - b), times: [...new Set(times)].sort() };
		if (dose.trim()) saved.dose = dose.trim();
		if (note.trim()) saved.note = note.trim();
		return saved;
	});
}

/**
 * @param {object[]} medications the medications in the form
 * @returns {string} what has to be put right before they can be saved, or "" when nothing does
 */
export function medicationProblem (medications) {
	for (const medication of medications) {
		const name = medication.name.trim();
		if (!name) return "Give each medication a name.";
		for (const [field, longest] of Object.entries(LONGEST)) {
			if (medication[field].trim().length > longest) return `Keep ${name.slice(0, LONGEST.name)}'s ${field} under ${longest} characters.`;
		}
		if (medication.times.length === 0) return `Add a time to take ${name}.`;
		if (!medication.times.every((time) => TIME.test(time))) return `Choose each time to take ${name}, or remove the ones you don't need.`;
		if (medication.days.length === 0) return `Choose the days to take ${name}.`;
	}
	return "";
}

/**
 * @param {object} app the parts of app.js this uses
 * @returns {object} the list in the settings, the screen for one medication, and what app.js tells them
 */
export function createMedications (app) {
	const { state, actions, root, escapeHtml, clockTime, daysText, dayNames } = app;
	let openId = null; // the medication being edited

	const editing = () => state.draft?.medications.find(({ id }) => id === openId);
	const remove = (id) => {
		state.draft.medications = state.draft.medications.filter((medication) => medication.id !== id);
	};

	// Leaving without a name: one that was never saved was added and abandoned, so it goes. One that was
	// keeps the name it had, because deleting it has its own button.
	function leave () {
		const medication = editing();
		if (medication && !medication.name.trim()) {
			const before = JSON.parse(state.saved).medications.find(({ id }) => id === openId);
			if (before) medication.name = before.name;
			else remove(openId);
		}
		openId = null;
		state.error = "";
	}

	function open (id) {
		openId = id;
		state.search = null;
		state.error = "";
		app.show("medication");
	}

	function add () {
		const medication = { id: newId(), name: "", dose: "", note: "", days: [...EVERY_DAY], times: [USUAL_TIMES[0]] };
		state.draft.medications.push(medication);
		open(medication.id);
		root.querySelector("[data-medication-field='name']")?.focus();
	}

	Object.assign(actions, {
		addMedication () {
			state.settingsScroll = window.scrollY;
			add();
		},

		// From the screen of one just filled in, for putting in several in a row.
		addAnotherMedication () {
			leave();
			add();
		},

		editMedication (element) {
			state.settingsScroll = window.scrollY;
			open(element.dataset.id);
		},

		closeMedication () {
			leave();
			app.show("settings", state.settingsScroll);
		},

		deleteMedication () {
			remove(openId);
			openId = null;
			state.error = "";
			app.show("settings", state.settingsScroll);
		},

		toggleMedicationDay (element) {
			const day = Number(element.dataset.day);
			const medication = editing();
			medication.days = medication.days.includes(day) ? medication.days.filter((other) => other !== day) : [...medication.days, day].sort((a, b) => a - b);
			app.render();
			app.changed();
		},

		addMedicationTime () {
			const { times } = editing();
			times.push(USUAL_TIMES.find((time) => !times.includes(time)) ?? "");
			app.render();
			app.changed();
			root.querySelector(`[data-medication-time="${times.length - 1}"]`)?.focus();
		},

		removeMedicationTime (element) {
			editing().times.splice(Number(element.dataset.index), 1);
			app.render();
			app.changed();
		}
	});

	// "Weekdays · 8:00 am, 8:00 pm"
	function scheduleText ({ days, times }) {
		const chosen = [...new Set(times.filter(Boolean))].sort().map((time) => clockTime(time, state.draft.timeFormat));
		return [days.length > 0 ? daysText(days) : "No days", chosen.join(", ") || "No times"].join(" · ");
	}

	return {
		// Typing in one of the screen's boxes.
		input (target) {
			const medication = editing();
			if (!medication) return;
			if (target.dataset.medicationField) medication[target.dataset.medicationField] = target.value;
			else medication.times[Number(target.dataset.medicationTime)] = target.value;
			app.changed();
		},

		// After a save: the one that's open may have been deleted on another phone.
		settled () {
			if (openId === null || editing()) return;
			openId = null;
			if (state.screen === "medication") state.screen = "settings";
		},

		section: () => `
		<h2 class="section-title">Medications</h2>
		<div class="group">
			${state.draft.medications.map((medication) => `
			<button class="row tall" data-action="editMedication" data-id="${escapeHtml(medication.id)}">
				<span class="stack"><span class="medication-title">${escapeHtml([medication.name.trim(), medication.dose.trim()].filter(Boolean).join(" "))}</span>
					<span class="muted">${escapeHtml(scheduleText(medication))}</span></span>
				<span class="muted"><span class="chevron">›</span></span>
			</button>`).join("")}
			<button class="row link-row" data-action="addMedication">Add a medication</button>
		</div>
		<p class="hint">The mirror reminds you when it's time to take each one. Anyone standing at the mirror can see them.</p>`,

		screen () {
			const medication = editing();
			const { name, dose, note, days, times } = medication;
			return `
		<header class="top">
			<button class="link back" data-action="closeMedication">‹ ${escapeHtml(state.draft.name.trim() || "Mirror")}</button>
			<input class="title-input" data-medication-field="name" value="${escapeHtml(name)}" maxlength="${LONGEST.name}" placeholder="Medication"
				autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" aria-label="Medication name">
		</header>

		<h2 class="section-title">What to take</h2>
		<div class="group">
			<label class="row"><span class="label">Dose</span>
				<input type="text" data-medication-field="dose" value="${escapeHtml(dose)}" maxlength="${LONGEST.dose}" placeholder="Like 10 mg or 2 tablets" autocomplete="off" autocorrect="off" spellcheck="false"></label>
			<label class="row"><span class="label">Note</span>
				<input type="text" data-medication-field="note" value="${escapeHtml(note)}" maxlength="${LONGEST.note}" placeholder="Like With food" autocomplete="off"></label>
		</div>

		<h2 class="section-title">When to take it</h2>
		<div class="group">
			<div class="row days" role="group" aria-label="Days">${EVERY_DAY.map((day) => `
				<button class="day" data-action="toggleMedicationDay" data-day="${day}" aria-pressed="${days.includes(day)}" aria-label="${dayNames[day]}">${dayNames[day][0]}</button>`).join("")}
			</div>
			${times.map((time, index) => `
			<div class="row"><label class="time-label" for="medication-time-${index}">${times.length > 1 ? `Time ${index + 1}` : "Time"}</label>
				<input type="time" id="medication-time-${index}" data-medication-time="${index}" value="${escapeHtml(time)}">
				${times.length > 1 ? `<button class="remove" data-action="removeMedicationTime" data-index="${index}" aria-label="Remove time ${index + 1}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>` : ""}</div>`).join("")}
			<button class="row link-row" data-action="addMedicationTime">Add a time</button>
		</div>
		<p class="hint">Each dose shows on the mirror from its time, for two hours. The mirror can't tell whether you've taken it.</p>

		<div class="footer">
			<button class="link" data-action="addAnotherMedication">Add another medication</button>
			<button class="link danger" data-action="deleteMedication">Delete this medication</button>
		</div>
		${app.saveBar()}`;
		}
	};
}
