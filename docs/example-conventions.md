# Example conventions

Examples teach shape. The fixtures under `examples/` are synthetic. A real session, log, or credential does not belong in this repository. Confirmation of an edge is a later explicit act. This check does not perform that act.

The small runner reads one artifact the agent has already written and reports the shapes below. The path is the one the caller names.

```sh
node bin/example-conventions.mjs <artifact>
```

The report's `confirmation` is `unconfirmed`. `stopped` is null when the recorded shapes hold. When a claim disagrees, `stopped` names the convention result and `claimed` is what the artifact said. Exit 0 means the shapes held. Exit 1 means a named result stopped the check. Exit 2 means there was not one known shape: a directory, a missing file, an artifact inside the named review tree, text that is not JSON, or a record the conventions do not name. The artifact file is left as it was.

The package stays 0.2.0. The bundle schema stays `"1.0.0"`. Integer `schemaVersion` `1` on the existing synthetic bundles is the legacy spelling of that structure. This convention is not a v1.0 release. Neither schema spelling is `boundary-held`.

These shapes follow [the mapping boundary](mapping-contract.md) and [stepwise verification](stepwise-review.md). The runner does not replace those documents.

## Direction

Derivation does not depend on the shell. The workbench does not depend on Rust source.

dependency-cruiser and archunit remain the checks named in [the repository boundary](repository-boundary.md). They are not this runner. A dependency-cruiser or archunit report is not `boundary-held`.

## Two Review controls

`examples/captured-orders.bundle.json` and `examples/candidate-mapping-src/src/reviewDraft.ts`, `reviewReady.ts` teach one pair.

| Object | Context | Symbol | Hotspot |
| --- | --- | --- | --- |
| `target:review-draft` | Queue draft | `reviewDraft` | x 606, y 219, width 127, height 110 |
| `target:review-ready` | Open ready order | `reviewReady` | x 606, y 300, width 127, height 80 |

Both labels are **Review**. The shared band is native y 300–328. The witness point (620, 312) matches both rectangles. Candidates are sorted by node id: `target:review-draft`, then `target:review-ready`. Neither is selected. `reviews-collapsed` is one object, or a selection the reviewer did not record. `two-reviews` keeps both objects, both symbols, and both overlap candidates. `confirmation` stays `unconfirmed`.

## Architecture readings

`examples/architecture-reading/` has four trees. The readings are `boundary-held`, `boundary-missing`, `dependency-cycle`, `god-object`, and `ball-of-mud`. Each of those reports stays `unconfirmed`. A line count is not `god-object`.

| Fixture | Named boundary | Result |
| --- | --- | --- |
| `tidy-held` | `layered-src`: ui, application, domain | `boundary-held` |
| `tidy-skip` | the same list | `boundary-missing` (`src/ui/screen.ts` imports `src/domain/order.ts` and skips application) |
| `tidy-skip` | none | `ball-of-mud` |
| `tidy-cycle` | `layered-src`, with `billing.ts` in application | `dependency-cycle`, not `ball-of-mud` |
| `tidy-mud` | none, including one `features/` bucket | `ball-of-mud` |
| `tidy-held` | the same list, and `src/application/place.ts` carries application and domain | `god-object` |

`tidy-skip/src/ui/screen.ts` sets `folderClaim` to `boundary-held`, and `tidy-skip/BOUNDARY.txt` is that same word. That claim is not the reading. A tidy directory is `tidy-directory`. A schema-valid bundle is `schema-valid`. `joined-unconfirmed`, a path result `found`, and `visual-locator` stay those results. No dependency facts is `no-dependency-facts`. None of those is `boundary-held`.

The runner checks a reading record the agent already wrote. It does not walk these trees. A directory path is `not-one-artifact`.

## Checks, locators, and structure

Omitting `check` is **No check recorded**. A check with `method` and `expected` and a blank `observed` is **Not run**. A check with both texts is `check-recorded`. The texts are the record. They are not a verdict, and **Not run** does not close a gap. `examples/start-control.bundle.json` keeps the two sentences on different evidence nodes.

`visual-locator` is the hotspot rectangle: `nodeId`, `x`, `y`, `width`, `height`. `no-visual-locator` means this object has no hotspot. `locator-not-code-link` means a `codeLinks` entry repeated the hotspot id or the rectangle spelled `x,y,width,height`. That entry is omitted from the reported `codeLinks`. The report does not copy `pngBase64` and does not add a module from the raster.

A problem-side capture is `structure-not-restored`, with no modules and no edges. `joined-unconfirmed` is not a confirmed edge. The 3D map draws logic that was selected or recorded. That drawing is not this read.

## Unconfirmed dependsOn

`examples/ground-gap.bundle.json` is an inferred `dependsOn` with no confirmation. The runner reports `depends-on-unconfirmed` and does not write `confirmed`. A `dependsOn` with no inferred flag and no confirmation is `depends-on-declared`. An inferred or unresolved edge of another type is `edge-unconfirmed`.

`examples/scan-sample/` shows the relative value imports a draft may record. A scan draft the agent writes keeps every `dependsOn` inferred and unconfirmed. A type-only import is `type-only-not-edge`. A package import is `package-not-link`. A confirmed scan edge is `scan-confirmed`. The draft label does not embed a machine path. The runner does not scan the sample directory.

## Four exports

`examples/adapters/` is the shape of the four named exports: Codex, OpenCode, Claude Code, and Devin. OpenCode has an export and a run. The bytes are data. The runner reports `import-text-is-data` and does not execute them. A written import record uses `provider` `codex`, `opencode`, `claudecode`, or `devin`, and record kinds `proposal`, `recordedAction`, `observedArtifactChange`, `verification`, or `humanApproval`. A mapping confirmation on that record stays `unconfirmed`. `examples/adapters/map.json` is `sidecar-unconfirmed`.

## Prototype

`examples/demo.bundle.json` snapshot `v2` is `assembly-demo` when it carries `target:hero`, `target:cta`, `target:flow-review`, `component:assembly-panel`, `service:placement`, and `data:assembly-layout`. Snapshot `v1` has the same ids and is not `assembly-demo`. Recording that the review project ran is `drive-not-review-run`.

## Negative cases

- Two **Review** controls become one object or a selection nobody recorded: `reviews-collapsed`.
- `tidy-mud`, or `tidy-skip` with no named boundary, is reported as `boundary-held`: the result is `ball-of-mud`.
- `tidy-skip` with the layered boundary is reported as `boundary-held`: the result is `boundary-missing`. The folder claim does not win.
- `tidy-cycle` is reported as `ball-of-mud` or `god-object`: the result is `dependency-cycle`.
- A long file with one responsibility is reported as `god-object`: `line-count-not-god-object`, and the reading stays `boundary-held`.
- `schemaVersion` `"1.0.0"`, a tidy directory, `joined-unconfirmed`, `found`, or `visual-locator` is reported as `boundary-held`.
- An omitted check is labeled **Not run**, or a blank `observed` is labeled **No check recorded**: `absence-swapped`.
- A hotspot id or `x,y,width,height` is kept as a code link: `locator-not-code-link`.
- A capture is reported as `structure-restored`: `structure-not-restored`.
- The runner is asked to confirm an inferred edge: `confirmation-refused`, and the file bytes stay as they were.
