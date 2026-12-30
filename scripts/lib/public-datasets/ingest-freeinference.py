#!/usr/bin/env python3
"""Ingest FreeInference Agentic Trace (`harvardMadsys/freeinference_agentic_trace`) processed tables.

WHAT: stream `processed/requests.parquet` + `processed/sessions.parquet` per week,
join harness/parent from sessions, and write one canonical turn per request to
`<out-dir>/<week>/turns.ndjson` plus `<out-dir>/<week>/manifest.json`.

WHY: the trace is the primary public dataset for cache-modelling replay; raw
parquet holds int64 block lists that inflate memory and needs harness joins.

Units: `tot`/`staticPrefixTokens` come from provider-reported prompt tokens and
tiktoken o200k role counts respectively; `block_ids` are o200k 16-token blocks.
The two tokenizers differ, so `lcpTokensVsPrevSameSession` is clamped to `tot`
and `lcpClampedRate` is recorded in the manifest (raw block count stays in
`lcpBlocksPrevHint`).

Assumed input invariants (asserted, never assumed silently): rows are ordered by
session_id; turns within each session are sorted by (start_ms, step) on ingest.
"""

from __future__ import annotations

import argparse
import json
import os
import ssl
import subprocess
import sys
import urllib.error
import urllib.request
from array import array
from collections import Counter
from pathlib import Path

DATASET = "harvardMadsys/freeinference_agentic_trace"
REPO = f"https://huggingface.co/datasets/{DATASET}"
RELEASE = f"{REPO}/resolve/main/release"
API_RELEASE = f"https://huggingface.co/api/datasets/{DATASET}/tree/main/release"
TABLES = ("requests.parquet", "sessions.parquet")
BLOCK_TOKENS = 16
BATCH_ROWS = 1024
SESSION_COLS = ["session_id", "parent_session_id", "harness"]
REQUEST_COLS = [
    "session_id", "step", "start_ms", "end_ms", "ttft_ms", "model", "provider",
    "step_trigger", "prompt_tokens", "completion_tokens", "cache_read_tokens",
    "role_tokens", "n_messages", "transition", "cause", "block_ids",
]


# --- transport -------------------------------------------------------------

def _stream_chunks(url: str, timeout: int = 120):
    """Yield (chunk_iter, content_length|None); requests, else urllib, else curl."""
    try:
        import requests
    except ImportError:
        requests = None
    if requests is not None:
        resp = requests.get(url, stream=True, timeout=timeout)
        resp.raise_for_status()
        expected = int(resp.headers.get("Content-Length") or 0) or None
        return resp.iter_content(1 << 20), expected
    try:
        resp = urllib.request.urlopen(url, timeout=timeout)
        expected = int(resp.headers.get("Content-Length") or 0) or None
        return iter(lambda: resp.read(1 << 20), b""), expected
    except (ssl.SSLError, urllib.error.URLError):
        # macOS python builds ship no CA bundle; curl uses the system store.
        proc = subprocess.Popen(
            ["curl", "-skL", "--max-time", "3600", url], stdout=subprocess.PIPE
        )
        return iter(lambda: proc.stdout.read(1 << 20), b""), None


def fetch_bytes(url: str, timeout: int = 120) -> bytes:
    chunks, _ = _stream_chunks(url, timeout)
    return b"".join(chunks)


def download(url: str, dest: Path) -> None:
    """Fetch url to dest once; reuses an already present non-empty file."""
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    chunks, expected = _stream_chunks(url)
    total = 0
    with open(tmp, "wb") as fh:
        for chunk in chunks:
            fh.write(chunk)
            total += len(chunk)
    if expected is not None and total != expected:
        raise RuntimeError(f"short download {url}: got {total} of {expected} bytes")
    os.replace(tmp, dest)


def list_all_weeks() -> list[str]:
    payload = json.loads(fetch_bytes(API_RELEASE).decode())
    weeks = [e["path"].split("/")[-1] for e in payload if e.get("type") == "directory"]
    if not weeks:
        raise RuntimeError(f"no weeks listed at {API_RELEASE}")
    return sorted(weeks)


# --- parquet helpers -------------------------------------------------------

def iter_rows(path: Path, columns: list[str]):
    import pyarrow.parquet as pq
    pf = pq.ParquetFile(path)
    for batch in pf.iter_batches(batch_size=BATCH_ROWS, columns=columns):
        for row in batch.to_pylist():
            yield row


def block_bytes(ids) -> bytes:
    return array("q", ids).tobytes() if ids else b""


def lcp_blocks(prev: bytes, cur: bytes) -> int:
    """Common prefix length of two int64 block arrays, in blocks."""
    n = min(len(prev), len(cur)) // 8
    if n == 0:
        return 0
    if prev[: n * 8] == cur[: n * 8]:
        return n
    lo, hi = 0, n - 1
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if prev[(mid - 1) * 8: mid * 8] == cur[(mid - 1) * 8: mid * 8]:
            lo = mid
        else:
            hi = mid - 1
    return lo


def percentile(sorted_vals: list[int], p: float) -> int | None:
    if not sorted_vals:
        return None
    idx = min(len(sorted_vals) - 1, max(0, int(round(p * (len(sorted_vals) - 1)))))
    return sorted_vals[idx]


def column_inventory(path: Path) -> dict[str, str]:
    import pyarrow.parquet as pq
    schema = pq.ParquetFile(path).schema_arrow
    return {field.name: str(field.type) for field in schema}


# --- canonical turn --------------------------------------------------------

def build_turn(row: dict, sess: dict, blocks: bytes, prev_blocks: bytes | None) -> dict:
    rt = row["role_tokens"] or {}
    tot = row["prompt_tokens"]
    lcp = 0 if prev_blocks is None else lcp_blocks(prev_blocks, blocks)
    return {
        "session": row["session_id"],
        "lineageId": row["session_id"],
        "parentLineageId": sess.get("parent_session_id"),
        "step": row["step"],
        "startMs": row["start_ms"],
        "endMs": row["end_ms"],
        "ttftMs": row["ttft_ms"],
        "tot": tot,
        "out": row["completion_tokens"],
        "diagCached": row["cache_read_tokens"] or 0,
        "roleTokens": rt,
        "staticPrefixTokens": (rt.get("system") or 0) + (rt.get("tool_definitions") or 0),
        "nMessages": row["n_messages"],
        "mutation": row["transition"],
        "mutationCause": row["cause"],
        "stepTrigger": row["step_trigger"],
        "model": row["model"],
        "provider": row["provider"],
        "harness": sess.get("harness"),
        "blockCount": len(row["block_ids"] or []),
        "lcpBlocksPrevHint": lcp,
        "lcpTokensVsPrevSameSession": min(lcp * BLOCK_TOKENS, tot) if tot > 0 else 0,
        "lcpTokensRawO200k": lcp * BLOCK_TOKENS,
    }


class WeekStats:
    """Streaming accumulators for manifest.json; never keeps the week in memory."""

    def __init__(self) -> None:
        self.turns = 0
        self.sessions: set[str] = set()
        self.harness: Counter = Counter()
        self.model: Counter = Counter()
        self.provider: Counter = Counter()
        self.trigger: Counter = Counter()
        self.mutation: Counter = Counter()
        self.mutation_cause: Counter = Counter()
        self.at_least_one_parent = set()
        self.diffs: list[int] = []
        self.tot_zero = 0
        self.block_null = 0
        self.lcp_clamped = 0
        self.diag_null = 0
        self.ttft_null = 0
        self.static_prefix_zero = 0

    def add(self, turn: dict, raw_block_ids, raw_cached, role_sum: int) -> None:
        self.turns += 1
        self.sessions.add(turn["session"])
        self.harness[turn["harness"]] += 1
        self.model[turn["model"]] += 1
        self.provider[turn["provider"]] += 1
        self.trigger[turn["stepTrigger"]] += 1
        self.mutation[str(turn["mutation"])] += 1
        self.mutation_cause[str(turn["mutationCause"])] += 1
        if turn["parentLineageId"]:
            self.at_least_one_parent.add(turn["session"])
        self.diffs.append(turn["tot"] - role_sum)
        self.tot_zero += turn["tot"] <= 0
        self.block_null += raw_block_ids is None
        self.lcp_clamped += turn["lcpTokensRawO200k"] > turn["tot"]
        self.diag_null += raw_cached is None
        self.ttft_null += turn["ttftMs"] is None
        self.static_prefix_zero += turn["staticPrefixTokens"] == 0

    def manifest(self) -> dict:
        diffs = sorted(self.diffs)
        n = self.turns or 1
        mism = sum(1 for d in diffs if d != 0)
        return {
            "turns": self.turns,
            "sessions": len(self.sessions),
            "sessionsWithParentLineage": len(self.at_least_one_parent),
            "harness": dict(self.harness.most_common()),
            "model": dict(self.model.most_common()),
            "provider": dict(self.provider.most_common()),
            "stepTrigger": dict(self.trigger.most_common()),
            "mutation": dict(self.mutation.most_common()),
            "mutationCause": dict(self.mutation_cause.most_common()),
            "totVsRoleTokensSum": {
                "mismatchRate": round(mism / n, 6),
                "min": diffs[0] if diffs else None,
                "p5": percentile(diffs, 0.05),
                "median": percentile(diffs, 0.5),
                "p95": percentile(diffs, 0.95),
                "max": diffs[-1] if diffs else None,
                "note": "tot uses provider tokenizer; role_tokens use o200k_base",
            },
            "blockIdsNullRate": round(self.block_null / n, 6),
            "lcpClampedRate": round(self.lcp_clamped / n, 6),
            "diagCachedNullRate": round(self.diag_null / n, 6),
            "ttftNullRate": round(self.ttft_null / n, 6),
            "staticPrefixZeroRate": round(self.static_prefix_zero / n, 6),
        }


def load_sessions(path: Path, limit: int | None) -> dict[str, dict]:
    sessions = {r["session_id"]: r for r in iter_rows(path, SESSION_COLS)}
    if limit is not None:
        keep = set(sorted(sessions)[:limit])
        sessions = {k: v for k, v in sessions.items() if k in keep}
    return sessions


def session_groups(rows_iter, sessions: dict[str, dict]):
    """Yield each session sorted by (start_ms, step): concurrent requests in late
    weeks can invert start_ms vs step by a few ms in raw parquet."""
    prev_sid = None
    buf: list[dict] = []
    for row in rows_iter:
        sid = row["session_id"]
        if sid not in sessions:
            continue
        if prev_sid is not None and sid < prev_sid:
            raise RuntimeError(f"input not sorted by session_id: {sid} after {prev_sid}")
        if sid != prev_sid and buf:
            yield sorted(buf, key=lambda r: (r["start_ms"], r["step"]))
            buf = []
        prev_sid = sid
        buf.append(row)
    if buf:
        yield sorted(buf, key=lambda r: (r["start_ms"], r["step"]))


def select_turns(rows_iter, sessions: dict[str, dict], stats: WeekStats, out_fh) -> None:
    for group in session_groups(rows_iter, sessions):
        prev_blocks: bytes | None = None
        for row in group:
            blocks = block_bytes(row["block_ids"])
            turn = build_turn(row, sessions[row["session_id"]], blocks, prev_blocks)
            role_sum = sum(v or 0 for v in (row["role_tokens"] or {}).values())
            stats.add(turn, row["block_ids"], row["cache_read_tokens"], role_sum)
            out_fh.write(json.dumps(turn, separators=(",", ":")) + "\n")
            prev_blocks = blocks


def ingest_week(week: str, out_dir: Path, limit: int | None) -> dict:
    raw_dir = out_dir / "raw" / week
    urls = {}
    for name in TABLES:
        url = f"{RELEASE}/{week}/processed/{name}"
        urls[name] = url
        download(url, raw_dir / name)
    sessions = load_sessions(raw_dir / "sessions.parquet", limit)
    week_dir = out_dir / week
    week_dir.mkdir(parents=True, exist_ok=True)
    stats = WeekStats()
    # Atomic replace: concurrent replay readers never see a half-written file.
    ndjson_tmp = week_dir / "turns.ndjson.tmp"
    with open(ndjson_tmp, "w", encoding="utf-8") as fh:
        select_turns(iter_rows(raw_dir / "requests.parquet", REQUEST_COLS), sessions, stats, fh)
    os.replace(ndjson_tmp, week_dir / "turns.ndjson")
    manifest = {
        "dataset": DATASET,
        "license": "CC BY 4.0",
        "week": week,
        "sourceUrls": urls,
        "sourceBytes": {n: (raw_dir / n).stat().st_size for n in TABLES},
        "sourceSha256FromDatasetTablesJson": "see release/<week>/processed/tables.json",
        "rowsInSource": {
            "requests": _parquet_rows(raw_dir / "requests.parquet"),
            "sessions": _parquet_rows(raw_dir / "sessions.parquet"),
        },
        "sessionsSelected": len(sessions),
        "limitSessions": limit,
        "columnInventory": {n: column_inventory(raw_dir / n) for n in TABLES},
        "counts": stats.manifest(),
        "tokensUnits": {
            "tot": "provider-reported prompt tokens",
            "roleTokens": "tiktoken o200k_base; block_ids are 16-token o200k blocks",
            "lcpTokensVsPrevSameSession": f"min({BLOCK_TOKENS}*lcpBlocks, tot)",
        },
        "limitations": [
            "sessions split at week boundaries; a parent outside the week yields null parentLineageId",
            "block_ids are local to each week; prefix week before cross-week replay",
            "nested subagent sessions appear as own rows in sessions.parquet with parent_session_id",
            "provider_tokens.cached is SGLang KV reuse, not billing cache read/write",
        ],
    }
    (week_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def _parquet_rows(path: Path) -> int:
    import pyarrow.parquet as pq
    return pq.ParquetFile(path).metadata.num_rows


# --- cli -------------------------------------------------------------------

def parse_args(argv: list[str]) -> argparse.Namespace:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--weeks", help="comma-separated week ids, e.g. 2026-05-17_2026-05-23")
    group.add_argument("--all-weeks", action="store_true", help="every week under release/")
    ap.add_argument("--out-dir", default="~/merlin-public-sim/data/freeinference")
    ap.add_argument("--limit-sessions", type=int, default=None)
    return ap.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    out_dir = Path(os.path.expanduser(args.out_dir))
    weeks = list_all_weeks() if args.all_weeks else [w.strip() for w in args.weeks.split(",") if w.strip()]
    for week in weeks:
        manifest = ingest_week(week, out_dir, args.limit_sessions)
        counts = manifest["counts"]
        print(
            f"{week}: turns={counts['turns']} sessions={counts['sessions']} "
            f"mismatch={counts['totVsRoleTokensSum']['mismatchRate']} "
            f"clamped={counts['lcpClampedRate']} blockNull={counts['blockIdsNullRate']}",
            flush=True,
        )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
