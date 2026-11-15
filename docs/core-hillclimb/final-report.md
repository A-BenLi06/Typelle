# Fifty-round shared editor refinement

Recorded at 2026-11-15T00:14:30.834211+00:00 (local 2026-11-15T08:14:30.834211+08:00).

Exactly **50/50** hill-climb rounds were measured and committed in both repositories: **49 accepted and 1 rejected**. Round 21 was rejected and its incumbent restored. No round 51 was started. Both products retain shared EditorCore 1.8.0, their own adapters and settings, and the same shared module, catalog and highlighter bytes.

The shipped highlight.js 9.18.5 bundle contains **185 modules and 161 upstream aliases**. Final validation passed every module/alias lookup and 25 explicit grammar, token and multiline samples through both adapters. These are packaged highlighter modules and common editing rules, not complete semantic parsers for every language. The original language-expansion batch and source-mode scope are documented in [Code language editing coverage](../editor-code-languages.md).

## Resulting editing behavior

- Shared input planning respects configured bracket pairing and indentation, selection direction, closer traversal, empty-pair deletion, composition ownership and editor/document lifetime.
- Common newline rules now distinguish pending bodies from completed inline constructs; examples include Nim object/enum declarations, CoffeeScript inline suites, Ruby/Julia/Lua blocks and Makefile recipe settings.
- Comment and string boundaries preserve active code: nested comments, raw/verbatim/doubled-quote strings, JavaScript/TypeScript regexp and division positions, MATLAB standalone block delimiters, Fortran exclamation comments, both PHP line markers and Dockerfile comment-line boundaries have independent fixtures.
- Edited fenced blocks preserve unchanged source rows, info spelling, line endings and original closure. New logical body rows receive the retained outer fence indentation; delimiters grow when required to keep new body lines inside the block.

## Final verification

The broad runner used `SKIP_UWP_BUILD=1`. Debug x64 builds ran separately with **MSBuild 14**, without VS/DTE debugging. Browser replay verifies editing integration; it does not establish native EdgeHTML input or real Windows IME behavior.

| Check | Typora | Obsidian |
| --- | --- | --- |
| Broad validation suite | PASS | PASS |
| Policy fixtures without highlighter | 185/185 | 185/185 |
| Full rendered code replay | 226/226 | 226/226 |
| Full source code replay | 207/207 | 207/207 |
| DOM refinement contracts | 22/22 | 22/22 |
| Rendered replay without beforeinput | 45/45 | 45/45 |
| Source replay without beforeinput | 44/44 | 44/44 |
| Debug x64 build | PASS | PASS |
| AppX web resources matched to source | 73 | 72 |
| Native keyboard acceptance | Environment unavailable | Environment unavailable |

The broad suite also passed harness failure controls, command execution, transactions, selection/input/structure, source-work bounds, syntax/history, async ownership, host source, browser smoke and parser checks. Scoped ES5 parsing passed for shared core, catalog and the full highlighter. This is not a whole-app ES5 claim: app.js retains a pre-existing Unicode code-point escape. Current native build coverage is Debug x64; other configurations were not rebuilt for this final audit.

## Native attempt and remaining host claim

Both installed development packages report `Status=Ok` and point to the audited Debug AppX folders. Fresh unique windows were selected and rehydrated, activated and observed through `@oai/sky`; refreshed-selection retries and the unified native app interface were also attempted. Accessibility was unavailable for both windows. Capture returned `window capture timed out: timed out waiting on channel`; the first Typora capture returned `FrameArrived timed out: timed out waiting on channel`.

No native keyboard fixture or test text was sent. Focus, current running JavaScript identity, native pairing/indentation, caret/history, layout and real Windows IME remain **unverified**. The current running pages were not cold-restarted during this audit. The interface failures do not establish that either application is unresponsive. A working native observation and focus/readback path is required to establish that host claim. The source coloring overlay and nested source-container editing remain separate scopes from the shipped top-level fenced-code planner.

## Evidence and audit integrity

The [ordered ledger](rounds.json), [frozen plans](plans/50.json), round evidence and [final evidence](final/evidence.json) retain the decisions, commands, counts, resource hashes and limitations. Scores compare only the same frozen targets within a round; different round scores use different fixtures and are not a single global accuracy metric.

The initial final-summary collector read the normal `source.json` artifact for the source fallback step. Before committing the report, its counts and hashes were repaired from the completed `source-fallback.json` run after verifying all 44 selected IDs, passed results, `beforeinput=false` and the current-run timestamp. Implementation, fixtures and executed tests were not changed.

Round 45 archived an invalid serialized-fixture helper run, then repaired the helper without changing case IDs or expected values. The subsequent unrecordable measurements had two reproduced fence failures incorrectly classified as incumbent guards. Those same assertions were repartitioned into repair targets, and the incumbent and identical candidate were fully rerun with an unchanged oracle. Only the valid **0 to 12** comparison was recorded. Other archived exploratory runs do not count as additional rounds.

`python -X utf8 tools/core-hillclimb.py verify --complete --peer C:/Users/ben_l/Documents/Coding/obsidian-uwp-wt` passed all 50 rounds, both historical commits per round, retained implementation/fixture hashes, the state chain and author/committer identities. Every completed round uses **A-BenLi06 <ben_li06@outlook.com>**. Both walkthroughs record machine-generated UTC timestamps and explicit local offsets. The peer's 24 pre-existing untracked test directories were preserved.

| Product | Round 50 source commit | Asset token |
| --- | --- | --- |
| Typora | 511d581d4894 | assets-45a2aa282340fe279a295e3f |
| Obsidian | 14bbab85eb90 | assets-4f0f2e8f5516839ab8d8fd39 |

Retained shared-state SHA-256: `15fc57ac730b776c77be9ef825c8c5e03eae5032cf5f81689b1a029926d0e1dc`.

## Ordered round decisions

| Round | Decision | Before | Candidate |
| --- | --- | ---: | ---: |
| [01](plans/01.json) | accepted | 0 | 12 |
| [02](plans/02.json) | accepted | 0 | 12 |
| [03](plans/03.json) | accepted | 0 | 12 |
| [04](plans/04.json) | accepted | 0 | 12 |
| [05](plans/05.json) | accepted | 0 | 18 |
| [06](plans/06.json) | accepted | 2 | 4 |
| [07](plans/07.json) | accepted | 0 | 2 |
| [08](plans/08.json) | accepted | 0 | 2 |
| [09](plans/09.json) | accepted | 0 | 2 |
| [10](plans/10.json) | accepted | 0 | 2 |
| [11](plans/11.json) | accepted | 0 | 2 |
| [12](plans/12.json) | accepted | 0 | 2 |
| [13](plans/13.json) | accepted | 0 | 2 |
| [14](plans/14.json) | accepted | 0 | 2 |
| [15](plans/15.json) | accepted | 0 | 2 |
| [16](plans/16.json) | accepted | 0 | 2 |
| [17](plans/17.json) | accepted | 0 | 2 |
| [18](plans/18.json) | accepted | 0 | 2 |
| [19](plans/19.json) | accepted | 0 | 2 |
| [20](plans/20.json) | accepted | 0 | 2 |
| [21](plans/21.json) | rejected | 6 | 10 |
| [22](plans/22.json) | accepted | 10 | 18 |
| [23](plans/23.json) | accepted | 0 | 12 |
| [24](plans/24.json) | accepted | 0 | 12 |
| [25](plans/25.json) | accepted | 0 | 12 |
| [26](plans/26.json) | accepted | 0 | 12 |
| [27](plans/27.json) | accepted | 0 | 12 |
| [28](plans/28.json) | accepted | 0 | 12 |
| [29](plans/29.json) | accepted | 0 | 12 |
| [30](plans/30.json) | accepted | 0 | 12 |
| [31](plans/31.json) | accepted | 0 | 12 |
| [32](plans/32.json) | accepted | 0 | 12 |
| [33](plans/33.json) | accepted | 0 | 12 |
| [34](plans/34.json) | accepted | 0 | 18 |
| [35](plans/35.json) | accepted | 8 | 12 |
| [36](plans/36.json) | accepted | 4 | 12 |
| [37](plans/37.json) | accepted | 8 | 18 |
| [38](plans/38.json) | accepted | 8 | 12 |
| [39](plans/39.json) | accepted | 0 | 4 |
| [40](plans/40.json) | accepted | 20 | 30 |
| [41](plans/41.json) | accepted | 14 | 30 |
| [42](plans/42.json) | accepted | 8 | 12 |
| [43](plans/43.json) | accepted | 14 | 36 |
| [44](plans/44.json) | accepted | 0 | 12 |
| [45](plans/45.json) | accepted | 0 | 12 |
| [46](plans/46.json) | accepted | 18 | 54 |
| [47](plans/47.json) | accepted | 46 | 60 |
| [48](plans/48.json) | accepted | 8 | 18 |
| [49](plans/49.json) | accepted | 10 | 18 |
| [50](plans/50.json) | accepted | 16 | 36 |
