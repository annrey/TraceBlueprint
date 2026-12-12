# Code conventions

How a change should be shaped so it matches this repository. These are defaults taken from the tree. Break one on purpose and write why next to the change. The [non-invasive mapping boundary](mapping-contract.md) and [stepwise verification](stepwise-review.md) stay in force; this file does not restate them.

The list shape — a short named rule, the place it already lives, and a check — follows [icm-architect](https://github.com/RinDig/icm-architect). The rules below are this repository's. Numbered workspace folders, `CONTEXT.md` contracts, and that project's other product rules are not adopted here.

## Invariants

1. **Two programs share one contract.** Rust in `src/` validates, scans, and serves. TypeScript in `web/src/` draws and derives. Shared judgments are written twice and pinned together. `Edge::is_unconfirmed` in `src/main.rs` and `isUnconfirmedEdge` in `web/src/graph.ts` are the pair for link confirmation. `tests/cli-http-parity.mjs` pins `path`, `impact`, and `index` across the CLI, HTTP, and the TypeScript traversal. A display-only change that needs the same meaning on both sides changes both sides.

2. **Imports stay at the top of the module.** TypeScript modules open with their imports. Rust modules do the same: `src/scan.rs` and `src/findings.rs` keep `use` above the first item. There is no `export default` under `web/src/`. New source imports are extensionless, as in `web/src/main.ts` (`from './state'`). Tests keep the `.ts` suffix because `web/package.json` loads them with Node's type stripper, and `web/test/graph.test.mjs` imports `../src/graph.ts`.

3. **Match the spacing of the file you are in, and use spaced TypeScript for a new file.** Most modules put spaces around `:` and `=`, including `web/src/inspector.ts`, `web/src/finding-store.ts`, and `web/src/views/detail.ts`. `cargo clippy --locked --all-targets -- -D warnings` is the Rust gate in `.github/workflows/ci.yml`. That workflow does not run rustfmt, and the repo has no rustfmt, Prettier, or ESLint config. `web/tsconfig.json` is `strict`. The web build is `tsc --noEmit && vite build`.

4. **Names follow the side they live on.** TypeScript functions and JSON fields are camelCase. Rust fields are snake_case and cross the JSON boundary with `#[serde(rename_all = "camelCase")]`, as on `ReviewReport` and `Confirmation` in `src/main.rs`. Multi-word TypeScript files are kebab-case (`finding-store.ts`, `path-query.ts`). Rust module files are snake_case (`path_query.rs`, `session_decisions.rs`). Object ids stay `kind:name` (`target:cta`, `service:placement`).

5. **A function result names the outcome.** The types already do this: `SaveOutcome` is `saved | rejected | uncertain` (`web/src/finding-store.ts`); `BoardSaveResult` is `saved | conflict | unavailable` (`web/src/board.ts`); `PathResult.status` is `found | no_path | inferred_only` (`web/src/path-query.ts`). `readArchitecture` is `boundary-held | boundary-missing | dependency-cycle | god-object | ball-of-mud` (`web/src/architecture-reading.ts`); a tidy directory, a schema-valid bundle, `joined-unconfirmed`, path `found`, and `visual-locator` stay those results. `recordObjectCheck` in `bin/sandbox.mjs` is `reviews-joined`, `review-file`, `wiki-page`, `variable`, `wiki-absent`, or `variable-absent`. An unnamed page or variable that was scanned into the record is `wiki-scanned` or `variable-scanned`. `judge` in `src/sandbox.rs` is `sandbox-off | sandbox-held | sandbox-refused`. The default is `sandbox-off`. `sandbox-held` is the explicit mode with the process confined outside the target. A mode that looks on and still touches the target is `sandbox-refused`. The CLI envelope uses `status` plus `error.code`. Stable codes are listed in [the CLI contract](cli-contract.md). New CLI failures use one of those codes. Scan helpers inside `src/scan.rs` still return `Result<T, String>`; the command boundary is what turns a failure into a code.

6. **A switch over a union ends in `never`.** Every `switch` under `web/src/` does this: `web/src/inspector.ts`, `web/src/viewpoint.ts`, `web/src/views/detail.ts`, and `web/src/views/path-copy.ts`. Rust matches are exhaustive because the enums are closed.

7. **Comments record a boundary.** They say which outcome must stay separate, as in the lost-acknowledgement note in `web/src/finding-store.ts` and the `affects` direction note in `web/src/graph.ts`. A comment that only repeats the next line is not the pattern.

8. **Tests use synthetic fixtures and the runners already in CI.** Web units are `web/test/*.test.mjs` under `node:test`. CLI contracts are `tests/*.mjs`. Rust units sit in `#[cfg(test)]` modules, with `tests/offline_walkthrough.rs` as the integration crate. Examples under `examples/` are synthetic. A test names the wrong outcome as well as the right one: `web/test/graph.test.mjs` checks that an empty `codeLinks` list produces "No source anchor recorded".

9. **Package version and bundle schema version are different numbers.** `Cargo.toml` and `web/package.json` are `0.2.0`. Writers emit bundle `schemaVersion` `"1.0.0"`. A convention change does not retag the repository and does not call the package v1.0. The gates for that release stay in [the RPD](rpd.md#v10-release-criteria).

10. **Derivation stays out of the DOM shell.** `web/src/inspector.ts` builds the detail model; `web/src/main.ts` and `web/src/views/` write the DOM. Command behavior in Rust lives in the module named for it (`scan`, `impact`, `findings`, `path_query`). The shared bundle types still live in `src/main.rs`.

## Where the tree disagrees

| What differs | Dominant pattern to follow | What remains |
| --- | --- | --- |
| Import suffix | Extensionless in source. 187 relative imports have no suffix; 32 use `.ts`, across 15 modules. | `web/src/canvas.ts`, `web/src/compare.ts`, and `web/src/viewpoint.ts` mix both forms in one file. `web/src/capture-join.ts` uses `.ts` for all four of its relative imports. The other `.ts` imports are consistent inside their file, including `web/src/inspector.ts`, `web/src/views/compare-panel.ts`, and `web/src/views/path-copy.ts`. Leave a file's suffix until that file is already being edited. Tests keep `.ts`. |
| TypeScript spacing | Spaced form for a new file. | `web/src/assembly.ts`, `web/src/capture.ts`, `web/src/impact.ts`, `web/src/mermaid.ts`, and `web/src/project-index.ts` are compact. `web/src/graph.ts` and `web/src/path-query.ts` mix both. Match the surrounding lines. |
| `use` placement | Top of the Rust module. | `src/main.rs` places `use sha2` and `use tower_http` after the strict-object deserializer. Leave that block in place. |
| File name case | kebab-case for a new multi-word TypeScript file. | `web/src/scene3dLayout.ts` is camelCase beside `web/src/scene3d.ts`. |
| Error type | A stable `error.code` at the CLI boundary. | `src/scan.rs` uses `Result<T, String>` internally. |
| Schema types | New bundle fields go on the structs in `src/main.rs`, with a TypeScript mirror in `web/src/graph.ts`. | Query logic stays in its own module. `src/main.rs` remains the schema home. |

Contract docs under `docs/` are English. The README keeps the bilingual feature list it already has.

## Check

Pick one new or edited function and name its result states before reading the implementation. A passing `tsc` run shows that the file parses. It does not show that two outcomes stayed separate.

**Negative case.** A boolean `saved` would report success for `SaveOutcome` `uncertain` and for `BoardSaveResult` `conflict`. Those are different results in `web/src/finding-store.ts` and `web/src/board.ts`. A change that collapses them fails this convention even when the tests that only check the happy path stay green.

## Where the detail lives

- [Repository boundary](repository-boundary.md) — the dependency direction for this repository and the checks that refuse a crossing.
- [Relation consistency](relation-consistency.md) — one edge lifecycle, one locator rule, CLI/HTTP parity.
- [CLI contract](cli-contract.md) — envelope, status, and error codes.
- [Stepwise verification](stepwise-review.md) — what to record when a change is reviewed.
- [Logic construction](logic-construction.md) — how those named results are built.
