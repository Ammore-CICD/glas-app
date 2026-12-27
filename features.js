/*
 * The tabs in the mirror's settings, one for each feature. They sit under the style, with an icon each,
 * and what there is to set about the chosen one shows below them. On a phone they're a row to swipe
 * along, which stays at the top of the screen while the rest scrolls.
 *
 * What each tab holds is in app.js (panels), under the same names as here.
 */
const FEATURES = [
	{ name: "greeting", title: "Greeting", icon: "<path d=\"M12 4c-5 0-8.8 3.1-8.8 7.1 0 2.3 1.2 4.3 3.2 5.6l-.8 3.6 4-2.1c.8.1 1.6.2 2.4.2 5 0 8.8-3.2 8.8-7.3S17 4 12 4z\"/><path d=\"M8.7 11.6c.7 1.4 1.9 2.1 3.3 2.1s2.6-.7 3.3-2.1\"/>" },
	{ name: "weather", title: "Weather", icon: "<path d=\"M8.2 19.5h8.6a3.7 3.7 0 0 0 .5-7.4 5.2 5.2 0 0 0-9.9-1.2 4.3 4.3 0 0 0 .8 8.6z\"/><path d=\"M12.6 5.4a3.8 3.8 0 0 1 6.5 3.5M15.8 1.8v.9M21.4 4.2l-.7.6M22.7 9.4l-.9-.2M10.4 3.8l.6.7\"/>" },
	{ name: "clock", title: "Clock", icon: "<circle cx=\"12\" cy=\"12\" r=\"8.8\"/><path d=\"M12 6.8V12l3.4 2.2\"/>" },
	{ name: "calendar", title: "Calendar", icon: "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15.5\" rx=\"3\"/><path d=\"M3.5 9.8h17M8 2.8V6M16 2.8V6\"/><path class=\"dots\" d=\"M8 13.4h0M12 13.4h0M16 13.4h0M8 16.9h0M12 16.9h0\"/>" },
	{ name: "outlook", title: "Outlook", icon: "<rect x=\"2.8\" y=\"5\" width=\"18.4\" height=\"14\" rx=\"3\"/><path d=\"M3.6 7.2l7 5.4a2.3 2.3 0 0 0 2.8 0l7-5.4\"/>" },
	{ name: "commute", title: "Commute", icon: "<path d=\"M4.8 11l1.5-4.5a2.4 2.4 0 0 1 2.3-1.7h6.8a2.4 2.4 0 0 1 2.3 1.7l1.5 4.5\"/><rect x=\"3.2\" y=\"11\" width=\"17.6\" height=\"6.4\" rx=\"2.2\"/><path d=\"M6 17.6v1.8M18 17.6v1.8\"/><path class=\"dots\" d=\"M7 14.2h0M17 14.2h0\"/>" },
	{ name: "medications", title: "Medications", icon: "<g transform=\"rotate(-45 12 12)\"><rect x=\"2.4\" y=\"7.6\" width=\"19.2\" height=\"8.8\" rx=\"4.4\"/><path d=\"M12 7.6v8.8\"/></g>" },
	{ name: "news", title: "News", icon: "<path d=\"M17 8.5h2.2A1.8 1.8 0 0 1 21 10.3v7.2a2.2 2.2 0 0 1-2.2 2.2H5.6A2.6 2.6 0 0 1 3 17.1V6.3a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11.2a2.2 2.2 0 0 0 1.8 2.2\"/><path d=\"M6.6 8.3h6.8M6.6 12h6.8M6.6 15.7h4\"/>" },
	{ name: "sleep", title: "Sleep", icon: "<path d=\"M20.3 14.3A8.7 8.7 0 0 1 9.7 3.7a8.7 8.7 0 1 0 10.6 10.6z\"/>" },
	{ name: "wifi", title: "Wi-Fi", icon: "<path d=\"M2.6 9.5a13.4 13.4 0 0 1 18.8 0M5.9 12.9a8.7 8.7 0 0 1 12.2 0M9.2 16.2a4 4 0 0 1 5.6 0\"/><path class=\"dots\" d=\"M12 19.2h0\"/>" },
	{ name: "software", title: "Software", icon: "<path d=\"M12 3.5v11M7.8 10.5l4.2 4.1 4.2-4.1\"/><path d=\"M4 15.5v2.3A2.7 2.7 0 0 0 6.7 20.5h10.6a2.7 2.7 0 0 0 2.7-2.7v-2.3\"/>" }
];
const GAP = 12; // between what a tab shows and the edge of the screen

/**
 * @param {object} app the parts of app.js this uses
 * @returns {object} the tabs, and what app.js tells them
 */
export function createFeatures (app) {
	const { state, actions, root, panels, needsAttention } = app;
	let centered = null; // the tab the row was last brought to
	let scrolled = 0; // how far along the row is, to keep it there when the screen is drawn again

	const row = () => root.querySelector("[data-tabs]");
	const panel = () => root.querySelector("#feature");
	const glide = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");

	// Bring the chosen tab to the middle of the row, which also shows the ones after it.
	function center (behavior) {
		const tab = row().querySelector("[aria-selected='true']");
		centered = state.feature;
		row().scrollTo({ left: tab.offsetLeft + tab.offsetWidth / 2 - row().clientWidth / 2, behavior });
	}

	// Scroll so that what the tab holds can be seen: up to its start when that's above, or down when it
	// runs off the bottom, but never past the tabs.
	function reveal () {
		const view = window.visualViewport?.height ?? window.innerHeight;
		const start = panel().getBoundingClientRect().top - row().offsetHeight - parseFloat(getComputedStyle(row()).top);
		const hidden = panel().lastElementChild.getBoundingClientRect().bottom + GAP - view;
		const by = start < 0 ? start : Math.max(0, Math.min(hidden, start));
		if (by !== 0) window.scrollBy({ top: by, behavior: glide() });
	}

	function choose (feature) {
		if (feature === state.feature) return;
		state.feature = feature;
		state.search = null;
		for (const tab of row().children) {
			const chosen = tab.dataset.feature === feature;
			tab.setAttribute("aria-selected", String(chosen));
			tab.tabIndex = chosen ? 0 : -1;
		}
		panel().setAttribute("aria-labelledby", `tab-${feature}`);
		panel().innerHTML = panels[feature]();
	}

	root.addEventListener("scroll", (event) => {
		if (event.target.hasAttribute?.("data-tabs")) scrolled = event.target.scrollLeft;
	}, true); // Scrolling doesn't bubble.

	// Turning the phone sideways shows every tab at once, and turning it back starts the row from the
	// beginning, so bring the chosen one back. A page that's slow to draw can miss both turns, but not that
	// the row lost its place. The keyboard only changes the height, and leaves the row where it is.
	let width = document.documentElement.clientWidth;
	window.addEventListener("resize", () => {
		const turned = document.documentElement.clientWidth !== width;
		width = document.documentElement.clientWidth;
		if (!row()) {
			if (turned) centered = null; // On another screen: mount does it on the way back.
		} else if (turned || (scrolled > 0 && row().scrollLeft === 0)) {
			center("instant");
		}
	});

	// On a keyboard the tabs are one stop, and the arrows go from one to the next.
	root.addEventListener("keydown", (event) => {
		const tab = event.target.closest?.("[data-tabs] [data-feature]");
		if (!tab) return;
		const all = [...tab.parentNode.children];
		const at = all.indexOf(tab);
		const next = { ArrowLeft: all.at(at - 1), ArrowRight: all[(at + 1) % all.length], Home: all[0], End: all.at(-1) }[event.key];
		if (!next) return;
		event.preventDefault();
		choose(next.dataset.feature);
		next.focus({ preventScroll: true });
		center(glide());
		reveal();
	});

	Object.assign(actions, {
		openFeature (element) {
			choose(element.dataset.feature);
			center(glide());
			reveal();
		}
	});

	return {
		reveal,

		// The screen was just drawn: put the row where it was, or at the chosen tab if that changed.
		mount () {
			if (!row()) return;
			if (centered === state.feature) row().scrollLeft = scrolled;
			else center("instant");
		},

		section: () => `
		<div class="tabs" data-tabs role="tablist" aria-label="Features">${FEATURES.map(({ name, title, icon }) => `
			<button type="button" class="tab" role="tab" id="tab-${name}" data-action="openFeature" data-feature="${name}"
				aria-selected="${name === state.feature}" aria-controls="feature" tabindex="${name === state.feature ? 0 : -1}">
				<span class="tab-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${needsAttention(name) ? "<span class=\"tab-alert\" role=\"img\" aria-label=\"Needs attention\"></span>" : ""}</span>
				<span>${title}</span></button>`).join("")}
		</div>
		<div class="feature" id="feature" role="tabpanel" aria-labelledby="tab-${state.feature}">${panels[state.feature]()}</div>`
	};
}
