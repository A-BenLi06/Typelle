#!/usr/bin/env python3
"""Walkthrough manager for the append-only session log (WALKTHROUGH.md).

Timestamps use the machine clock in UTC with seconds and include the local
offset in each entry. Changes can be recorded at any time.

Usage:
  python tools/walkthrough.py add --summary "..." [--agent NAME]
        [--commits "h1,h2"] [--details "..."] [--pitfall "..."] (repeatable)
        [--next "..."] [--retro]
  python tools/walkthrough.py add --args-file entry.json
  python tools/walkthrough.py latest [N]
  python tools/walkthrough.py pitfalls
  python tools/walkthrough.py verify

The log is append-only: `add` opens WALKTHROUGH.md in append mode and never
rewrites existing entries. `verify` checks ID continuity, timestamp ordering,
and the required fields.

--args-file takes a UTF-8 JSON object with the same keys as the flags
(summary, agent, commits, details, pitfall: [..], next, retro). It is available
for multiline text and non-ASCII arguments when convenient.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG = ROOT / "WALKTHROUGH.md"
HEADER = """# Walkthrough

> Changes and reasoning are recorded per completed batch.
> The helper generates UTC timestamps with seconds and records the local offset.
> Existing entries are retained as historical records.

## Entries
"""

ENTRY_RE = re.compile(
    r"^### (WT-(\d+)) · (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z) · (.*)$"
)


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def now_local() -> str:
    return datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %z")


def read_log() -> str:
    if not LOG.exists():
        return ""
    return LOG.read_text(encoding="utf-8")


def parse_entries(text: str) -> list[dict]:
    entries = []
    for line in text.splitlines():
        m = ENTRY_RE.match(line)
        if m:
            entries.append(
                {
                    "id": m.group(1),
                    "num": int(m.group(2)),
                    "utc": m.group(3),
                    "summary": m.group(4),
                    "line": line,
                }
            )
    return entries


def split_bodies(text: str) -> list[str]:
    """Return each entry's full markdown block (header line + field lines)."""
    parts = re.split(r"(?=^### WT-\d+ · )", text, flags=re.M)
    return [p.rstrip() + "\n" for p in parts if p.startswith("### WT-")]


def cmd_add(args: argparse.Namespace) -> int:
    if args.args_file:
        data = json.loads(Path(args.args_file).read_text(encoding="utf-8"))
        for key in ("summary", "agent", "commits", "details", "next"):
            if getattr(args, key) is None:
                setattr(args, key, data.get(key))
        if not args.pitfall:
            args.pitfall = data.get("pitfall") or []
        if isinstance(args.pitfall, str):
            # PIT-033: a bare string would be char-iterated into one entry per
            # character; normalize defensively (both lines share this tool).
            args.pitfall = [args.pitfall]
        args.retro = args.retro or bool(data.get("retro"))
    if not args.summary:
        print("FAIL: --summary is required (directly or via --args-file)")
        return 2
    args.agent = args.agent or "ZCode"

    text = read_log()
    if not text:
        LOG.write_text(HEADER, encoding="utf-8", newline="\n")
        text = HEADER
    entries = parse_entries(text)
    next_num = (entries[-1]["num"] + 1) if entries else 1
    utc = now_utc()

    lines = [
        f"### WT-{next_num:03d} · {utc} · "
        + ("[回填] " if args.retro else "")
        + args.summary,
        f"- agent: {args.agent}",
        f"- local: {now_local()}",
    ]
    if args.retro:
        lines.append("- retro: yes（历史回填，时间戳为补录时刻）")
    if args.commits:
        lines.append(f"- commits: {args.commits}")
    if args.details:
        lines.append(f"- done: {args.details}")
    for pit in args.pitfall or []:
        lines.append(f"- 坑: {pit}")
    if args.next:
        lines.append(f"- next: {args.next}")

    block = "\n".join(lines).rstrip() + "\n\n"
    with LOG.open("a", encoding="utf-8", newline="\n") as fh:
        fh.write(block)
    print(f"appended WT-{next_num:03d} · {utc}")
    return 0


def cmd_latest(args: argparse.Namespace) -> int:
    text = read_log()
    bodies = split_bodies(text)
    if not bodies:
        print("(no entries)")
        return 0
    for body in bodies[-args.n:]:
        print(body)
    return 0


def cmd_pitfalls(_args: argparse.Namespace) -> int:
    text = read_log()
    for body in split_bodies(text):
        lines = body.splitlines()
        header = lines[0]
        pits = [ln for ln in lines[1:] if ln.startswith("- 坑:")]
        if pits:
            print(header)
            for pit in pits:
                print("  " + pit.strip())
            print()
    return 0


def cmd_verify(_args: argparse.Namespace) -> int:
    text = read_log()
    problems = []
    if not text.startswith("# Walkthrough"):
        problems.append("missing file header")
    if "## Entries" not in text:
        problems.append("missing '## Entries' anchor")
    entries = parse_entries(text)
    for i, e in enumerate(entries, 1):
        if e["num"] != i:
            problems.append(f"ID sequence break at {e['id']} (expected WT-{i:03d})")
    utcs = [e["utc"] for e in entries]
    if utcs != sorted(utcs):
        problems.append("timestamps are not monotonically non-decreasing")
    for body in split_bodies(text):
        if "- agent:" not in body:
            problems.append(body.splitlines()[0] + ": missing agent field")
    if problems:
        for p in problems:
            print("FAIL: " + p)
        return 1
    print(f"OK: {len(entries)} entries, IDs sequential, timestamps ordered")
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_add = sub.add_parser("add", help="append one entry (machine UTC timestamp)")
    p_add.add_argument("--summary", default=None, help="one-line what happened")
    p_add.add_argument("--agent", default=None)
    p_add.add_argument("--commits", default=None, help="comma-separated short hashes")
    p_add.add_argument("--details", default=None, help="what was done")
    p_add.add_argument("--pitfall", action="append", default=[], help="pitfall hit (repeatable)")
    p_add.add_argument("--next", default=None, help="next step")
    p_add.add_argument("--retro", action="store_true", help="mark as historical backfill")
    p_add.add_argument("--args-file", default=None, help="UTF-8 JSON with the same keys (use for non-ASCII)")
    p_add.set_defaults(func=cmd_add)

    p_lat = sub.add_parser("latest", help="show last N entries")
    p_lat.add_argument("n", nargs="?", type=int, default=1)
    p_lat.set_defaults(func=cmd_latest)

    sub.add_parser("pitfalls", help="list all 坑 lines per entry").set_defaults(func=cmd_pitfalls)
    sub.add_parser("verify", help="integrity check").set_defaults(func=cmd_verify)

    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
