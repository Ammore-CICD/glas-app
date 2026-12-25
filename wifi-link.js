/*
 * A conversation with the mirror about its Wi-Fi, through Mirror OS Cloud, which can't read it. The
 * phone and the mirror each make a key pair for it and swap the public halves. What they say goes in
 * boxes that only the other one can open. The mirror has the other end, and the list of what to ask
 * (modules/cloud/wifi-link.js).
 */
const CURVE = { name: "ECDH", namedCurve: "P-256" };
const POLL_MS = 1000;

const utf8 = (text) => new TextEncoder().encode(text);
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
const sleep = (ms) => new Promise((resolve) => {
	setTimeout(resolve, ms);
});

/**
 * What this phone puts in boxes, and how it opens the mirror's.
 * @param {CryptoKeyPair} pair this phone's keys
 * @param {string} mirrorKey the mirror's public key
 * @param {string} link the conversation's id
 * @returns {Promise<{seal: Function, open: Function}>} both, each for a message and its number
 */
async function boxesWith (pair, mirrorKey, link) {
	const { subtle } = crypto;
	const theirs = await subtle.importKey("raw", fromBase64(mirrorKey), CURVE, false, []);
	const secret = await subtle.importKey("raw", await subtle.deriveBits({ name: "ECDH", public: theirs }, pair.privateKey, 256), "HKDF", false, ["deriveKey"]);
	const keyOf = (from, use) => subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: utf8(link), info: utf8(`lumina-wifi:${from}`) }, secret, { name: "AES-GCM", length: 256 }, false, [use]);
	const [mine, its] = await Promise.all([keyOf("phone", "encrypt"), keyOf("mirror", "decrypt")]);
	const how = (iv, number) => ({ name: "AES-GCM", iv, additionalData: utf8(String(number)) });

	return {
		async seal (number, message) {
			const iv = crypto.getRandomValues(new Uint8Array(12));
			const sealed = new Uint8Array(await subtle.encrypt(how(iv, number), mine, utf8(JSON.stringify(message))));
			return toBase64([...iv, ...sealed]);
		},
		async open (number, box) {
			const bytes = fromBase64(box);
			return JSON.parse(new TextDecoder().decode(await subtle.decrypt(how(bytes.subarray(0, 12), number), its, bytes.subarray(12))));
		}
	};
}

/**
 * Starts a conversation with a mirror.
 * @param {(name: string, values: object) => Promise<unknown>} rpc calls one of the cloud's functions
 * @param {string} mirrorId the mirror
 * @param {number} [pollMs] how often to look for its answer
 * @returns {Promise<{answer: Function, ask: Function, close: Function}>} `answer` waits for the mirror's
 *   answer to the last question, or to being called; `ask` asks one and waits for the answer; `close` ends it.
 *   Waiting ends with null when it's closed, and fails when another phone took over or it was left too long.
 */
export async function openWifiLink (rpc, mirrorId, pollMs = POLL_MS) {
	if (!crypto.subtle) throw new Error("Open Lumina at its https:// address to change the Wi-Fi.");
	const pair = await crypto.subtle.generateKey(CURVE, false, ["deriveBits"]);
	const key = toBase64(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
	const link = await rpc("wifi_open", { p_mirror_id: mirrorId, p_key: key });
	let mirrorKey = null;
	let boxes = null;
	let number = 0;
	let closed = false;

	// Nothing to show for it yet, or this phone is offline for a moment: undefined. Ended: null.
	async function look () {
		try {
			return await rpc("wifi_answer", { p_link: link });
		} catch {
			return undefined;
		}
	}

	async function answer () {
		while (!closed) {
			const got = await look();
			if (closed) break;
			if (got === null) throw new Error("This page was open for too long, or another phone opened it.");
			if (got?.box && got.number === number) {
				if (got.key !== mirrorKey) {
					boxes = await boxesWith(pair, got.key, link);
					mirrorKey = got.key;
				}
				return boxes.open(number, got.box);
			}
			await sleep(pollMs);
		}
		return null;
	}

	return {
		answer,
		async ask (question) {
			number += 1;
			await rpc("wifi_ask", { p_link: link, p_number: number, p_box: await boxes.seal(number, question) });
			return answer();
		},
		close () {
			closed = true;
			rpc("wifi_close", { p_link: link }).catch(() => {}); // Then it ends by itself.
		}
	};
}
