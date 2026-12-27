# CC-12 auth fix — merge notes for the bundle-rebuild lane

This staging tree is a copy of `~/workspace/cutecity-worker/` with ONE change:
the admin auth in `index.js` no longer depends on the ChatGPT-apps hosting
layer. Nothing else differs (verified by diff: hunks only in the old
`app/chatgpt-auth.ts` region and at its three call sites).

## What changed in index.js
- Region `app/chatgpt-auth.ts` REPLACED by `app/access-auth.ts`: identity comes
  from the Cloudflare Access JWT (`Cf-Access-Jwt-Assertion` header), RS256-
  verified against the team JWKS (`<team>/cdn-cgi/access/certs`, kid-matched,
  10-min cache, refetch on unknown kid), claims enforced (iss, aud, exp, nbf,
  email). Fail-closed: missing env config or any verification failure = no user.
- `lib/admin-auth.ts` region: `requireAdminPage` now calls `requireAccessUser`,
  `requireAdminApi` now calls `getAccessUser`. Semantics unchanged (page:
  redirect-or-404; api: user-or-null → callers return 401). The
  `CUTE_CITY_ADMIN_EMAILS` allowlist and same-origin mutation checks are
  untouched.
- Admin page sign-out link now points at `/cdn-cgi/access/logout` (Access edge
  logout) instead of the dead `/signout-with-chatgpt`.
- Removed entirely: `oai-authenticated-user-*` header trust, the
  `CUTE_CITY_LOCAL_ADMIN_EMAIL` local override, and the reserved-path constants
  `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`.
- Unauthenticated page requests redirect to the Access login URL
  (`https://<team>.cloudflareaccess.com/cdn-cgi/access/login/<host>?redirect_url=…`);
  if Access env config is absent the page gate answers 404 instead of looping.

## Canonical source + tests
- `auth-fix/access-auth.mjs` — the same verifier/gate logic, framework-free.
- `auth-fix/access-auth.test.mjs` — node:test suite, 12/12 pass
  (`node --test auth-fix/access-auth.test.mjs`). Real RSA keypair + loopback
  JWKS + real RS256 signatures: no-JWT refused, forged signature refused,
  wrong aud/iss refused, expired refused, allowlisted admitted,
  non-allowlisted authenticated-but-not-admin.
- If you edit the bundle region, keep the .mjs in sync and re-run the suite.

## Merge procedure (rebuild lane)
1. Take `index.js` from this staging tree (or port the region + 3 call sites
   into your rebuilt bundle if the bundle was regenerated — region markers:
   `//#region app/access-auth.ts`, plus `requireAdminPage`/`requireAdminApi`
   bodies and the `signOutHref: accessSignOutPath()` line in AdminPage).
2. Keep `index.js.bak-pre-auth-fix` out of the deploy set (deploy.py uploads
   every .js in the tree — the pre-existing `index.js.bak-2026-11-23-*` file
   has the same property in production's tree; do not add another).
   NOTE: `auth-fix/*.mjs` files are NOT collected by deploy.py (it takes .js
   only), so this directory is safe to keep alongside.
3. Set the worker env vars (see the receipt's dashboard checklist):
   `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `CUTE_CITY_ADMIN_EMAILS`.
4. Deploy via the normal deploy.py path only AFTER the Access application
   exists in the dashboard (checklist in the CC-12 receipt) — deploying the
   worker first is safe (gate fails closed: /admin 404s, APIs 401), but the
   login only works once Access is in front.
5. Re-sign index.js after merge (the copied `index.js.sig` predates this edit
   and no longer matches).

## Rollback
`index.js.bak-pre-auth-fix` in this tree is the pre-fix bundle (byte copy of
production's current index.js at fix time).
