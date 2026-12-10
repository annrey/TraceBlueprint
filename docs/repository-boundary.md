---
status: accepted
date: 2026-12-10
---

# Keep one binary and one workbench, and check the dependency direction

## Named default

`preview-provenance` stays one binary. Bundle types stay in `src/main.rs`. `preview-provenance-web` stays a separate workbench. The allowed direction is the table below. Passing this check is a result about this repository. It is not a report on a project the user selected, and it is not `structure-restored`.

| From | May depend on | Must not depend on |
| --- | --- | --- |
| `web/src/views/**`, `web/src/main.ts` | Derivation modules such as `graph.ts`, `path-query.ts`, `problem-structure.ts`, and `inspector.ts` | Rust source |
| `web/src/graph.ts`, `web/src/path-query.ts`, `web/src/problem-structure.ts`, `web/src/bundle-schema.ts` | Each other and the type modules beside them | `web/src/views/`, `web/src/main.ts`, `web/src/shell.ts`, and Rust `src/` |
| `src/main.rs` | Declaring each command `mod`, and calling `assets` to serve bytes from `web/dist` | Compiling `web/src` into the crate |
| `scan`, `confirm`, `capture`, `findings` | Bundle types declared in `src/main.rs`, including through `use super::` | `assets` |
| `assets` | Standard-library paths that locate `web/dist` bytes | `scan`, and the sources under `web/src` |

`impact`, `path_query`, and `project_index` already use axum. This check leaves that HTTP code where it is. The type import of `CameraPreset` from `scene3d.ts` in `web/src/state.ts` is outside this check and stays until that file is already being edited.

## Where it lives

This record is the decision. The binary and its command modules stay in `src/`. The workbench stays in `web/`. The checks live in `tests/repository_boundary.rs`, `web/.dependency-cruiser.cjs`, and `.github/workflows/ci.yml`. They run on this repository only. They are not installed into a selected project.

## Check

Two results are distinct. `direction-held` means the forbidden crossings below are absent. `direction-violated` means one of them is present. `check-unconfigured` means a selector matched nothing, so the check never judged the tree. A boolean pass would hide `check-unconfigured` inside `direction-held`.

dependency-cruiser, from `web/`, refuses:

- `src/graph.ts`, `src/path-query.ts`, `src/problem-structure.ts`, or `src/bundle-schema.ts` importing `src/views/`, `src/main.ts`, or `src/shell.ts`. A type import counts.
- Any import under `src/` whose resolved path lands in the Rust tree at `../src/`.

`npm --prefix web run boundary` is that check. Exit 0 is `direction-held`. A reported `derivation-not-shell` or `web-not-rust-src` error is `direction-violated`.

The archunit test refuses, after dropping edges whose only syntax is a parent `mod` declaration:

- `src/scan.rs`, `src/confirm.rs`, `src/capture.rs`, or `src/findings.rs` depending on `src/assets.rs`.
- `src/assets.rs` depending on `src/scan.rs`.

`cargo test --locked --test repository_boundary` is that check. `use super::` of a bundle type remains allowed. A `use` or path reference on a forbidden pair is `direction-violated`.

**Negative case.** `src/main.rs` already contains `mod scan` and `mod assets`. Judging that parent declaration as `direction-violated` would be the wrong result: it is the ownership edge of this one binary, and the direction is still `direction-held`. A `use` from `src/scan.rs` to `assets`, or from `src/assets.rs` to `scan`, is `direction-violated` even when the rest of the suite is green. An archunit selector that matches no file is `check-unconfigured`. Treating that miss as `direction-held` would be the wrong result.

An import from `web/src/graph.ts` into `web/src/views/`, `web/src/main.ts`, or `web/src/shell.ts` is `direction-violated`. So is an import under `web/src/` that resolves into Rust `src/`. Exit 0 on either edit would be the wrong result.

## Pointer

[AGENTS.md](../AGENTS.md) points here. The CI steps are named Repository boundary and sit beside `cargo clippy`, `cargo test`, and `npm --prefix web test` in `.github/workflows/ci.yml`. The same shape of named default, location, and check is used by [code conventions](code-conventions.md) and [logic construction](logic-construction.md).

## Context and Problem Statement

The repository is one process with one binary, plus a workbench that is built separately. Command modules reach bundle types through the parent module. The workbench reads bundle JSON and the loopback snapshot. It does not import `src/*.rs`. What dependency direction is allowed, and what does it cost to keep this shape?

## Decision Drivers

- The binary and the workbench already have this shape, and the shared bundle types already live in `src/main.rs`.
- A check has to fail when the direction is crossed. A tidy directory is not that check.
- The parent `mod` declarations are part of the single-binary layout. They are not a failure of this direction.
- The check stays in this repository's CI. It does not become a tool installed into someone else's project.

## Considered Options

- Keep the single binary and the separate workbench, and check the direction with dependency-cruiser and archunit.
- Split a library crate and move the bundle types out of `src/main.rs`.
- Reshape `web/src` into a `features/` tree.
- Add eslint-plugin-boundaries.

## Decision Outcome

Chosen option: "Keep the single binary and the separate workbench, and check the direction with dependency-cruiser and archunit", because that records the direction the tree already has and makes a crossing fail, without a new crate, a type move, or a new frontend layout.

### Consequences

- Good, because a shell import from the four derivation modules, a `web/src` import of Rust `src/`, or a forbidden `assets` edge fails in CI.
- Bad, because bundle types remain in `src/main.rs`, and command modules reach them with `use super::` or `crate::`.
- Bad, because `src/main.rs` still declares the command modules with `mod`. Those parent edges stay. They are not this check's failure.
- Bad, because the shared confirmation judgment is written twice: `Edge::is_unconfirmed` in `src/main.rs` and `isUnconfirmedEdge` in `web/src/graph.ts`. [CLI/HTTP parity](../tests/cli-http-parity.mjs) pins the two copies.
- Bad, because `src/assets.rs` locates `index.html` under `web/dist` at runtime. That path is byte lookup, not a dependency on `web/src`.

### Confirmation

`npm --prefix web run boundary` and `cargo test --locked --test repository_boundary`, both wired in `.github/workflows/ci.yml`. The archunit rule drops parent `mod` edges before it judges `assets`.

## Pros and Cons of the Options

### Keep the single binary and the separate workbench, and check the direction

The current process shape. dependency-cruiser covers the TypeScript direction. The archunit crate covers the Rust direction. This repository has no ESLint config.

- Good, because the check matches the modules that already exist.
- Good, because a crossing fails without rewriting either program.
- Bad, because the costs in the decision outcome remain.

### Split a library crate and move the bundle types out of `src/main.rs`

- Good, because command modules could name a library module instead of the parent binary.
- Bad, because this decision is the written direction, not a crate split. The types stay in `src/main.rs`.

### Reshape `web/src` into a `features/` tree

- Good, because a feature directory can make ownership obvious to a reader.
- Bad, because a directory name is not the direction. This repository does not adopt that layout. The [bulletproof-react](https://github.com/alan2207/bulletproof-react) `features/` tree is not copied here.

### Add eslint-plugin-boundaries

- Good, because an ESLint boundary rule can forbid imports.
- Bad, because this repository has no ESLint config, and the TypeScript check is dependency-cruiser.

## More Information

Package version stays `0.2.0` in `Cargo.toml` and `web/package.json`. Writers still emit bundle `schemaVersion` `"1.0.0"`. The ranker stays retired. This record does not close the 0.3 reviewer timing gate, the 0.4 separate-project gate, or the 0.5 signature and installer gate, and it is not a v1.0 release.

The record uses the [MADR](https://adr.github.io/madr/) sections for the decision and its cost. dependency-cruiser and the archunit crate are the two checks. [universal-dev-standards](https://github.com/AsiaOstrich/universal-dev-standards) is a reference for writing a rule an agent can run. Its directory, `CONTEXT.md`, and sources are not copied. No star counts are recorded.
