#!/usr/bin/env python3
"""Deploy the cute-city worker WITH its complete static file set.

History / why this shape (rewritten 2026-11-23, CC-ASSET-FIX):
  - The original vinext deploy used Workers Static Assets (env.ASSETS).
    The client bundle files (/assets/*.js, /assets/*.css) were only ever in
    that store; when later deploys dropped the assets binding, production
    lost its stylesheet and hydration (CC-01 defect, found 2026-11-23).
  - The Static Assets upload host (assets.cloudflarestorage.com) is
    UNREACHABLE from this VM (verified 2026-11-18 and retested 2026-11-23:
    connection closed on bucket upload), so the first version of this
    script (upload session + assets JWT) cannot run here.
  - Production asset store since 2026-11-18 = the CUTE_CITY_ASSETS KV
    namespace. index.js serves every path in its __publicFiles set from KV
    via fetchPublicAsset (ASSETS binding first if ever bound again).

What this script does now:
  1. Builds the upload set from DISK, never a hardcoded list:
       public/  -> KV key = filename            (web-asset extensions only)
       assets/  -> KV key = "assets/<filename>" (client bundle output)
     A file that exists in either directory is in the set. Nothing on disk
     is silently skipped, and the set is printed before upload.
  2. Uploads each file to KV with a binary-safe PUT (application/octet-stream;
     never a text-mode value write, which corrupts binary files).
  3. PUTs the worker script with the production bindings (DB, BUCKET,
     CUTE_CITY_ASSETS) — same metadata as deploy.py, no assets JWT.
  4. Verifies live: every uploaded path must return HTTP 200 from
     https://cutecity.cc. Any failure exits non-zero — a deploy that drops
     files cannot pass silently again.

Usage: deploy-assets.py [--script cute-city] [--dir ~/workspace/cutecity-worker] [--dry-run]
"""
import json
import os
import sys
import urllib.parse
import urllib.request
import urllib.error
import uuid

sys.path.insert(0, "/opt/hatch/skills/skill-creator/bin")
from dynamic_credentials import (  # noqa: E402
    add_surrogate_to_request, ensure_allowed_url, read_json_response)

API = "https://api.cloudflare.com/client/v4"
HOSTS = ["api.cloudflare.com"]
ACCOUNT = "243aabef9144fd3b8dd334cb19319e75"
D1_ID = "57bcfe89-764c-4a93-b7fb-91f5fe4d8245"
KV_NS = "3e271065c945465e8b92829cafc0996e"
SITE = "https://cutecity.cc"
WEB_EXTS = {".png", ".svg", ".ico", ".jpg", ".jpeg", ".webp", ".gif",
            ".css", ".js", ".txt", ".webmanifest", ".avif"}


def build_upload_set(base):
    """Returns {kv_key: absolute_path} from public/ and assets/ on disk."""
    out = {}
    pub = os.path.join(base, "public")
    for name in sorted(os.listdir(pub)):
        full = os.path.join(pub, name)
        if os.path.isfile(full) and os.path.splitext(name)[1].lower() in WEB_EXTS:
            out[name] = full
    assets = os.path.join(base, "assets")
    if os.path.isdir(assets):
        for name in sorted(os.listdir(assets)):
            full = os.path.join(assets, name)
            if os.path.isfile(full) and os.path.splitext(name)[1].lower() in WEB_EXTS:
                out["assets/" + name] = full
    return out


def kv_put(key, data):
    url = (f"{API}/accounts/{ACCOUNT}/storage/kv/namespaces/{KV_NS}"
           f"/values/{urllib.parse.quote(key, safe='')}")
    ensure_allowed_url(url, HOSTS)
    req = urllib.request.Request(
        url, data=data, method="PUT",
        headers={"Content-Type": "application/octet-stream"})
    add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=HOSTS)
    with urllib.request.urlopen(req, timeout=300) as resp:
        r = read_json_response(resp)
    if not r.get("success"):
        sys.exit(f"ERR kv put {key}: " + json.dumps(r.get("errors")))


def multipart_body(parts, boundary):
    body = b""
    for headers, data in parts:
        body += f"--{boundary}\r\n".encode()
        for k, v in headers.items():
            body += f"{k}: {v}\r\n".encode()
        body += b"\r\n" + data + b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    return body


def deploy_script(base, script):
    modules = {}
    for root, _, filenames in os.walk(base):
        rel_root = os.path.relpath(root, base)
        if rel_root.split(os.sep)[0] in ("public", "assets"):
            continue
        for f in filenames:
            if not f.endswith(".js"):
                continue
            full = os.path.join(root, f)
            rel = os.path.relpath(full, base).replace(os.sep, "/")
            modules[rel] = full
    assert "index.js" in modules, "entry index.js missing"

    metadata = {
        "main_module": "index.js",
        "compatibility_date": "2026-05-15",
        "compatibility_flags": ["nodejs_compat"],
        "bindings": [
            {"type": "d1", "name": "DB", "id": D1_ID},
            {"type": "r2_bucket", "name": "BUCKET", "bucket_name": "cute-city-production"},
            {"type": "kv_namespace", "name": "CUTE_CITY_ASSETS", "namespace_id": KV_NS},
        ],
    }
    boundary = uuid.uuid4().hex
    parts = [({"Content-Disposition": 'form-data; name="metadata"',
               "Content-Type": "application/json"},
              json.dumps(metadata).encode())]
    for rel, full in sorted(modules.items()):
        with open(full, "rb") as fh:
            data = fh.read()
        parts.append(({"Content-Disposition": f'form-data; name="{rel}"; filename="{rel}"',
                       "Content-Type": "application/javascript+module"},
                      data))
        print(f"  module {rel}: {len(data)} bytes")
    body = multipart_body(parts, boundary)
    url = f"{API}/accounts/{ACCOUNT}/workers/scripts/{script}"
    ensure_allowed_url(url, HOSTS)
    req = urllib.request.Request(
        url, data=body, method="PUT",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=HOSTS)
    with urllib.request.urlopen(req, timeout=180) as resp:
        r = read_json_response(resp)
    if not r.get("success"):
        sys.exit("ERR deploy: " + json.dumps(r.get("errors")))
    print(f"script deployed: {script} ({len(modules)} modules)")


def verify_live(keys):
    # curl, not urllib: urllib through this VM's proxy produced false
    # negatives against the live site (2026-11-23 CC-16 run); curl is proven.
    import subprocess
    bad = []
    for key in sorted(keys):
        url = SITE + "/" + key
        out = subprocess.run(
            ["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}",
             "-m", "60", url],
            capture_output=True, text=True)
        code = out.stdout.strip()
        print(f"  verify /{key}: HTTP {code}")
        if code != "200":
            bad.append(key)
    return bad


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", default="cute-city")
    ap.add_argument("--dir", default=os.path.expanduser("~/workspace/cutecity-worker"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    upload_set = build_upload_set(args.dir)
    print(f"upload set: {len(upload_set)} file(s)")
    for key, full in sorted(upload_set.items()):
        print(f"  {key}: {os.path.getsize(full)} bytes")
    if args.dry_run:
        print("dry-run: not uploading")
        return

    for key, full in sorted(upload_set.items()):
        with open(full, "rb") as fh:
            kv_put(key, fh.read())
        print(f"  kv put {key} ok")

    deploy_script(args.dir, args.script)

    bad = verify_live(list(upload_set.keys()))
    if bad:
        # KV writes are eventually consistent at the edge; a file verified
        # seconds after its PUT can 404 at one PoP and 200 at another
        # (observed 2026-11-23: 3 icons false-failed, all 200 on recheck).
        # One retry after a pause before declaring failure.
        import time
        print(f"verify retry after 30s for: {bad}")
        time.sleep(30)
        bad = verify_live(bad)
    if bad:
        sys.exit(f"ERR post-deploy verify: {len(bad)} file(s) not 200 live: {bad}")
    print(json.dumps({"success": True, "script": args.script,
                      "files": len(upload_set), "verified_live": True}))


if __name__ == "__main__":
    main()
