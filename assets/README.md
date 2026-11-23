# Client bundle output goes here

Files in this directory are the vinext client build output (the `/assets/*`
JS/CSS the pages reference). `deploy-assets.py` uploads everything here to
the CUTE_CITY_ASSETS KV namespace under `assets/<filename>` keys, and
`index.js` serves those paths from KV via `fetchPublicAsset`.

As of 2026-11-23 this directory is EMPTY: the original bundle files
(index-DfoRP9W1.js, index-DZobiJYc.css, framework-CXnKph_e.js, and the other
10 manifest assets) exist nowhere in the workspace, Drive, backups, the
Cloudflare version store, or web archives — the app source is unrecovered
(see ~/workspace/cutecity/SHIP-REPORT-2026-10-07.md and
~/workspace/cutecity-production/evidence/CC-ASSET-FIX-2026-11-23.md).
When a rebuilt bundle exists, drop its files here with the exact names the
deployed `__vite_rsc_assets_manifest.js` references (or rebuild + redeploy
the whole worker so HTML and assets agree) and run `deploy-assets.py`.
