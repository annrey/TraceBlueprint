# Logic construction

How a behavior is built so a wrong success stays a different result from the right one. These are defaults taken from the tree. Break one on purpose and write why next to the change.

The list shape — a short named rule, the place it already lives, and a check — follows [icm-architect](https://github.com/RinDig/icm-architect). The rules below are this repository's. Read [the mapping boundary](mapping-contract.md) and [stepwise verification](stepwise-review.md) for the full contracts. This file points at them.

## Invariants

1. **Leave the target untouched.** Default mapping reads the artifact or source the user selected. It does not inject a script, add an SDK, edit the target, attach a debugger, or execute imported HTML. `scan` drafts a bundle from a TypeScript or JavaScript tree and does not run that tree. `readArchitecture` reads selected source texts and returns its report. It does not write the reading back into the selected tree. The runnable demo is the synthetic assembly. `isAssemblySnapshot` in `web/src/assembly.ts` requires preview mode `assembly-demo`, snapshot `v2`, and the built-in assembly node ids. A note cannot confirm a code link: `AnnotationTask` fixes `confirmsEdge` to `false` in `web/src/board.ts`. The confinement trial in `src/sandbox.rs` is off by default. It is not mapping, and it does not execute the selected tree.

2. **Name the result. Keep independent outcomes separate.** The implementations already use distinct names:

   | Place | Names | What a boolean success would hide |
   | --- | --- | --- |
   | Assembly observation, `web/src/assembly.ts` | `overlap`, `no-edge-contact`, `placed` | An overlapping candidate installed on the board |
   | Path query, `web/src/path-query.ts` | `found`, `no_path`, `inferred_only` | An unconfirmed `calls` chain treated as a declared path |
   | Problem structure, `web/src/problem-structure.ts` | `structure-restored`, `structure-partial`, `structure-not-restored` | A joined graph of three ids read as the project tree |
   | Visual evidence, `src/main.rs` | `visual-locator`, `no-visual-locator`, `locator-not-code-link` | A frame rectangle reported as a `codeLinks` path or symbol |
   | Architecture reading, `web/src/architecture-reading.ts` | `boundary-held`, `boundary-missing`, `dependency-cycle`, `god-object`, `ball-of-mud` | A tidy directory, a schema-valid bundle, `joined-unconfirmed`, a found path, or `visual-locator` read as a held boundary |
   | Record objects, `bin/sandbox.mjs` | `reviews-joined`, `review-file`, `wiki-page`, `variable`, `wiki-absent`, `variable-absent` | An unnamed wiki page or variable scanned in and reported as `wiki-page` or `variable` |
   | Trial confinement, `src/sandbox.rs` | `sandbox-off`, `sandbox-held`, `sandbox-refused` | `--mode on` with the throwaway directory inside the target reported as held |
   | Finding save, `web/src/finding-store.ts` | `saved`, `rejected`, `uncertain` | A lost POST acknowledgement treated as a stored finding |
   | Board save, `web/src/board.ts` | `saved`, `conflict`, `unavailable` | A note that changed since it was read, overwritten |
   | Archive read, `src/findings.rs` | bytes, `Missing`, `Unreadable`, `DigestMismatch` | An unreadable file reported as a missing archive |
   | Review links, `src/main.rs` | `directLinksFound`, `noDirectLinks` | Exit 0 read as support when `linkedRecordIds` is empty |
   | Bundle bytes, `src/main.rs` | `verified`, `legacyUnverified` | Matching ids without a digest treated as the original bytes |
   | Evidence row, `web/src/compare.ts` | `confirmed`, `candidate`, `adjacent` | A documentation edge presented as support |
   | Review checklist, [stepwise verification](stepwise-review.md) | **Verified**, **Failed**, **Unknown / not run**, **Not applicable** | A later reproduction presented as the original run |

   `ReadingLine` in `web/src/reading.ts` keeps both `basis` (`confirmed`, `declared`, `unconfirmed`) and `confirmed`. The boolean is true only when `basis` is `confirmed`. A declared link stays declared.

3. **Confirm a mapping only by an explicit act.** `edgeState` in `web/src/graph.ts` is `confirmation.state` when that object is present, otherwise `inferred` when the origin flag is set, otherwise `declared`. `isUnconfirmedEdge` is `inferred`, `unresolved`, or `stale`. An explicit `confirmed` state overrides the origin flag, and the flag stays so the origin remains visible. `trace` and `candidates` do not walk an unconfirmed edge as a dependency. Two controls with the same label stay distinct by node id and `contextLabel`, as in the captured-orders fixture described in the mapping contract.

4. **Keep composition, logic, and evidence in separate groups.** `edgeGroup` classifies `dependsOn`, `readsFrom`, and `calls` as logic, and `supportedBy`, `derivedFrom`, `affects`, `documentedBy`, `recordedIn`, and `performedBy` as evidence. Anything else is `other` in the viewer. Rust stores `type` as the closed `Relation` enum in `src/main.rs`, so a bundle that validates has one of those nine types. `Relation::accepts` checks endpoint kinds for `documentedBy`, `recordedIn`, and `performedBy`. The other six relations accept any endpoint pair. A dependency does not confer provenance: the [classified graph](classified-graph.md) keeps a service call and a development record as different edges. Frontend composition in Inspect is spacing, color, or assets when those were recorded. Backend logic is links, confirmation, and source anchors.

5. **A locator records a place. It does not establish a call.** `sourceLabel` accepts one bounded single-line `source`. `hasLocator` is that label or a non-empty `codeLinks` list. `anchorHint` says the anchor is recorded. `codeLinks` and `pluginData` render in the Inspector and stay out of `review` output and exported findings. `validate --source-root` reports syntactic presence. The mapping contract records that a `resolved` reference is not proof of revision, authenticity, or execution. A frame hotspot is a different place. `visualEvidence` on `inspect` and `review` names it `visual-locator`, `no-visual-locator`, or `locator-not-code-link`. The rectangle is not a `codeLinks` entry.

6. **Bind a check to one revision.** A `check` object is `{revision, method, expected, observed}` on an evidence node, and `revision` names a snapshot in the same bundle. Omitting `check` is **No check recorded**. A blank `observed` is **Not run** and does not close a gap. The viewer shows `expected` and `observed` as recorded text. `web/src/views/compare-panel.ts` states that recorded text is not a computed verdict.

7. **Use the same identity in every view.** Selection is the snapshot id plus the object id. `diffNodeFields` pairs counterparts by that id. A missing counterpart stays missing. Path highlighting uses `sameEdge`, which includes `edgeState`, so a confirmed edge and an inferred edge with the same endpoints are not the same link.

8. **Build the negative case where the wrong outcome can look like success.** `isDeclaredPath` in `web/src/path-query.ts` requires every edge to be a confirmed or declared `calls` edge. An unconfirmed path fails that check and stays `inferred_only`. `verified_archive` in `src/findings.rs` separates a missing file, an unreadable file, and a digest mismatch. Stepwise verification asks for the same kind of case on a review.

## Where the tree disagrees

| What differs | Dominant pattern to follow | What remains |
| --- | --- | --- |
| Unconfirmed edges in a drawing versus a dependency walk | Evidence and impact claims follow `trace`, `candidates`, and `Edge::is_unconfirmed`: an unconfirmed link is a candidate, not a dependent. | `neighborhood` in `web/src/graph.ts` draws recorded edges of the selected filter, including unconfirmed ones, so the map can show them. The 2-hop slice is a picture of the recorded graph. It is not the dependency result. |
| Five-way link label | TypeScript `edgeState` is the display label (`confirmed`, `unresolved`, `stale`, `inferred`, `declared`). Both sides agree on `is_unconfirmed` / `isUnconfirmedEdge`. | [Relation consistency](relation-consistency.md) names a Rust `Edge::edge_state`. The method in `src/main.rs` is `Edge::is_unconfirmed`. There is no five-way Rust enum. Change the predicate on both sides together. |
| Custom edge types | A validated bundle uses the nine `Relation` variants. | The viewer's `edgeGroup` still has an `other` bucket for a string outside that set. The [3D standard](3d-logic-graph-standard.md) draws that bucket dotted. Do not add a tenth relation in TypeScript alone. |
| Legacy evidence verbs | New writing uses the verbs in the classified-graph table. | `supportedBy`, `derivedFrom`, and `affects` remain accepted. `affects` is stored evidence → target, and `trace` flips it during a walk. |

## Check

State the outcome, the allowed side effect, and the named results before changing the logic. Then run the smallest check that can fail when the wrong name is returned.

**Negative case.** Given only an inferred `calls` edge from the selected object to the right service, the path result is `inferred_only` with empty `nodes` and `edges`. `found` would name the service and still be the wrong result. `web/src/path-query.ts` rejects that payload in `isDeclaredPath`. A green render of the service name does not repair the status.

A problem-side capture read by `readProblemStructure` is `structure-not-restored`, with empty modules and edges. The plausible joined graph — `module:index.html` `dependsOn` `module:src/main.tsx`, and a region `calls` that module — is the same shape for two different trees. Returning those ids as `structure-restored`, or as the present set of `structure-partial`, would be the wrong result. The 3D map still draws logic the snapshot selected or recorded. That drawing is not this read.

A hotspot read as visual evidence is `visual-locator` with the rectangle, or `no-visual-locator` when that object has no hotspot. A `codeLinks` entry whose path or symbol is the hotspot id, or the rectangle spelled `x,y,width,height`, is `locator-not-code-link`. `visual-locator` would keep that entry and still be the wrong result. `inspect` omits the entry. The report does not copy `pngBase64` and does not add a module from the raster.

A tidy `src/ui`, `src/application`, `src/domain` tree whose screen imports domain directly is `boundary-missing`. The same shape with an allowed cycle is `dependency-cycle`, and that cycle is not `ball-of-mud`. A tidy `features/` tree with no named boundary is `ball-of-mud`. `boundary-held` would accept the folders and still be the wrong result. A capture with no dependency facts stays `structure-not-restored`. The reading stays `unconfirmed`, is not a `Relation`, and is not written into the selected tree. A long file with one responsibility is not `god-object`.

Named review files, a wiki page, and a variable are objects in one unconfirmed record. `reviews-joined` keeps two or more review files. `wiki-page` and `variable` are those objects, and `not-a-run` keeps each of them off a run of the reviewed project. An unnamed wiki page is `wiki-absent`. An unnamed variable is `variable-absent`. Reporting either as `wiki-page` or `variable` because a directory listed it is `wiki-scanned` or `variable-scanned`. A name the user gave that is missing from the objects is `wiki-not-joined` or `variable-not-joined`. `wiki-absent` does not cover that miss. A confirmed edge on those objects is `confirmation-refused`. The record stays unconfirmed.

`sandbox` stays `sandbox-off` unless `--mode on` is explicit. `sandbox-held` requires that mode and a throwaway directory outside the target, opened as a directory capability. `--mode on` with the throwaway path inside the target is `sandbox-refused`. A mode value such as `ON`, `true`, or `sandbox` looks on and is still not the explicit mode. When that value names a throwaway path inside the target, the result is `sandbox-refused`. `sandbox-held` would accept the flag and still be the wrong result. The trial does not execute the target, inject into it, or call a provider. A problem-side capture stays `structure-not-restored`.

## Where the detail lives

- [Non-invasive mapping](mapping-contract.md) — read-only inputs, confirmation, locators, and scan drafts.
- [Stepwise verification](stepwise-review.md) — checklist labels and the worked review.
- [Relation consistency](relation-consistency.md) — the shared edge, locator, and parity rules.
- [Code conventions](code-conventions.md) — how those types and modules are written.
