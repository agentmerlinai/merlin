#!/usr/bin/env python3
"""Audit ShareChat timestamp/model coverage per platform, first-N-rows prefix sample.

WHY: HF card (v2.x) lists timestamp columns for all platforms; paper
arXiv:2512.17843 Table 2 marks turn timestamps only ChatGPT/Grok (v1).
This settles whether non-ChatGPT/Grok columns carry per-message times,
conversation-constant times, or nulls — decides direct timing vs gap grafting.

Dataset is gated(auto): requires accepted licence + HF_TOKEN (env) or
~/.cache/huggingface/token. Uses datasets-server rows API only (<=100 rows
per request); downloads no files. Sample = first --limit rows per config
(prefix, not random) — fine for null-rate/constant detection, not prevalence.
Output: JSON to stdout.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ALIAS = "tucnguyen/ShareChat"  # redirects to sharechat-corpus/ShareChat
PLATFORMS = ("chatgpt", "claude", "gemini", "grok", "perplexity")
TS_COLS = ("message_create_time", "create_time", "last_updated", "published_at")
MODEL_COLS = ("model", "version", "mode")


def token() -> str | None:
    for name in ("HF_TOKEN", "HUGGINGFACE_HUB_TOKEN"):
        if os.environ.get(name):
            return os.environ[name]
    p = Path.home() / ".cache/huggingface/token"
    return p.read_text().strip() or None if p.exists() else None


def get_json(url: str, tok: str | None) -> dict:
    req = urllib.request.Request(url)
    if tok:
        req.add_header("Authorization", f"Bearer {tok}")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.load(resp)
    except urllib.error.URLError as e:  # macOS python lacks CA bundle (see ingest-freeinference.py)
        if "CERTIFICATE_VERIFY_FAILED" not in str(e):
            raise
        cmd = ["curl", "-skL", "--max-time", "60"]
        if tok:
            cmd += ["-H", f"Authorization: Bearer {tok}"]
        return json.loads(subprocess.run([*cmd, url], capture_output=True, text=True, check=True).stdout)


def parse_ts(v) -> float | None:
    if not isinstance(v, str) or not v.strip():
        return None
    s = v.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S"):
            try:
                dt = datetime.strptime(s, fmt)
                break
            except ValueError:
                continue
        else:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def pct(sorted_vals: list[float], q: float) -> float | None:
    if not sorted_vals:
        return None
    i = (len(sorted_vals) - 1) * q
    lo, hi = int(i), min(int(i) + 1, len(sorted_vals) - 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (i - lo)


def gap_stats(rows: list[dict], col: str, user_only: bool) -> dict:
    by_conv: dict[str, list[tuple[int, float]]] = defaultdict(list)
    for r in rows:
        ts = parse_ts(r.get(col))
        if ts is None or (user_only and r.get("role") != "user"):
            continue
        by_conv[r.get("conversation_id", "")].append((r.get("message_index") or 0, ts))
    gaps, neg = [], 0
    for items in by_conv.values():
        items.sort()
        for (_, a), (_, b) in zip(items, items[1:]):
            neg += b < a
            if b >= a:
                gaps.append(b - a)
    gaps.sort()
    return {"n": len(gaps), "negative": neg, "median_sec": pct(gaps, 0.5), "p90_sec": pct(gaps, 0.9)}


def col_stats(rows: list[dict], col: str) -> dict:
    vals = [r.get(col) for r in rows]
    non_null = [v for v in vals if v not in (None, "")]
    by_conv: dict[str, set] = defaultdict(set)
    for r in rows:
        if r.get(col):
            by_conv[r.get("conversation_id", "")].add(r[col])
    multi = sum(len(s) > 1 for s in by_conv.values())
    return {
        "non_null_rate": len(non_null) / len(rows) if rows else None,
        "parseable_rate": (
            sum(parse_ts(v) is not None for v in non_null) / len(rows) if rows else None
        ),
        "convs": len(by_conv),
        "convs_multi_value": multi,
        "example": non_null[0] if non_null else None,
    }


def model_stats(rows: list[dict], cols: list[str]) -> dict:
    out = {}
    for col in cols:
        vals = [r.get(col) for r in rows if r.get(col)]
        out[col] = {
            "non_null_rate": len(vals) / len(rows) if rows else None,
            "top": Counter(vals).most_common(5),
        }
    return out


def fetch_rows(canonical: str, config: str, limit: int, tok) -> tuple[list[dict], dict]:
    rows, meta = [], {}
    for offset in range(0, limit, 100):
        q = urllib.parse.urlencode(
            {"dataset": canonical, "config": config, "split": "train",
             "offset": offset, "length": min(100, limit - offset)}
        )
        url = f"https://datasets-server.huggingface.co/rows?{q}"
        body = get_json(url, tok)
        if body.get("error"):  # curl fallback swallows HTTP status; surface it here
            raise urllib.error.HTTPError(url, 401, body["error"], None, None)
        meta = {k: body.get(k) for k in ("num_rows_total", "num_rows_per_page")}
        rows += [r["row"] for r in body.get("rows", [])]
        if len(body.get("rows", [])) < 100:
            break
    return rows, meta


def audit_platform(canonical: str, config: str, info: dict, limit: int, tok) -> dict:
    feats = [f["name"] for f in info.get("features", [])]
    ts_cols = [c for c in TS_COLS if c in feats]
    rows, meta = fetch_rows(canonical, config, limit, tok)
    res = {
        "config": config, "status": "ok", "features": feats,
        "csv_bytes": info.get("_csv_bytes"), **meta,
        "sample_rows": len(rows),
        "sample_conversations": len({r.get("conversation_id") for r in rows}),
        "timestamps": {c: col_stats(rows, c) for c in ts_cols},
        "model_like": model_stats(rows, [c for c in MODEL_COLS if c in feats]),
    }
    if ts_cols:
        primary = ts_cols[0]  # TS_COLS priority: message_create_time first
        res["gaps_inter_message_sec"] = gap_stats(rows, primary, user_only=False)
        res["gaps_user_to_user_sec"] = gap_stats(rows, primary, user_only=True)
        res["primary_timestamp_col"] = primary
    return res


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=2000, help="rows per platform (prefix sample)")
    ap.add_argument("--platforms", default=",".join(PLATFORMS))
    args = ap.parse_args()
    tok = token()
    meta = get_json(f"https://huggingface.co/api/datasets/{ALIAS}", tok)
    canonical = meta["id"]
    tree = get_json(f"https://huggingface.co/api/datasets/{canonical}/tree/main/data", tok)
    sizes = {f["path"]: f.get("size") for f in tree}
    infos = {d["config_name"]: d for d in meta["cardData"]["dataset_info"]}
    out = {"dataset": canonical, "gated": meta.get("gated"), "limit_per_platform": args.limit,
           "note": "prefix sample, not random", "platforms": {}}
    failed = 0
    for cfg in [p.strip() for p in args.platforms.split(",") if p.strip()]:
        info = dict(infos.get(cfg, {}))
        info["_csv_bytes"] = sizes.get(f"data/{cfg}.csv")
        try:
            out["platforms"][cfg] = audit_platform(canonical, cfg, info, args.limit, tok)
        except urllib.error.HTTPError as e:
            failed += 1
            out["platforms"][cfg] = {"config": cfg, "status": f"HTTP {e.code}",
                                     "detail": "gated? accept licence + set HF_TOKEN" if e.code == 401 else str(e)}
        except Exception as e:  # per-platform isolation; failure stays visible in JSON
            failed += 1
            out["platforms"][cfg] = {"config": cfg, "status": "error", "detail": repr(e)}
    print(json.dumps(out, indent=2, default=str))
    return 2 if failed == len(out["platforms"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
