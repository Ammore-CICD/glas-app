/*
 * Putting two people's changes to a mirror's settings together, when both saved from their own
 * phone. Works on the settings form (toDraft in app.js): what the form was to begin with, as it is
 * here, and as it was saved from the other phone. A setting only one of them changed keeps that
 * change. When both changed the same one, it's the one from here: they're saving it now.
 */

const copy = (value) => JSON.parse(JSON.stringify(value));
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// Whether two values are the same, whatever order their parts are in: the database has its own.
function same (a, b) {
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => same(item, b[index]));
	if (!isObject(a) || !isObject(b)) return a === b;
	const keys = Object.keys(a);
	return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
}

// One setting as a whole, like a place: half of one and half of another would be neither.
const pick = (before, here, there) => (same(here, before) ? there : here);

// The style, one widget at a time.
function mergeStyle (before, here, there) {
	if (!isObject(here) || !isObject(there)) return pick(before, here, there);
	const merged = {};
	for (const key of new Set([...Object.keys(there), ...Object.keys(here)])) {
		const value = mergeStyle(before?.[key], here[key], there[key]);
		if (value !== undefined) merged[key] = value;
	}
	return merged;
}

// Commutes go by where they lead, as two phones may have added or removed different ones. Two to
// the same place are told apart by their order.
function byPlace (commutes) {
	const seen = {};
	return new Map(commutes.map((commute) => {
		seen[commute.placeId] = (seen[commute.placeId] ?? 0) + 1;
		return [`${commute.placeId} ${seen[commute.placeId]}`, commute];
	}));
}

function mergeCommutes (before, here, there) {
	if (same(here, before)) return there;
	const [old, ours, theirs] = [before, here, there].map(byPlace);
	const merged = [];
	for (const [place, commute] of ours) {
		if (!old.has(place)) merged.push(commute); // Added here.
		else if (theirs.has(place)) merged.push(pick(old.get(place), commute, theirs.get(place)));
		else if (!same(commute, old.get(place))) merged.push(commute); // Removed there, but changed here.
	}
	for (const [place, commute] of theirs) {
		if (!old.has(place) && !ours.has(place)) merged.push(commute); // Added there.
	}
	return merged;
}

/**
 * @param {object} before the form both started from
 * @param {object} here the form on this phone
 * @param {object} there the form as the other phone saved it
 * @returns {object} the form with both their changes
 */
export function mergeDrafts (before, here, there) {
	const merged = {};
	for (const key of Object.keys(there)) merged[key] = pick(before[key], here[key], there[key]);
	merged.style = mergeStyle(before.style, here.style, there.style);
	merged.commutes = mergeCommutes(before.commutes, here.commutes, there.commutes);

	// A birthday's month and day belong together.
	const birthday = ({ birthdayMonth, birthdayDay }) => ({ birthdayMonth, birthdayDay });
	Object.assign(merged, pick(birthday(before), birthday(here), birthday(there)));
	// Commutes need somewhere to start from, if one of them removed the home the other's use.
	if (merged.commutes.length > 0) merged.home ??= here.home ?? there.home;
	return copy(merged);
}
