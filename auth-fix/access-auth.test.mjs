// access-auth.test.mjs — node:test suite for the Cloudflare Access JWT gate.
// Run: node --test auth-fix/access-auth.test.mjs   (from ~/workspace/cutecity-auth-fix)
// Generates a real RSA keypair, serves its JWKS from a loopback HTTP server,
// and signs real RS256 JWTs — the verifier under test does genuine WebCrypto
// signature verification against that JWKS, exactly as in production.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
	verifyAccessJwt,
	getAccessUserFromHeaders,
	requireAdminUser,
	isAdminEmail,
	accessSignInUrl,
	safeRelativeReturnPath,
	normalizeTeamOrigin
} from "./access-auth.mjs";

const TEAM_ORIGIN = "https://cutecity.cloudflareaccess.com";
const AUD = "test-aud-tag-0123456789abcdef";
const ADMIN_EMAIL = "maroonedpilot@gmail.com";
const ALLOWLIST = ADMIN_EMAIL;
const KID = "test-key-1";

let server;
let config;
let signKey; // CryptoKey (private) for the "Access" signer
let attackerKey; // CryptoKey (private) for a forger
let jwksJson;

function base64UrlEncode(bytes) {
	const buf = Buffer.from(bytes);
	return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function encodeJson(value) {
	return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
}

async function signJwt(privateKey, payload, header = {}) {
	const head = encodeJson({ alg: "RS256", kid: KID, typ: "JWT", ...header });
	const body = encodeJson(payload);
	const signingInput = new TextEncoder().encode(`${head}.${body}`);
	const signature = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, privateKey, signingInput);
	return `${head}.${body}.${base64UrlEncode(new Uint8Array(signature))}`;
}

function validPayload(overrides = {}) {
	const now = Math.floor(Date.now() / 1000);
	return {
		iss: TEAM_ORIGIN,
		aud: AUD,
		email: ADMIN_EMAIL,
		name: "Zack Cameron",
		iat: now - 60,
		nbf: now - 60,
		exp: now + 3600,
		...overrides
	};
}

function headersWith(token) {
	return new Headers(token ? { "cf-access-jwt-assertion": token } : {});
}

before(async () => {
	const keyPair = await crypto.subtle.generateKey(
		{ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
		true,
		["sign", "verify"]
	);
	signKey = keyPair.privateKey;
	const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
	publicJwk.kid = KID;
	publicJwk.alg = "RS256";
	publicJwk.use = "sig";
	jwksJson = JSON.stringify({ keys: [publicJwk] });

	const attackerPair = await crypto.subtle.generateKey(
		{ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
		true,
		["sign", "verify"]
	);
	attackerKey = attackerPair.privateKey;

	server = http.createServer((req, res) => {
		if (req.url === "/certs") {
			res.writeHead(200, { "content-type": "application/json" });
			res.end(jwksJson);
		} else {
			res.writeHead(404);
			res.end();
		}
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address();
	config = { teamOrigin: TEAM_ORIGIN, aud: AUD, jwksUrl: `http://127.0.0.1:${port}/certs` };
});

after(() => server.close());

test("(a) no JWT header -> refused (user null, admin null)", async () => {
	assert.equal(await getAccessUserFromHeaders(headersWith(null), config), null);
	assert.equal(await requireAdminUser(headersWith(null), config, ALLOWLIST), null);
});

test("(b1) forged signature (attacker key, real kid) -> refused", async () => {
	const token = await signJwt(attackerKey, validPayload());
	assert.equal(await verifyAccessJwt(token, config), null);
	assert.equal(await requireAdminUser(headersWith(token), config, ALLOWLIST), null);
});

test("(b2) valid signature, wrong audience -> refused", async () => {
	const token = await signJwt(signKey, validPayload({ aud: "some-other-app-aud" }));
	assert.equal(await verifyAccessJwt(token, config), null);
});

test("(b3) valid signature, wrong issuer -> refused", async () => {
	const token = await signJwt(signKey, validPayload({ iss: "https://evil.cloudflareaccess.com" }));
	assert.equal(await verifyAccessJwt(token, config), null);
});

test("(b4) expired token -> refused", async () => {
	const now = Math.floor(Date.now() / 1000);
	const token = await signJwt(signKey, validPayload({ iat: now - 7200, nbf: now - 7200, exp: now - 3600 }));
	assert.equal(await verifyAccessJwt(token, config), null);
});

test("(b5) malformed tokens -> refused", async () => {
	assert.equal(await verifyAccessJwt("not-a-jwt", config), null);
	assert.equal(await verifyAccessJwt("a.b", config), null);
	assert.equal(await verifyAccessJwt("", config), null);
	assert.equal(await verifyAccessJwt(null, config), null);
});

test("(b6) missing config (no AUD / no team) -> refused even with a valid token", async () => {
	const token = await signJwt(signKey, validPayload());
	assert.equal(await verifyAccessJwt(token, null), null);
	assert.equal(await verifyAccessJwt(token, { teamOrigin: TEAM_ORIGIN, aud: "", jwksUrl: config.jwksUrl }), null);
});

test("(c) valid JWT + allowlisted email -> admitted", async () => {
	const token = await signJwt(signKey, validPayload());
	const user = await requireAdminUser(headersWith(token), config, ALLOWLIST);
	assert.ok(user);
	assert.equal(user.email, ADMIN_EMAIL);
	assert.equal(user.displayName, "Zack Cameron");
});

test("(c2) allowlist match is case-insensitive on the JWT email", async () => {
	const token = await signJwt(signKey, validPayload({ email: "MaroonedPilot@Gmail.com" }));
	const user = await requireAdminUser(headersWith(token), config, ALLOWLIST);
	assert.ok(user);
});

test("(d) valid JWT + non-allowlisted email -> authenticated but NOT admitted as admin", async () => {
	const token = await signJwt(signKey, validPayload({ email: "someone-else@example.com", name: "Someone Else" }));
	const user = await getAccessUserFromHeaders(headersWith(token), config);
	assert.ok(user);
	assert.equal(user.email, "someone-else@example.com");
	assert.equal(await requireAdminUser(headersWith(token), config, ALLOWLIST), null);
	assert.equal(isAdminEmail("someone-else@example.com", ALLOWLIST), false);
});

test("sign-in URL points at the Access login for this host with a sanitized return path", () => {
	const url = accessSignInUrl(TEAM_ORIGIN, "cutecity.cc", "/admin");
	assert.equal(url, `${TEAM_ORIGIN}/cdn-cgi/access/login/cutecity.cc?redirect_url=%2Fadmin`);
	assert.equal(safeRelativeReturnPath("//evil.example/phish"), "/");
	assert.equal(safeRelativeReturnPath("https://evil.example/phish"), "/");
	assert.equal(safeRelativeReturnPath("/cdn-cgi/access/logout"), "/");
	assert.equal(safeRelativeReturnPath("/admin?tab=mail"), "/admin?tab=mail");
});

test("team origin normalization", () => {
	assert.equal(normalizeTeamOrigin("cutecity.cloudflareaccess.com"), "https://cutecity.cloudflareaccess.com");
	assert.equal(normalizeTeamOrigin("https://cutecity.cloudflareaccess.com/"), "https://cutecity.cloudflareaccess.com");
	assert.equal(normalizeTeamOrigin(""), null);
	assert.equal(normalizeTeamOrigin(undefined), null);
});
