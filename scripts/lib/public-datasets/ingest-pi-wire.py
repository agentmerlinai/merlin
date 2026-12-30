#!/usr/bin/env python3
"""Convert local Pi session JSONL logs into canonical wire turns for simulate-public-cache.ts."""

import argparse
import glob
import hashlib
import json
import math
import multiprocessing as mp
import os
from collections import Counter, defaultdict
from datetime import datetime, timezone

OUT_DIR = os.path.expanduser("~/merlin-wire-sim/input/pi")
SESSIONS_GLOB = "~/.pi/agent/sessions/*/*.jsonl"
MASK64 = (1 << 64) - 1
HASH_BASE = 0x9E3779B97F4A7C15
HASH_ROLES = {"user", "toolResult", "assistant"}
PCTS = (10, 25, 50, 75, 90, 99)
REQUIRED_KEYS = {
    "session", "lineageId", "step", "startMs", "endMs", "tot", "out",
    "diagCached", "obsRead", "obsWrite", "obsWrite1h", "staticPrefixTokens",
    "roleTokens", "mutation", "mutationCause", "stepTrigger",
    "lcpTokensVsPrevSameSession", "lcpTokensRawO200k", "harness",
}


def parse_iso_ms(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(round(dt.timestamp() * 1000))
    except ValueError:
        return None


def lcp_tokens(cur_hashes, cur_bytes, prev_hashes, prev_bytes, prev_tot, cur_tot):
    """LCP by message-granular cumulative hashes, scaled by previous prompt byte fraction."""
    hi = min(len(cur_hashes), len(prev_hashes))
    if hi == 0 or not prev_bytes:
        return 0
    lo = 0
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if cur_hashes[mid - 1] == prev_hashes[mid - 1]:
            lo = mid
        else:
            hi = mid - 1
    bytes_prev = prev_bytes[-1]
    bytes_common = prev_bytes[-1] if lo == len(prev_hashes) else (cur_bytes[lo - 1] if lo else 0)
    scaled = round(prev_tot * bytes_common / max(1, bytes_prev))
    return min(cur_tot, prev_tot, max(0, scaled))


def msg_digest_and_size(content):
    raw = json.dumps(content, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return int.from_bytes(hashlib.blake2b(raw, digest_size=8).digest(), "little"), len(raw)


def new_stats():
    return {
        "assistantSeen": 0, "emitted": 0, "droppedError": 0, "droppedNoUsage": 0,
        "droppedBadTime": 0, "timePairs": 0, "timePairsEndGeStart": 0,
        "abortedIncluded": 0, "abortedDropped": 0, "usageTypeEntries": 0,
        "compactionEntries": 0, "badJsonLines": 0, "sessionHeaders": 0,
        "stepTriggers": Counter(), "models": Counter(),
    }


def process_assistant(entry, session_id, branch_key, seg, comp_pending, lrole, chain):
    """Build one emitted row or None when filtered; mutate chain stat counters."""
    m = entry.get("message") or {}
    start_raw = m.get("timestamp")
    start_ms = int(start_raw) if isinstance(start_raw, (int, float)) and not isinstance(start_raw, bool) else None
    end_ms = parse_iso_ms(entry.get("timestamp"))
    stats, hashes, cbytes, prev_by_lin = chain
    stats["assistantSeen"] += 1
    if start_ms is not None and end_ms is not None:
        stats["timePairs"] += 1
        if end_ms >= start_ms:
            stats["timePairsEndGeStart"] += 1
    usage = m.get("usage") or {}
    cr = int(usage.get("cacheRead") or 0)
    cw = int(usage.get("cacheWrite") or 0)
    tot = int(usage.get("input") or 0) + cr + cw
    reason = m.get("stopReason")
    model_id = m.get("model") or ""
    lineage_id = f"{session_id}:{branch_key}:m{seg}"
    mutation = "compaction" if comp_pending else "none"
    if start_ms is None or end_ms is None or end_ms < start_ms:
        stats["droppedBadTime"] += 1
        if reason == "aborted":
            stats["abortedDropped"] += 1
        return None
    if reason == "error" or tot < 1:
        if reason == "error":
            stats["droppedError"] += 1
        else:
            stats["droppedNoUsage"] += 1
        if reason == "aborted":
            stats["abortedDropped"] += 1
        return None
    prev = prev_by_lin.get(lineage_id)
    lcp = lcp_tokens(hashes, cbytes, prev[0], prev[1], prev[2], tot) if prev else 0
    cw1h = min(int(usage.get("cacheWrite1h") or 0), cw)
    trigger = "tool" if lrole == "toolResult" else "user"
    row = {
        "session": session_id, "lineageId": lineage_id, "step": 0,
        "startMs": start_ms, "endMs": end_ms, "tot": tot,
        "out": int(usage.get("output") or 0), "diagCached": cr,
        "obsRead": cr, "obsWrite": cw, "obsWrite1h": cw1h,
        "staticPrefixTokens": 0, "roleTokens": {},
        "mutation": mutation, "mutationCause": "compaction" if comp_pending else None,
        "stepTrigger": trigger,
        "lcpTokensVsPrevSameSession": lcp, "lcpTokensRawO200k": lcp, "harness": "pi",
    }
    prev_by_lin[lineage_id] = (list(hashes), list(cbytes), tot)
    stats["emitted"] += 1
    stats["stepTriggers"][trigger] += 1
    stats["models"][(m.get("provider") or "", m.get("api") or "", model_id)] += 1
    if reason == "aborted":
        stats["abortedIncluded"] += 1
    return row


def build_index(entries):
    id_to_idx = {}
    for i, e in enumerate(entries):
        eid = e.get("id")
        if eid is not None and eid not in id_to_idx:
            id_to_idx[eid] = i
    children = defaultdict(list)
    roots = []
    for i, e in enumerate(entries):
        pid = e.get("parentId")
        if pid is not None and pid in id_to_idx:
            children[pid].append(i)
        else:
            roots.append(i)
    return children, roots


def traverse_session(entries, session_id):
    """Iterative DFS over entry tree carrying branch lineage, model segment, and rolling hash chain."""
    stats = new_stats()
    for e in entries:
        if e.get("type") == "usage":
            stats["usageTypeEntries"] += 1
        elif e.get("type") == "compaction":
            stats["compactionEntries"] += 1
        elif e.get("type") == "session":
            stats["sessionHeaders"] += 1
    children, roots = build_index(entries)
    hashes, cbytes, prev_by_lin = [], [], {}
    chain = (stats, hashes, cbytes, prev_by_lin)
    # Frame: (idx, branch_key, seg, last_model, comp_pending, last_role, is_exit, n_msg_pushed)
    stack = [(i, "root", 0, None, False, "user", False, 0) for i in reversed(roots)]
    visited = bytearray(len(entries))
    rows = []
    while stack or 0 in visited:
        if not stack:
            nxt = next(i for i in range(len(entries)) if not visited[i])
            stack.append((nxt, "root", 0, None, False, "user", False, 0))
        idx, bkey, seg, lmodel, comp, lrole, is_exit, n_pop = stack.pop()
        if is_exit:
            for _ in range(n_pop):
                hashes.pop()
                cbytes.pop()
            continue
        if visited[idx]:
            continue
        visited[idx] = 1
        e = entries[idx]
        t = e.get("type")
        m = e.get("message") if isinstance(e.get("message"), dict) else {}
        role = m.get("role") if t == "message" else None
        if t in ("model_change", "thinking_level_change"):
            seg += 1
        if t == "compaction":
            comp = True
        if t == "custom_message":
            lrole = "user"
        n_push = 0
        if t == "message" and role in HASH_ROLES:
            mh, blen = msg_digest_and_size(m.get("content"))
            roll = ((hashes[-1] * HASH_BASE if hashes else 0) + mh) & MASK64
            hashes.append(roll)
            cbytes.append((cbytes[-1] if cbytes else 0) + blen)
            n_push = 1
        child_bkey = bkey
        if role == "assistant":
            mid = m.get("model") or ""
            if lmodel is not None and mid != lmodel:
                seg += 1
            if mid:
                lmodel = mid
            row = process_assistant(e, session_id, bkey, seg, comp, lrole, chain)
            if row is not None:
                row["_ord"] = len(rows)
                rows.append(row)
            comp = False
        elif t == "message":
            lrole = "toolResult" if role == "toolResult" else "user"
        stack.append((idx, bkey, seg, lmodel, comp, lrole, True, n_push))
        kids = children.get(e.get("id"), [])
        n_kids = len(kids)
        for ci in reversed(kids):
            cid = entries[ci].get("id") or f"__n{ci}"
            cbk = f"{bkey}/b{str(cid)[:8]}" if n_kids > 1 else bkey
            stack.append((ci, cbk, seg, lmodel, comp, lrole, False, 0))
    return rows, stats


def process_file(path):
    stem = os.path.basename(path)[:-6]
    session_id = stem
    entries = []
    bad_json = 0
    try:
        with open(path, "r", encoding="utf-8", errors="strict") as fh:
            for line in fh:
                try:
                    d = json.loads(line)
                except (json.JSONDecodeError, ValueError):
                    bad_json += 1
                    continue
                if isinstance(d, dict):
                    if d.get("type") == "session" and d.get("id"):
                        session_id = str(d["id"])
                    entries.append(d)
        rows, stats = traverse_session(entries, session_id)
        stats["badJsonLines"] += bad_json
        return session_id, rows, stats, None
    except Exception as exc:
        return session_id, [], new_stats(), f"{type(exc).__name__}: {exc}"


def self_test():
    """Verify LCP scaling and branch lineage separation on synthetic forked chains."""
    a = [11, 23, 37]
    assert lcp_tokens([11, 24], [10, 20], a, [10, 20, 30], 1000, 500) == 333
    assert lcp_tokens([11, 23, 37, 41], [10, 20, 30, 40], a, [10, 20, 30], 1000, 500) == 500
    assert lcp_tokens([99], [10], a, [10, 20, 30], 1000, 500) == 0
    entries = [
        {"type": "session", "id": "S", "timestamp": "2026-01-01T00:00:00.000Z"},
        {"type": "message", "id": "u1", "parentId": None, "timestamp": "2026-01-01T00:00:01.000Z",
         "message": {"role": "user", "content": "hello", "timestamp": 1000}},
        {"type": "message", "id": "a1", "parentId": "u1", "timestamp": "2026-01-01T00:00:02.000Z",
         "message": {"role": "assistant", "content": [{"type": "text", "text": "one"}], "timestamp": 1100,
                     "stopReason": "toolUse", "usage": {"input": 100, "cacheRead": 0, "cacheWrite": 0, "output": 5}}},
    ]
    def iso_z(ms):
        sec, rem = divmod(ms, 1000)
        return datetime.fromtimestamp(sec, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S") + f".{rem:03d}Z"
    for i, p in enumerate(("a1", "a1", "a1"), 1):
        entries.append({"type": "message", "id": f"t{i}", "parentId": p,
                        "timestamp": iso_z(i * 3000 + 100),
                        "message": {"role": "toolResult", "content": f"r{i}", "timestamp": i * 3000}})
        entries.append({"type": "message", "id": f"a{i + 1}", "parentId": f"t{i}",
                        "timestamp": iso_z(i * 4000 + 500),
                        "message": {"role": "assistant", "content": [{"type": "text", "text": f"branch{i}"}],
                                    "timestamp": i * 4000, "stopReason": "end_turn",
                                    "usage": {"input": 200, "cacheRead": 0, "cacheWrite": 0, "output": 5}}})
    rows, stats = traverse_session(entries, "S")
    assert len(rows) == 4 and stats["droppedBadTime"] == 0
    lineages = {r["lineageId"] for r in rows[1:]}
    assert len(lineages) == 3 and all(r["stepTrigger"] == "tool" for r in rows[1:])


def percentile_values(values):
    if not values:
        return [None] * len(PCTS)
    s = sorted(values)
    out = []
    for p in PCTS:
        pos = (len(s) - 1) * p / 100.0
        lo = int(math.floor(pos))
        hi = min(lo + 1, len(s) - 1)
        out.append(round(s[lo] + (s[hi] - s[lo]) * (pos - lo), 3))
    return out


def merge_stats(total, part):
    for k, v in part.items():
        if k in ("stepTriggers", "models"):
            total[k].update(v)
        else:
            total[k] += v


def finalize_session(rows):
    rows.sort(key=lambda r: (r["startMs"], r["_ord"]))
    steps = defaultdict(int)
    prev_end = {}
    idle_gaps = []
    for r in rows:
        r["step"] = steps[r["lineageId"]]
        steps[r["lineageId"]] += 1
        lid = r["lineageId"]
        if lid in prev_end:
            idle_gaps.append((r["startMs"] - prev_end[lid]) / 1000.0)
        prev_end[lid] = r["endMs"]
        del r["_ord"]
    return rows, idle_gaps


def verify_output(path, expected_sessions):
    runs, seen, cur = 0, set(), None
    last_start, last_step = {}, {}
    with open(path, "r", encoding="utf-8") as fh:
        for line in fh:
            r = json.loads(line)
            assert REQUIRED_KEYS <= r.keys(), f"missing keys: {REQUIRED_KEYS - r.keys()}"
            assert isinstance(r["session"], str) and isinstance(r["lineageId"], str)
            assert type(r["step"]) is int and type(r["startMs"]) is int and type(r["endMs"]) is int
            assert type(r["tot"]) is int and r["tot"] >= 1 and r["endMs"] >= r["startMs"]
            assert type(r["out"]) is int and r["out"] >= 0 and r["staticPrefixTokens"] == 0
            assert isinstance(r["roleTokens"], dict) and isinstance(r["mutation"], str)
            assert r["mutationCause"] in (None, "compaction") and r["stepTrigger"] in ("user", "tool")
            assert type(r["diagCached"]) is int and type(r["lcpTokensVsPrevSameSession"]) is int
            s = r["session"]
            if s != cur:
                runs += 1
                cur = s
                assert s not in seen, f"non-contiguous session {s}"
                seen.add(s)
            lid = r["lineageId"]
            if lid in last_start:
                assert r["startMs"] >= last_start[lid] and r["step"] > last_step[lid]
            last_start[lid], last_step[lid] = r["startMs"], r["step"]
    assert runs == len(seen) == expected_sessions, (runs, len(seen), expected_sessions)
    return len(seen)


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", default=OUT_DIR, help="canonical output directory (default: %(default)s)")
    parser.add_argument("--sessions-glob", default=SESSIONS_GLOB, help="input session glob (default: %(default)s)")
    return parser.parse_args()


def main():
    args = parse_args()
    out_dir = os.path.expanduser(args.out_dir)
    self_test()
    os.makedirs(out_dir, exist_ok=True)
    files = sorted(glob.glob(os.path.expanduser(args.sessions_glob)))
    groups = defaultdict(list)
    stats = new_stats()
    failed_files = 0
    error_samples = []
    ord_counter = 0
    workers = min(12, os.cpu_count() or 4)
    with mp.Pool(processes=workers) as pool:
        for done, (sid, rows, part, err) in enumerate(pool.imap_unordered(process_file, files, chunksize=4), 1):
            if err is not None:
                failed_files += 1
                if len(error_samples) < 10:
                    error_samples.append(err)
            merge_stats(stats, part)
            for r in rows:
                r["_ord"] = ord_counter
                ord_counter += 1
                groups[sid].append(r)
            if done % 1000 == 0 or done == len(files):
                print(f"processed {done}/{len(files)} files, rows so far {ord_counter}", flush=True)

    out_path = os.path.join(out_dir, "turns.ndjson")
    tmp_path = out_path + ".tmp"
    durations, idle_gaps, n_rows = [], [], 0
    distinct_sessions = 0
    with open(tmp_path, "w", encoding="utf-8") as out:
        for sid in sorted(groups):
            srows, gaps = finalize_session(groups[sid])
            if not srows:
                continue
            distinct_sessions += 1
            idle_gaps.extend(gaps)
            durations.extend((r["endMs"] - r["startMs"]) / 1000.0 for r in srows)
            n_rows += len(srows)
            out.write("".join(json.dumps(r, separators=(",", ":")) + "\n" for r in srows))
        out.flush()
        os.fsync(out.fileno())
    os.replace(tmp_path, out_path)

    time_frac = stats["timePairsEndGeStart"] / stats["timePairs"] if stats["timePairs"] else None
    manifest = {
        "totalFiles": len(files), "failedFiles": failed_files, "sampleErrors": error_samples,
        "badJsonLines": stats["badJsonLines"], "sessionHeaders": stats["sessionHeaders"],
        "assistantMessagesSeen": stats["assistantSeen"], "emittedTurnCount": n_rows,
        "droppedErrorOrNoUsageCount": stats["droppedError"] + stats["droppedNoUsage"],
        "droppedErrorCount": stats["droppedError"], "droppedNoUsageCount": stats["droppedNoUsage"],
        "droppedBadTimeCount": stats["droppedBadTime"],
        "abortedIncludedCount": stats["abortedIncluded"], "abortedDroppedCount": stats["abortedDropped"],
        "fractionEndMsGeStartMsBeforeDropping": time_frac,
        "timePairsChecked": stats["timePairs"],
        "percentileLabels": [f"p{p}" for p in PCTS],
        "llmDurationSecondsPercentiles": percentile_values(durations),
        "consecutiveSameLineageIdleGapSecondsPercentiles": percentile_values(idle_gaps),
        "stepTriggerCounts": dict(stats["stepTriggers"]),
        "top20ProviderApiModel": [
            {"provider": k[0], "api": k[1], "model": k[2], "count": c}
            for k, c in stats["models"].most_common(20)
        ],
        "usageTypeSessionEntries": stats["usageTypeEntries"],
        "compactionEntries": stats["compactionEntries"],
        "distinctSessions": distinct_sessions,
    }
    mtmp = os.path.join(out_dir, "manifest.json.tmp")
    with open(mtmp, "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, indent=2)
        mf.write("\n")
    os.replace(mtmp, os.path.join(out_dir, "manifest.json"))
    verified_sessions = verify_output(out_path, distinct_sessions)
    print("verification passed; sessions =", verified_sessions)
    print(json.dumps(manifest, indent=2)[:4000])


if __name__ == "__main__":
    main()
