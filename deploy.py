#!/usr/bin/env python3
"""Deploy the cutecity worker (multi-module) via Cloudflare v4 API.

Usage: deploy.py [--script cute-city] [--dir ~/workspace/cutecity-worker] [--dry-run]
"""
import json, os, sys, urllib.request, uuid

sys.path.insert(0, "/opt/hatch/skills/skill-creator/bin")
from dynamic_credentials import (  # noqa: E402
    add_surrogate_to_request, ensure_allowed_url, read_json_response)

API = "https://api.cloudflare.com/client/v4"
HOSTS = ["api.cloudflare.com"]
ACCOUNT = "243aabef9144fd3b8dd334cb19319e75"
D1_ID = "57bcfe89-764c-4a93-b7fb-91f5fe4d8245"

def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", default="cute-city")
    ap.add_argument("--dir", default=os.path.expanduser("~/workspace/cutecity-worker"))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    # Collect modules: entry + all relative .js files
    modules = {}
    for root, _, files in os.walk(args.dir):
        for f in files:
            if not f.endswith(".js"):
                continue
            full = os.path.join(root, f)
            rel = os.path.relpath(full, args.dir).replace(os.sep, "/")
            modules[rel] = full
    assert "index.js" in modules, "entry index.js missing"
    print(f"modules: {len(modules)}")

    metadata = {
        "main_module": "index.js",
        "compatibility_date": "2026-05-15",
        "compatibility_flags": ["nodejs_compat"],
        "bindings": [
            {"type": "d1", "name": "DB", "id": D1_ID},
            {"type": "r2_bucket", "name": "BUCKET", "bucket_name": "cute-city-production"},
            # 2026-11-18: KV fallback for public files — Static Assets upload host
            # (assets.cloudflarestorage.com) is unreachable from this VM, so the
            # 11 __publicFiles live in KV and index.js serves them from here.
            {"type": "kv_namespace", "name": "CUTE_CITY_ASSETS", "namespace_id": "3e271065c945465e8b92829cafc0996e"},
        ],
    }

    boundary = uuid.uuid4().hex
    body = b""
    def part(headers, data):
        nonlocal body
        body += f"--{boundary}\r\n".encode()
        for k, v in headers.items():
            body += f"{k}: {v}\r\n".encode()
        body += b"\r\n" + data + b"\r\n"

    part({"Content-Disposition": 'form-data; name="metadata"',
          "Content-Type": "application/json"},
         json.dumps(metadata).encode())
    for rel, full in sorted(modules.items()):
        with open(full, "rb") as fh:
            data = fh.read()
        part({"Content-Disposition": f'form-data; name="{rel}"; filename="{rel}"',
              "Content-Type": "application/javascript+module"},
             data)
        print(f"  {rel}: {len(data)} bytes")
    body += f"--{boundary}--\r\n".encode()

    if args.dry_run:
        print(f"dry-run: {len(body)} byte payload, not uploading")
        return

    url = f"{API}/accounts/{ACCOUNT}/workers/scripts/{args.script}"
    ensure_allowed_url(url, HOSTS)
    req = urllib.request.Request(
        url, data=body, method="PUT",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=HOSTS)
    with urllib.request.urlopen(req, timeout=180) as resp:
        r = read_json_response(resp)
    if not r.get("success"):
        sys.exit("ERR deploy: " + json.dumps(r.get("errors")))
    print(json.dumps({"success": True, "script": args.script}))

if __name__ == "__main__":
    main()
