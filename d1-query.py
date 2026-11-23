#!/usr/bin/env python3
"""Run D1 SQL against the cutecity database via Cloudflare v4 API.

Usage: d1-query.py '<SQL>' [--params '["a","b"]']
Follows the repo's own credential-surrogate flow (see deploy.py).
"""
import json, sys, urllib.request

sys.path.insert(0, "/opt/hatch/skills/skill-creator/bin")
from dynamic_credentials import (  # noqa: E402
    add_surrogate_to_request, ensure_allowed_url, read_json_response)

API = "https://api.cloudflare.com/client/v4"
HOSTS = ["api.cloudflare.com"]
ACCOUNT = "243aabef9144fd3b8dd334cb19319e75"
D1_ID = "57bcfe89-764c-4a93-b7fb-91f5fe4d8245"

sql = sys.argv[1]
params = json.loads(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[2] == "--params" else []

url = f"{API}/accounts/{ACCOUNT}/d1/database/{D1_ID}/query"
ensure_allowed_url(url, HOSTS)
req = urllib.request.Request(
    url, data=json.dumps({"sql": sql, "params": params}).encode(),
    method="POST", headers={"Content-Type": "application/json"})
add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=HOSTS)
with urllib.request.urlopen(req, timeout=60) as resp:
    r = read_json_response(resp)
if not r.get("success"):
    sys.exit("ERR d1: " + json.dumps(r.get("errors")))
for res in r.get("result", []):
    print(json.dumps(res.get("results", res), indent=1)[:4000])
