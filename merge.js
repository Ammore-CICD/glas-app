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

// Commutes and medications are lists, and two phones may have added or removed different ones. A
// commute goes by where it leads, and a medication by its id. Two with the same key are told apart by
// their order.
function byKey (list, key) {
	const seen = {};
	return new Map(list.map((item) => {
		seen[item[key]] = (seen[item[key]] ?? 0) + 1;
		return [`${item[key]} ${seen[item[key]]}`, item];
	}));
}

function mergeList (before, here, there, key) {
	if (same(here, before)) return there;
	const [old, ours, theirs] = [before, here, there].map((list) => byKey(list, key));
	const merged = [];
	for (const [name, item] of ours) {
		if (!old.has(name)) merged.push(item); // Added here.
		else if (theirs.has(name)) merged.push(pick(old.get(name), item, theirs.get(name)));
		else if (!same(item, old.get(name))) merged.push(item); // Removed there, but changed here.
	}
	for (const [name, item] of theirs) {
		if (!old.has(name) && !ours.has(name)) merged.push(item); // Added there.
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
	merged.commutes = mergeList(before.commutes, here.commutes, there.commutes, "placeId");
	merged.medications = mergeList(before.medications, here.medications, there.medications, "id");

	// A birthday's month and day belong together.
	const birthday = ({ birthdayMonth, birthdayDay }) => ({ birthdayMonth, birthdayDay });
	Object.assign(merged, pick(birthday(before), birthday(here), birthday(there)));
	// Commutes need somewhere to start from, if one of them removed the home the other's use.
	if (merged.commutes.length > 0) merged.home ??= here.home ?? there.home;
	return copy(merged);
}
