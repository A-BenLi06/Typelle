# Fifty-round shared-core hill climb

The requested objective is to design and execute exactly 50 refinement rounds for the shared editor core. The run starts at Typora `5eb421c` / Obsidian `0719ea4`, with EditorCore 1.7.0. Setup and final verification are outside the numbered rounds. The [acceptance workflow](editor-acceptance-workflow.md) still defines editing evidence.

## Search method

Use first-improvement hill climbing over small, reviewable core changes. The state is the complete set of shared JavaScript modules. Each round chooses a distinct behavior boundary or implementation hypothesis, adds an independent oracle where necessary, freezes the check plan and fixtures, measures the incumbent, implements one neighboring candidate, and measures it on the same checks through both products.

The fitness comparison has a fixed priority: preserve all established contracts, then increase the number of passing focused contract checks. Work bounds can be focused contracts when they measure actual serializer or lifecycle operations and also verify source/selection correctness. Timings are diagnostic; shorter code, renamed variables, arbitrary run counts and a passing test with no relevant assertion do not establish improvement.

Accept a candidate only when both products pass every regression guard and every focused target, its focused pass count strictly increases, the frozen fixtures/check plan match the incumbent trial, and shared implementation bytes actually change. Reject ties, regressions and ineffective changes. Restore only the candidate's core edits on rejection; retain useful test evidence. An assertion failure in an executed target is a measured failure. A missing result, wrong case set, timeout, runtime harness failure or zero cases is an invalid trial and cannot complete a round.

This compares candidates on identical observations within each round. The regression corpus grows monotonically as boundaries are discovered; earlier accepted contracts remain guards. Expectations are not weakened to accommodate a candidate. Fifty rounds do not mean fifty forced code changes or proof that the entire editor is optimal.

## Execution and records

`tools/core-hillclimb.py` runs the frozen plans, checks result identity and computes the accept/reject decision. `docs/core-hillclimb/plans/NN.json` describes each neighborhood; `evidence/NN.before.json`, `NN.candidate.json` and, for rejected candidates, `NN.retained.json` hold public synthetic-case evidence. `rounds.json` records the ordered decisions and state hashes. Full process logs and temporary incumbent copies stay in ignored `artifacts/core-hillclimb/`.

Each completed round synchronizes shared modules, updates both resource identities when core assets change, records machine-generated UTC and local offset in each walkthrough, and commits both repositories as A-BenLi06 for author and committer. Each round's commit message contains `Core hill climb round NN:` so the final verifier can inspect the historical fixture and core hashes without circular self-references in the records.

Use PowerShell 7 to invoke the controller from the main repository, passing the authorized peer explicitly:

```powershell
python -X utf8 tools/core-hillclimb.py self-test
python -X utf8 tools/core-hillclimb.py trial --round 1 --phase before --peer C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt
python -X utf8 tools/core-hillclimb.py trial --round 1 --phase candidate --peer C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt
python -X utf8 tools/core-hillclimb.py record --round 1 --peer C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt
python -X utf8 tools/core-hillclimb.py verify --peer C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt
```

For rejection, restore the incumbent and run the `retained` phase before recording. `verify --complete` additionally requires exactly 50 ordered rounds and historical commits in both repositories. Native input or package claims require their own evidence; browser replay is not native EdgeHTML/IME acceptance. Known capture limitations do not prevent independent core refinement.
