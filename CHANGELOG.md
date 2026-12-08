# Changelog

Package versions of Preview-Traceability (`preview-provenance`). This is not a v1.0 release. The bundle schema version `"1.0.0"` is a separate contract and is not a package version.

## [0.1.0] - 2026-12-08

First pinned package version. The version strings in `Cargo.toml`, `web/package.json`, `plugin.json`, and `.codex-plugin/plugin.json` are `0.1.0`. Product v1.0 stays on hold under [the RPD gates](docs/rpd.md#v10-release-criteria).

### Package surface

These capabilities are in the tree at this pin. They are not a new run of the earlier receipts, except where a later review says a check was repeated.

- A local workbench reviews a selected bundle in 3D and 2D on the same object id, and keeps imported targets read-only.
- The CLI prints one JSON envelope for validate, migrate, inspect, index, impact, path, review, scan, confirm, import, session-decisions, and serve.
- `scan` drafts TypeScript or JavaScript structure as unconfirmed links. Confirmation is an explicit later step.
- A finding can be saved against the exact bundle bytes and reopened with `review`.
- A portable directory serves its own `web/dist` beside the executable and fails closed when those assets are missing. The Linux handoff that exercised that layout is the prior receipt [docs/reviews/2026-11-30-release-candidate.md](docs/reviews/2026-11-30-release-candidate.md), pinned to `e94345c`. This changelog does not re-run that package.
- Codex and Hermes plugin metadata use this same package version. The release runs no embedded model.

### Not closed by this pin

- No git tag and no signature are published here.
- V1. An unfamiliar reviewer has not been timed from a capture to a confirmed link.
- V4. An independent project and a second reviewer have not completed the handoff.
- V5 remainder. The same handoff has no receipt on a platform other than the earlier Linux candidate.
- Authorized hooks are not implemented.
