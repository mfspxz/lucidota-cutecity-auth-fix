// access-auth.mjs — Cloudflare Access JWT gate for the Cute City admin surfaces.
//
// Canonical implementation. The worker bundle (index.js, region
// "app/access-auth.ts") splices this same code with framework adapters:
// headers() supplies the request headers, redirect() performs the page-gate
// redirect, and process.env supplies the config. Everything security-critical
// (JWT verification, claim checks, allowlist) is byte-identical logic.
//
// Security contract (fail-closed throughout):
// - Identity comes ONLY from a cryptographically verified Cloudflare Access
//   JWT in the Cf-Access-Jwt-Assertion header. No other header is trusted:
//   identity headers without a verified signature are spoofable by anyone
//   who can reach the worker without going through Access.
// - Signature: RS256 verified against the team JWKS at
//   https://<team>.cloudflareaccess.com/cdn-cgi/access/certs (kid-matched).
// - Claims enforced: iss === team origin, aud contains the application AUD
//   tag, exp in the future, nbf not in the future, email present.
// - Missing config (team domain or AUD unset) refuses everyone.
// - Admin admission additionally requires the verified email to appear in
//   the CUTE_CITY_ADMIN_EMAILS allowlist (Zack only in production).

export const ACCESS_JWT_HEADER = "cf-access-jwt-assertion";
export const ACCESS_LOGOUT_PATH = "/cdn-cgi/access/logout";
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

export function normalizeTeamOrigin(teamDomain) {
	if (!teamDomain) return null;
	let value = String(teamDomain).trim();
	if (!value) return null;
	if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
	try {
		const url = new URL(value);
		if (url.protocol !== "https:") return null;
		return url.origin;
	} catch {
		return null;
	}
}

export function accessConfigFromEnv(env) {
	const teamOrigin = normalizeTeamOrigin(env.CF_ACCESS_TEAM_DOMAIN);
	const aud = (env.CF_ACCESS_AUD ?? "").trim();
	if (!teamOrigin || !aud) return null;
	return {
		teamOrigin,
		aud,
		jwksUrl: (env.CF_ACCESS_JWKS_URL ?? "").trim() || `${teamOrigin}/cdn-cgi/access/certs`
	};
}

function decodeBase64Url(value) {
	const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
	const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

function decodeJwtJsonPart(value) {
	return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

let jwksCache = { url: null, keysByKid: null, fetchedAt: 0 };

async function fetchAccessKeys(jwksUrl) {
	const response = await fetch(jwksUrl, { headers: { accept: "application/json" } });
	if (!response.ok) return null;
	const body = await response.json();
	if (!body || !Array.isArray(body.keys)) return null;
	const keysByKid = new Map();
	for (const jwk of body.keys) {
		if (!jwk || jwk.kty !== "RSA" || typeof jwk.kid !== "string") continue;
		try {
			const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
			keysByKid.set(jwk.kid, key);
		} catch {
			// Unusable key material in the set: skip it, never fail open.
		}
	}
	return keysByKid.size > 0 ? keysByKid : null;
}

async function getAccessVerificationKey(jwksUrl, kid, nowMs) {
	const cacheFresh = jwksCache.url === jwksUrl && jwksCache.keysByKid && nowMs - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS;
	if (cacheFresh && jwksCache.keysByKid.has(kid)) return jwksCache.keysByKid.get(kid);
	// Cache miss, stale cache, or unknown kid (Access rotates signing keys
	// roughly every 6 weeks): refetch once, then answer from the fresh set.
	try {
		const keysByKid = await fetchAccessKeys(jwksUrl);
		if (keysByKid) jwksCache = { url: jwksUrl, keysByKid, fetchedAt: nowMs };
	} catch {
		// Network failure: fall through to whatever the cache holds.
	}
	if (jwksCache.url === jwksUrl && jwksCache.keysByKid) return jwksCache.keysByKid.get(kid) ?? null;
	return null;
}

export async function verifyAccessJwt(token, config, nowMs = Date.now()) {
	try {
		if (!token || !config || !config.teamOrigin || !config.aud) return null;
		const parts = String(token).split(".");
		if (parts.length !== 3) return null;
		const header = decodeJwtJsonPart(parts[0]);
		if (!header || header.alg !== "RS256" || typeof header.kid !== "string") return null;
		const payload = decodeJwtJsonPart(parts[1]);
		if (!payload || typeof payload !== "object") return null;
		const jwksUrl = config.jwksUrl || `${config.teamOrigin}/cdn-cgi/access/certs`;
		const key = await getAccessVerificationKey(jwksUrl, header.kid, nowMs);
		if (!key) return null;
		const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
		const signature = decodeBase64Url(parts[2]);
		const valid = await crypto.subtle.verify({ name: "RSASSA-PKCS1-v1_5" }, key, signature, signingInput);
		if (!valid) return null;
		const nowSeconds = Math.floor(nowMs / 1000);
		if (payload.iss !== config.teamOrigin) return null;
		const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
		if (!audiences.includes(config.aud)) return null;
		if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) return null;
		if (typeof payload.nbf === "number" && payload.nbf > nowSeconds) return null;
		if (typeof payload.email !== "string" || !payload.email) return null;
		return payload;
	} catch {
		return null;
	}
}

export function accessUserFromPayload(payload) {
	const email = payload.email;
	const fullName = typeof payload.name === "string" && payload.name ? payload.name : null;
	return {
		displayName: fullName ?? email,
		email,
		fullName
	};
}

export async function getAccessUserFromHeaders(requestHeaders, config) {
	const token = requestHeaders.get(ACCESS_JWT_HEADER);
	if (!token) return null;
	const payload = await verifyAccessJwt(token, config);
	return payload ? accessUserFromPayload(payload) : null;
}

export function isAdminEmail(email, allowlistCsv) {
	if (!email) return false;
	const allowed = new Set((allowlistCsv ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean));
	return allowed.has(String(email).toLowerCase());
}

// Mirror of the worker's requireAdminApi(): the user when admitted, else null.
export async function requireAdminUser(requestHeaders, config, allowlistCsv) {
	const user = await getAccessUserFromHeaders(requestHeaders, config);
	return user && isAdminEmail(user.email, allowlistCsv) ? user : null;
}

export function safeRelativeReturnPath(value) {
	if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
	let url;
	try {
		url = new URL(value, "https://app.local");
	} catch {
		return "/";
	}
	if (url.origin !== "https://app.local") return "/";
	// Never return into the Access edge paths themselves (login/logout loops).
	if (url.pathname.startsWith("/cdn-cgi/")) return "/";
	return `${url.pathname}${url.search}${url.hash}`;
}

export function accessSignInUrl(teamOrigin, host, returnTo) {
	const safeReturnTo = safeRelativeReturnPath(returnTo);
	return `${teamOrigin}/cdn-cgi/access/login/${host}?redirect_url=${encodeURIComponent(safeReturnTo)}`;
}

export function accessSignOutPath() {
	return ACCESS_LOGOUT_PATH;
}
