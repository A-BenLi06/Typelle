#!/usr/bin/env python3
"""Measure and audit the requested 50-round shared-core hill climb."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
RECORDS = Path("docs/core-hillclimb")


def digest(data):
    if isinstance(data, str):
        data = data.replace("\r\n", "\n").encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def file_hash(file):
    return digest(file.read_text(encoding="utf-8-sig"))


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def read_json(file):
    return json.loads(file.read_text(encoding="utf-8-sig"))


def write_json(file, value):
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def owned(root, relative):
    path = (root / relative).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError("Evidence/check path escaped the repository")
    return path


def state(root):
    files = {str(file.relative_to(root)).replace("\\", "/"): file_hash(file)
             for file in sorted((root / "shared/editor-core").glob("*.js"))}
    if not files:
        raise ValueError("No shared modules")
    return {"files": files, "sha256": digest(canonical(files))}


def products(peer):
    if not peer or not (peer / "app.js").exists() or peer.resolve() == ROOT:
        raise ValueError("An existing, distinct authorized peer is required")
    return {"Typora": ROOT, "Obsidian": peer.resolve()}


def score(trial):
    total = 0
    for product in trial["products"].values():
        for check in product["checks"]:
            if not check["valid"]:
                raise ValueError("Invalid trial: " + check["id"])
            if check["kind"] == "target":
                total += sum(bool(case["passed"]) for case in check["cases"])
    return total


def guards_pass(trial):
    return all(any(check["kind"] == "guard" for check in product["checks"]) and
               all(check["valid"] and check["passed"] for check in product["checks"] if check["kind"] == "guard")
               for product in trial["products"].values())


def decide(before, candidate):
    if before["planHash"] != candidate["planHash"]:
        raise ValueError("The plan changed between measurements")
    for name in before["products"]:
        if before["products"][name]["fixtures"] != candidate["products"][name]["fixtures"]:
            raise ValueError("The oracle/fixtures changed between measurements")
    if not guards_pass(before):
        raise ValueError("Incumbent regression guards failed")
    improvement = score(candidate) > score(before)
    changed = candidate["state"]["sha256"] != before["state"]["sha256"]
    targets_complete = all(case["passed"] for product in candidate["products"].values()
                           for check in product["checks"] if check["kind"] == "target" for case in check["cases"])
    return "accepted" if improvement and changed and guards_pass(candidate) and targets_complete else "rejected"


def run_trial(args):
    roots = products(args.peer)
    plan_path = ROOT / RECORDS / "plans" / (f"{args.round:02d}.json")
    plan = read_json(plan_path)
    if plan["round"] != args.round or not plan["hypothesis"] or not plan["checks"]:
        raise ValueError("Invalid round plan")
    if not any(check["kind"] == "target" for check in plan["checks"]):
        raise ValueError("A round needs an executed target")
    if not any(check["kind"] == "guard" for check in plan["checks"]):
        raise ValueError("A round needs established regression guards")
    states = {name: state(root) for name, root in roots.items()}
    if states["Typora"] != states["Obsidian"]:
        raise ValueError("Shared implementations differ")
    report = {"round": args.round, "phase": args.phase,
              "utc": datetime.now(timezone.utc).isoformat(),
              "planHash": file_hash(plan_path), "state": states["Typora"], "products": {}}
    for name, root in roots.items():
        result = {"fixtures": {file: file_hash(owned(root, file)) for file in plan["fixtures"]}, "checks": []}
        for check in plan["checks"]:
            if check["kind"] not in ("target", "guard"):
                raise ValueError("Unknown check kind")
            destination = owned(root, check["resultFile"]) if check.get("resultFile") else None
            if destination:
                if not destination.is_relative_to((root / "artifacts").resolve()):
                    raise ValueError("Runner output must stay in ignored artifacts")
                destination.unlink(missing_ok=True)
            import os
            environment = dict(os.environ, **check.get("env", {}))
            command = ["node", check["runner"]]
            process = subprocess.run(command, cwd=root, env=environment, capture_output=True,
                                     text=True, encoding="utf-8", errors="replace", timeout=check.get("timeoutSeconds", 120))
            log = process.stdout + process.stderr
            log_path = root / "artifacts/core-hillclimb" / f"round-{args.round:02d}" / (args.phase + "-" + check["id"] + ".log")
            log_path.parent.mkdir(parents=True, exist_ok=True)
            log_path.write_text(log, encoding="utf-8")
            cases = []
            valid = process.returncode >= 0
            if destination:
                valid = valid and destination.exists()
                if destination.exists():
                    data = read_json(destination)
                    cases = data.get("results", [])
                    ids = [case.get("id") for case in cases]
                    expected = check["cases"]
                    valid = valid and bool(ids) and len(ids) == len(set(ids)) and sorted(ids) == sorted(expected)
                    valid = valid and all(isinstance(case.get("passed"), bool) for case in cases)
                    valid = valid and (process.returncode == 0) == all(case["passed"] for case in cases)
            else:
                if check["kind"] == "target":
                    raise ValueError("Targets require named result-file assertions")
                marker = check.get("passMarker")
                valid = valid and bool(marker) and (marker in log if process.returncode == 0 else "AssertionError" in log)
            passed = valid and process.returncode == 0
            result["checks"].append({"id": check["id"], "kind": check["kind"], "valid": valid,
                                     "passed": passed, "exitCode": process.returncode, "cases": cases,
                                     "command": command, "env": check.get("env", {}), "logSha256": digest(log)})
            print(f"{name} round {args.round:02d} {args.phase}: {check['id']} {'PASS' if passed else 'FAIL' if valid else 'INVALID'}", flush=True)
        report["products"][name] = result
    if report["products"]["Typora"]["fixtures"] != report["products"]["Obsidian"]["fixtures"]:
        raise ValueError("Product fixtures differ")
    for root in roots.values():
        write_json(root / RECORDS / "evidence" / f"{args.round:02d}.{args.phase}.json", report)
    print(f"Focused score: {score(report)}; regression guards: {guards_pass(report)}")


def record(args):
    roots = products(args.peer)
    ledger = read_json(ROOT / RECORDS / "rounds.json")
    if args.round != len(ledger["rounds"]) + 1:
        raise ValueError("Rounds must be recorded exactly once in order")
    evidence = ROOT / RECORDS / "evidence"
    before = read_json(evidence / f"{args.round:02d}.before.json")
    candidate = read_json(evidence / f"{args.round:02d}.candidate.json")
    decision = decide(before, candidate)
    retained = candidate if decision == "accepted" else read_json(evidence / f"{args.round:02d}.retained.json")
    if decision == "rejected" and (retained["state"] != before["state"] or score(retained) != score(before)):
        raise ValueError("Rejected candidate did not restore the measured incumbent")
    if retained["planHash"] != before["planHash"] or not guards_pass(retained):
        raise ValueError("Retained state lacks valid regression evidence")
    if ledger["rounds"] and ledger["rounds"][-1]["retainedState"] != before["state"]["sha256"]:
        raise ValueError("Incumbent chain broken")
    if not ledger["rounds"] and ledger["baselineState"] != before["state"]["sha256"]:
        raise ValueError("Initial incumbent differs from the measured baseline")
    if any(state(root) != retained["state"] for root in roots.values()):
        raise ValueError("Current shared modules do not match the retained trial")
    plan = read_json(ROOT / RECORDS / "plans" / f"{args.round:02d}.json")
    ledger["rounds"].append({"round": args.round, "utc": datetime.now(timezone.utc).isoformat(),
                            "hypothesis": plan["hypothesis"], "decision": decision,
                            "beforeScore": score(before), "candidateScore": score(candidate),
                            "beforeState": before["state"]["sha256"], "candidateState": candidate["state"]["sha256"],
                            "retainedState": retained["state"]["sha256"]})
    for root in roots.values():
        write_json(root / RECORDS / "rounds.json", ledger)
    print(f"Recorded round {args.round:02d}: {decision}; score {score(before)} -> {score(candidate)}")


def verify(args):
    roots = products(args.peer)
    ledger = read_json(ROOT / RECORDS / "rounds.json")
    if ledger != read_json(args.peer / RECORDS / "rounds.json"):
        raise ValueError("Peer ledger differs")
    if not 0 <= len(ledger["rounds"]) <= ledger["targetRounds"] == 50:
        raise ValueError("Invalid round count")
    previous = ledger["baselineState"]
    for expected, entry in enumerate(ledger["rounds"], 1):
        if entry["round"] != expected or previous and entry["beforeState"] != previous:
            raise ValueError("Round order/state chain broken")
        before = read_json(ROOT / RECORDS / "evidence" / f"{expected:02d}.before.json")
        candidate = read_json(ROOT / RECORDS / "evidence" / f"{expected:02d}.candidate.json")
        plan_path = RECORDS / "plans" / f"{expected:02d}.json"
        if before["planHash"] != file_hash(ROOT / plan_path) or file_hash(ROOT / plan_path) != file_hash(args.peer / plan_path):
            raise ValueError("Recorded plan was modified or differs between products")
        if decide(before, candidate) != entry["decision"]:
            raise ValueError("Recorded decision differs from measured fitness")
        retained = candidate if entry["decision"] == "accepted" else read_json(ROOT / RECORDS / "evidence" / f"{expected:02d}.retained.json")
        if retained["state"]["sha256"] != entry["retainedState"]:
            raise ValueError("Retained evidence/state differs")
        if args.complete:
            for name, root in roots.items():
                commits = subprocess.check_output(["git", "log", "--format=%H", "--fixed-strings", "--grep", f"Core hill climb round {expected:02d}:"], cwd=root, text=True).splitlines()
                if len(commits) != 1:
                    raise ValueError("Missing or duplicate historical round commit")
                revision = commits[0]
                identity = subprocess.check_output(["git", "show", "-s", "--format=%an <%ae>|%cn <%ce>", revision], cwd=root, text=True).strip()
                if identity != "A-BenLi06 <ben_li06@outlook.com>|A-BenLi06 <ben_li06@outlook.com>":
                    raise ValueError("Historical round author/committer identity differs")
                historical_ledger = json.loads(subprocess.check_output(["git", "show", revision + ":docs/core-hillclimb/rounds.json"], cwd=root).decode("utf-8-sig"))
                if len(historical_ledger["rounds"]) != expected or historical_ledger["rounds"][-1] != entry:
                    raise ValueError("Historical commit does not contain this round's recorded decision")
                for file, checksum in dict(retained["state"]["files"], **retained["products"][name]["fixtures"]).items():
                    data = subprocess.check_output(["git", "show", revision + ":" + file], cwd=root).decode("utf-8-sig")
                    if digest(data) != checksum:
                        raise ValueError("Historical fixture/core hash mismatch: " + file)
        previous = entry["retainedState"]
    if previous and any(state(root)["sha256"] != previous for root in roots.values()):
        raise ValueError("Current core differs from last retained state")
    if args.complete and len(ledger["rounds"]) != 50:
        raise ValueError("Completion requires all 50 rounds")
    print(f"PASS {len(ledger['rounds'])}/50 ordered, evidenced hill-climb rounds")


def self_test():
    def trial(passed, guard=True, implementation="a"):
        return {"planHash": "p", "state": {"sha256": implementation}, "products": {name: {"fixtures": {"f": "h"}, "checks": [
            {"id": "target", "kind": "target", "valid": True, "passed": passed, "cases": [{"id": "x", "passed": passed}]},
            {"id": "guard", "kind": "guard", "valid": True, "passed": guard, "cases": []}]} for name in ("Typora", "Obsidian")}}
    assert decide(trial(False), trial(True, implementation="b")) == "accepted"
    assert decide(trial(True), trial(True, implementation="b")) == "rejected"
    assert decide(trial(False), trial(True, False, "b")) == "rejected"
    assert decide(trial(False), trial(True)) == "rejected"
    partial = trial(True, implementation="b")
    partial["products"]["Obsidian"]["checks"][0]["cases"][0]["passed"] = False
    assert decide(trial(False), partial) == "rejected"
    invalid = trial(True, implementation="b")
    invalid["products"]["Typora"]["checks"][0]["valid"] = False
    for candidate in (invalid, dict(trial(True), planHash="other")):
        try:
            decide(trial(False), candidate)
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid comparisons must fail")
    print("PASS hill-climb improvement, tie, regression, unchanged-state and invalid-trial controls")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("trial", "record", "verify", "self-test"))
    parser.add_argument("--peer", type=Path)
    parser.add_argument("--round", type=int)
    parser.add_argument("--phase", choices=("before", "candidate", "retained"))
    parser.add_argument("--complete", action="store_true")
    args = parser.parse_args()
    if args.command in ("trial", "record") and (args.round is None or not 1 <= args.round <= 50):
        parser.error("A round from 1 through 50 is required")
    if args.command == "trial" and not args.phase:
        parser.error("A trial phase is required")
    {"trial": run_trial, "record": record, "verify": verify, "self-test": lambda _: self_test()}[args.command](args)


if __name__ == "__main__":
    main()
