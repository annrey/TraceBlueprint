# Preview-Traceability

Ce dépôt est pour un agent. La carte 3D est une preuve visuelle : où se trouve le problème. Elle montre la logique sélectionnée ou enregistrée, plus un repère visuel.

This repository is for agent use. The 3D map is evidence an agent can read to find a problem from the visual side: where the problem is. The map shows logic that was selected or recorded, plus a visual locator. It does not invent modules from a screenshot. A problem-side capture is not a restored project tree. The board opens in **3D**. **2D** is the flat reading of that same object. Frontend composition and backend logic stay in separate groups. A note is not a confirmed code link.

La première démo est un prototype synthétique d'assemblage. Pas de vraies conversations, pas de journaux externes, pas d'identifiants, pas de données personnelles.

The current canvas runs its own synthetic fixture. Imported bundles represent selected objects and relationships; they do not run or instrument the target. Read only the artifacts or source locations the reviewer selects, and keep mappings, index output, and findings in separate workbench files. [Non-invasive mapping boundary](docs/mapping-contract.md).

## What does it have?

- **3D d'abord, 2D à côté.** The opening view is 3D Space. The product prototype starts folded so the spheres stay reachable; expand it from its header. The **3D / 2D** switch keeps the snapshot and the object id. Design, Prototype, and Inspect are modes of that board. 3D Context, Flow, and Project Map stay under More.
- **Liste à gauche, même sélection.** Frontend and Backend logic are two groups. Choosing a row selects that object and brings it into the current drawing. Clicking the drawing selects the same row.
- **Inspect en deux groupes.** Frontend shows composition only when spacing, color, or assets were recorded. Backend logic shows links, whether each link is confirmed, and source anchors. An inferred link is not a measured layout.
- **Notes qui restent.** Mark leaves a note on the preview. It is kept in the browser and, when the Rust server is running, in `~/.preview-traceability/board.json`. The viewpoint link can carry that note. Opening it adopts the text only when that object has no saved note. A missing id does not receive it. Checking an annotation task means it was handled. That check does not confirm a code link.
- **Survol.** Hover on the preview, the logic map, or a 3D sprite names a stored `codeLinks` or `source` label. If neither is recorded, the tip says no source anchor is recorded. The tip does not open a file, select the object, or confirm a link.
- **Un objet, une lecture.** The reading beside the view names the object, its direct dependency, and its records. A further hop is not written as a direct link. Unconfirmed links are labeled.
- **Focus, Expand, Back.** A click only selects. Focus frames or flies to the object. Expand recenters the neighborhood. Back restores the previous frame.
- **Viewpoint.** The finding tab shows a link with `snapshot`, `object`, `mode`, the saved note when one exists, and the 3D camera when the view has one. Opening it lights the same 3D, 2D, or Prototype control. A missing id is reported and is not attached to a nearby object. The note on that link is not a confirmed link. A declared link is named as declared.
- **Joined draft.** The workbench exports one new snapshot from a selected capture region and a selected scan. The proposed link stays unconfirmed. Confirmation is a later explicit act. The join reads the capture already open and the scan file the reviewer selected. It does not modify the target. [0.2.0 notes](docs/release-notes/0.2.0.md).
- **Selected Codex session.** One chosen session is read as candidate decisions, recorded actions, and observed result markers. A candidate or a temporal association is not a confirmed approval or proof of causation.
- **Branches and joins.** **Explore branches & joins** lists visible objects with multiple distinct incoming or outgoing neighbors.
- **Portable package.** CI archives for macOS arm64, Linux x86-64, and Windows x86-64. The binary needs no Rust or Node.js installation.
- **Synthetic samples.** Every file under `examples/` is synthetic: no real conversations, credentials, logs, or app code.
- **Classified logic graph.** The same selected object across interface, logic, and development layers. [Graph contract](docs/classified-graph.md).
- **Project map.** **Find path**, index search, and **Find dependents** on the selected snapshot. [Project index](docs/project-index.md).
- **Scan and review.** `scan` drafts a selected TypeScript or JavaScript tree as unconfirmed links. `review` resolves a finding against the bundle bytes it names.
- **Opt-in adapters.** Codex and Hermes can load the skills-only plugin. OpenCode, Claude Code, and Devin keep their selected-file import reports.

## What does it *not* have?

- A v1.0 release. Package **0.2.0** and bundle schema `"1.0.0"` are different numbers. See [project status](#whats-the-project-status).
- A project tree restored from a problem-side capture or a screenshot. The 3D map shows logic that was selected or recorded.
- Edits to the mapped target. Default mapping does not inject scripts, add SDKs, edit the target, attach a debugger, or execute imported HTML.
- Execution of an imported page or of the mapped application. Only the built-in demo runs the synthetic assembly.
- A container around the reviewed project. `sandbox` is a separate trial and stays off unless `--mode on` is passed. It does not run that project, inject into it, or call a provider API. Docker, E2B, and Daytona are not dependencies.
- Automatic collection of agent sessions, hidden reasoning, or publication of local project data.
- Live ingestion of agent transcripts.
- An embedded model. The ranker stays retired. This release does not embed cognee or fastembed-rs.
- A publisher signature, macOS notarization, or an installer. This package version does not apply a git tag.
- A confirmed code link from a note, a hover tip, an inferred edge, a candidate, a temporal association, or a visual locator.
- Authorized test hooks. They are not implemented, and mapping does not use them.
- Real conversations, external logs, credentials, or personal data in the repository samples.

## How do I get started?

The board walkthrough is below. The same path is written up in the [product spec](docs/product-spec.md). Command results and error codes are in the [CLI contract](docs/cli-contract.md).

### Run locally · Lancer en local

Requires Node.js 22.12+ or a supported newer LTS release, and stable Rust.

```sh
npm --prefix web ci
npm --prefix web run build
cargo run --locked
```

Open the address printed in the terminal. The Rust server listens on loopback and serves the built frontend and `GET /api/bundle`. For the bundled demo without Rust, use `npm --prefix web run dev`. Notes then stay in the browser only. With the Rust server they also stay in `~/.preview-traceability/board.json`.

### Utilisation · How to use

1. Ouvrir le tableau. It opens on 3D. Select a sphere or a control on the prototype. The left list and Details follow that id.
2. Passer en **2D**. The three columns show the same object. **Focus** cadre la carte. **Back** revient au plan large. **Expand** recentre le voisinage.
3. Lire **Inspect**. Frontend et Backend logic sont séparés. An unconfirmed link stays unconfirmed.
4. **Mark** un objet et écrire une note. Recharger la page: la note est encore dans Annotation tasks. Cocher la tâche ne crée pas de lien de code confirmé.
5. Copier le lien Viewpoint et le rouvrir. Le même snapshot, le même objet, le même mode et la note reviennent. Si l'id n'existe pas, la page le dit, et la note n'est pas posée sur un autre objet.
6. **Prototype** montre la planche du produit. **Design** revient au graphe 3D ou 2D déjà choisi.

### Try the trace

1. En v2, utiliser **Auto-assemble**, puis sélectionner le bouton. The reading names its direct links. Unconfirmed links stay labeled as unconfirmed.
2. Ouvrir **Revision Record** pour voir quels objets il touche.
3. Resélectionner le bouton et passer à v1. The stable object id keeps the selection. The earlier label reads **Start Assembly**.
4. Sélectionner **Assembly Workbench**. The viewer reports a declared evidence gap. It does not fill in missing facts.
5. Basculer **2D**, puis revenir en **3D**. The same id is still selected.

## What's the project status?

Package version **0.2.0** is on `main` after [PR #102](https://github.com/annrey/TraceBlueprint/pull/102) (merge [`dcfdbcb`](https://github.com/annrey/TraceBlueprint/commit/dcfdbcb2edb98fb866901e311ac88a86488f88f2)). [Changelog](CHANGELOG.md) · [release notes](docs/release-notes/0.2.0.md).

This is not a v1.0 release. The bundle schema version `"1.0.0"` is not the package version. The v1.0 gates remain in [the RPD](docs/rpd.md#v10-release-criteria).

That pin records the joined unconfirmed snapshot and the Windows x86-64 portable archive in CI. It does not create a git tag or a signature. `Cargo.toml`, `web/package.json`, `plugin.json`, and `.codex-plugin/plugin.json` read `0.2.0`.

## What's in store?

These open gates are already recorded for package 0.2.0 in the [release notes](docs/release-notes/0.2.0.md) and the [changelog](CHANGELOG.md).

- **V1.** An unfamiliar reviewer has not been timed from a capture through this join to a confirmed link.
- **V4.** No independent project and second reviewer have completed the handoff.
- **V5 remainder.** The Windows package runs the same smoke and handoff scripts in CI. There is no signed package, no installer, and no stored handoff receipt for that package.

The sequence is the [milestone order toward v1.0](docs/rpd.md#milestone-order-toward-v10). The [field-card workbench](docs/field-card-workbench.md) is planned and is not a shipped slice. The [object-centered QA roadmap](docs/canvas-workbench.md#object-centered-qa-roadmap) stays inside the V1–V5 gates.

## Codex decision trace · One repository, multiple adapters

Trace a **user-selected Codex session** into the existing 3D/2D review board:
session → candidate user decisions → recorded actions → observed result markers.
A candidate or temporal association is not a confirmed approval or proof of
causation. Partial or absent evidence stays visible as unknown. The importer
does not discover other sessions, replay commands, upload private logs or
collect hidden reasoning.

```sh
# Choose a private, new output path outside the repository.
umask 077
set -C
cargo run --locked -- --output-format legacy session-decisions codex examples/adapters/codex-session-decisions.jsonl > /path/to/new-private-session.bundle.json
set +C
cargo run --locked -- validate /path/to/new-private-session.bundle.json
cargo run --locked -- serve /path/to/new-private-session.bundle.json
```

Replace the synthetic fixture path with your explicitly selected local JSONL.
The default omits user-message text. Optional `--include-excerpts` can
contain private content even after redaction; use only for explicit private review.

Codex and Hermes Agent can load the same skills-only plugin from this
repository. Use a clean source checkout for installation, separate from
build artifacts. The decision-map command reads one selected Codex export.
OpenCode, Claude Code and Devin retain their selected-file import reports.
See [plugin installation and CLI usage](docs/codex-integration.md).

## Explore graph-shaped decisions

In the relation map, **Explore branches & joins** lists visible objects with
multiple distinct incoming or outgoing neighbors. Select a junction to return
to that same object in the map and inspect its actual links and records. The
list follows the active map scope/filter; parallel relations and self-links do
not create new branches. Unconfirmed links are explicitly counted.

This is a graph-thinking reading aid: paths can split and reconnect rather
than form a single tree. It does not generate ideas, infer rejected alternatives,
or claim that a shared node proves causal influence. TraceBlueprint is
for agent use. The 3D map is evidence of where a problem sits, from the
visual side: selected or recorded logic plus a visual locator. It does
not invent modules from a screenshot.

## Download or build a portable package

Open a successful [CI run](https://github.com/annrey/TraceBlueprint/actions/workflows/ci.yml) and download its platform artifact. The candidate targets are macOS arm64, Linux x86-64 (built on Ubuntu 22.04), and Windows x86-64 (built on Windows Server 2022). The Windows artifact is `preview-provenance-windows-x86_64`. Unzip the GitHub Actions download to get the versioned `.tar.gz` and its `.sha256` file. The binary requires no Rust or Node.js installation.

```sh
# macOS arm64 example. For Linux use linux-x86_64. For Windows use windows-x86_64 and run preview-provenance.exe.
archive=preview-provenance-0.2.0-darwin-arm64.tar.gz
shasum -a 256 -c "$archive.sha256"
tar -xzf "$archive"
cd "${archive%.tar.gz}"
./preview-provenance
```

Open the loopback URL printed by the executable. Keep `web/dist` and `examples` beside it. The package also includes the project license, third-party notices, [release notes](docs/release-notes/0.2.0.md), and build metadata. These candidate artifacts have no publisher signature or macOS notarization.

To build and test an archive locally on a candidate platform:

```sh
npm --prefix web ci
npm --prefix web run build
cargo build --release --locked
scripts/archive-portable.sh
```

The script checks the archive checksum and runs the launch and handoff tests on the extracted package before putting the archive and checksum in `target/portable/`. For an unpacked development package, use `scripts/package-portable.sh`. That unpacked directory is the pinned package version. It is not a signed release, it does not apply a git tag, and it is not a v1.0 release.

## Repository layout

- `web/`: TypeScript, Vite, Mermaid, and Three.js frontend.
- `src/`: Rust/Axum bundle validation and HTTP server.
- `examples/demo.bundle.json`: two synthetic design snapshots linked by stable object IDs.
- [Where the review path still differs from Penpot](docs/penpot-gap.md)
- [RPD: product scope, acceptance gates, and optional hook policy](docs/rpd.md)
- [Product requirements and decision history](docs/requirements-and-decisions.md)
- [Product specification](docs/product-spec.md)
- [Canvas workbench and roadmap](docs/canvas-workbench.md)
- [Non-invasive mapping plan](docs/mapping-contract.md)
- [Code conventions](docs/code-conventions.md)
- [Logic construction](docs/logic-construction.md)
- [Repository boundary](docs/repository-boundary.md)
- [Historical local-model experiment](docs/local-model-candidate-mapping.md)
- [Agent integration proposal](docs/agent-integration.md)

### Bundle contract

- The canonical bundle `schemaVersion` is release semver `"1.0.0"`. Legacy integer `schemaVersion: 1` remains readable. `migrate` rewrites it to the canonical spelling without semantic changes.
- The bundle groups nodes and edges by design snapshot. IDs persist across revisions. Snapshot and node IDs must be nonblank and at most 128 Unicode characters. Edge endpoints must exist within the same snapshot.
- Optional node `description` and `content` fields must be strings or null.
- Nodes may carry `pluginData` (namespaced adapter key/value pairs) and `codeLinks` (structured `path` / `symbol` source anchors). The Inspector shows them. Review output and findings do not echo them.
- Edges may carry an `inferred` origin flag plus a `confirmation` lifecycle (`confirmed` / `unresolved` / `stale`).
- The server validates structure, not the truth of the evidence.
- Local one-shot agent transcripts are imported with `preview-provenance import codex|opencode|claudecode|devin`. See [agent integration](docs/agent-integration.md). Live ingestion is not implemented.

## Sample bundles

Every sample is synthetic: no real conversations, credentials, logs, or app code.

| File | What it demonstrates |
|---|---|
| `examples/demo.bundle.json` | The built-in demo — two snapshots (v1/v2) of the auto-assembly prototype linked by stable object IDs, with decisions, evidence, and the only runnable synthetic assembly (**Use** tool, v2). |
| `examples/ground-gap.bundle.json` | A synthetic landing gap. No run receipt. The reading says the cause is unknown, and the ground link stays unconfirmed. |
| `examples/existing.bundle.json` | Reviewing an existing project: one order-review snapshot with a declared `missing` evidence gap, inspected without executing the original app. |
| `examples/captured-orders.bundle.json` + `examples/captured-orders.logic.mjs` | A captured PNG frame whose two same-label **Review** hotspots are disambiguated by `contextLabel`; the `.mjs` file is the implementation the service nodes cite and is never loaded. |
| `examples/demo.finding.json` | A finding export anchored to `v2` / `target:cta`; hand it to `review` to resolve the anchor. |
| `examples/candidate-mapping-src/` + `examples/candidate-mapping.expected.json` | Historical synthetic fixtures for the removed local candidate ranker. |

```sh
cargo run --locked -- serve examples/existing.bundle.json          # browse read-only
cargo run --locked -- validate examples/captured-orders.bundle.json
cargo run --locked -- index examples/demo.bundle.json v2 assembly  # query the index
cargo run --locked -- review examples/demo.bundle.json examples/demo.finding.json
```

## Classified logic graph

Use the 2D Logic Map or the 3D Space to inspect the same selected object across interface, logic, and development layers. Dependencies and evidence use separate relationship types. The sample includes a component, service, data, and a synthetic action linked to its session and agent. It does not scan a real app or agent history.

See [the graph contract and walkthrough](docs/classified-graph.md).

## Project map

To inspect up to four hops, select an object in 3D Space, choose a destination and use **Find path**. The panel displays the route's `calls` edges and any provided sources or evidence gaps. Space and 2D Logic highlight the same typed edges and stable node IDs. The Rust CLI defaults to one hop and accepts `--max-hops 1..8`. The query distinguishes a missing path from one that needs an inferred, unresolved, or stale link. A declaration does not verify source authenticity or causality.

The same query is available to an agent via `GET /api/path?snapshot=<id>&from=<id>&to=<id>` or `cargo run --locked -- path examples/captured-orders.bundle.json captured-orders-v1 target:review-draft service:review-draft`. Both use the same Rust function. `node tests/cli-http-parity.mjs` checks their JSON equivalence after `cargo build --locked` by unwrapping the CLI envelope — the same script also pins `impact` and `index` output plus the shared traversal/locator rules against `examples/parity.bundle.json`.

Browse the selected snapshot in **Project Map** or query it with `cargo run --locked -- index <bundle.json> <snapshot-id> [query]`. Both use the same Rust index. A search result opens the same object you can select from the preview or graph. The built-in v2 demo includes manually mapped implementation locations. Use **Find dependents** or the `impact` command to trace potential structural dependents without conflating them with development evidence. See the [project index contract](docs/project-index.md).

## Review new and existing software

- **New feature:** use the built-in auto-assembly prototype, then open Inspect Logic to explain the observed result.
- **Existing project:** serve a user-selected bundle to review mapped objects and evidence without executing the original app. Try the synthetic [captured-orders bundle](examples/captured-orders.bundle.json) to inspect two same-label controls with distinct review context and explicitly mapped image hotspots. Use `scan <source-dir> <new-snapshot-id> --into <bundle.json>` to create or append a snapshot of a TypeScript or JavaScript tree. Each scan records skipped and partially parsed files and a digest of the source files read. A confirmed edge is copied only when the same endpoints and type are still present, and a new edge stays unconfirmed. While `serve <bundle.json>` is open, you can confirm an unconfirmed link from its row. The workbench checks the reviewed bundle digest before saving. Findings stay bound to the bundle bytes they were saved against.
- **AI:** Use the Codex or Hermes plugin explicitly when you want AI assistance. Local scan, preview, review, and evidence handling work independently. Existing mapping-candidate evidence remains readable.
- **CLI:** see [the CLI contract](docs/cli-contract.md) for the versioned JSON envelope, source-reference validation, scan, confirmation, and review commands. Run `cargo run --locked -- serve [bundle.json]` to open the workbench.
- **Agent workflow:** use the [opt-in review skill](skills/preview-traceability/SKILL.md) and [review guide](docs/review-workflow.md) with a selected bundle. They do not launch an agent or scan session directories.

Only the built-in demo can run the synthetic assembly. The workbench opens supplied bundles in review mode without executing the mapped application. The CLI imports user-selected agent exports.

## Findings and repair handoff

Use **Log a finding** on a selected object or runtime candidate. Download the finding JSON for handoff or choose **Save to workbench** for local readback after restart. Run `cargo run --locked -- review <bundle.json> <finding.json>` to resolve the reported snapshot and object. The CLI checks the bundle digest when supplied and reports confirmed and unconfirmed record links separately. Finding v1 can name a run and candidate. Their observations live in the browser until reset or reload. [Handoff walkthrough](docs/review-workflow.md#export-a-finding-for-codex) · [Proposed authoring receipt](docs/original-run-receipt-design.md)

## Agent boundaries

Rust validates inputs and reports what was linked. The Skill tells Codex or OpenCode how to review, and the Agent judges what the evidence supports. See [Rust, Skill, and Agent](docs/agent-contract.md) for the result contract.

```mermaid
flowchart LR
    bundle["bundle.json · snapshots, nodes, edges, captures"] --> server["Rust server · validates, indexes, serves"]
    server --> web["Canvas · 3D / 2D, Design / Prototype / Inspect"]
    web --> finding["finding.json · anchored report"]
    finding --> review["review CLI · resolves anchor + linked record IDs"]
    review --> agent["Codex / OpenCode · judges the evidence"]
```

## Acknowledgments

Thanks to the open-source projects this repository depends on or cites. Each item below is a dependency, a design cited in `docs/`, or the reference used to shape [code conventions](docs/code-conventions.md) and [logic construction](docs/logic-construction.md).

**Direct dependencies.** Thanks to [Vite](https://github.com/vitejs/vite), [Mermaid](https://github.com/mermaid-js/mermaid), [Three.js](https://github.com/mrdoob/three.js), and [Axum](https://github.com/tokio-rs/axum), all MIT-licensed, for the frontend toolchain, diagrams, 3D rendering, and Rust HTTP routing. Scan parses selected sources with [tree-sitter](https://github.com/tree-sitter/tree-sitter) and [tree-sitter-typescript](https://github.com/tree-sitter/tree-sitter-typescript). Cargo and npm lockfiles identify the resolved dependency versions, including Mermaid's layout libraries; dependencies retain their own licenses. `scripts/portable-notices.mjs` prints that inventory for a portable package. [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) and [archunit](https://github.com/LukasNiessen/ArchUnitRust) check the [repository boundary](docs/repository-boundary.md). That record follows [MADR](https://github.com/adr/madr). It does not copy the [bulletproof-react](https://github.com/alan2207/bulletproof-react) `features/` tree or the [universal-dev-standards](https://github.com/AsiaOstrich/universal-dev-standards) directory.

**Cited designs and integrations.** [OpenCode](https://github.com/anomalyco/opencode) is the session-export reference for the OpenCode importer. [Understand Anything](https://github.com/Egonex-AI/Understand-Anything) informed layered exploration in the [classified graph](docs/classified-graph.md). [Craft Anything](https://github.com/storytold/craft-anything) (MIT or Apache-2.0) informed keeping a working prototype, captured evidence, and verification checks apart. [Penpot](https://github.com/penpot/penpot) (MPL-2.0) is the interaction comparison in [penpot-gap](docs/penpot-gap.md). [Superpowers](https://github.com/obra/superpowers) is the packaging approach cited in [Codex integration](docs/codex-integration.md); its code and hooks are not imported. [icm-architect](https://github.com/RinDig/icm-architect) (MIT) is the reference for how the two convention documents are written: a named default, a check, and a pointer to the detail. Those documents do not adopt its workspace rules. These are references, not bundled code or claims of format compatibility.

**Other references.** [Label Studio](https://github.com/HumanSignal/label-studio) informed image-relative hotspots; [Annotorious](https://github.com/annotorious/annotorious), [ast-grep](https://github.com/ast-grep/ast-grep), and [Mozilla source-map](https://github.com/mozilla/source-map) are design references for annotation and code mapping in the [mapping contract](docs/mapping-contract.md). [Obsidian Backlinks](https://obsidian.md/help/plugins/backlinks) inspired the separate incoming and outgoing link views. [Graphify](https://github.com/Graphify-Labs/graphify) informed the shared project-query workflow; it is not a dependency or an import format. [FigCraft](https://github.com/storytold/figcraft) (MIT OR Apache-2.0) informed the canvas proposal and shared command boundary; its canvas, tool modes, and document/command model are discussed in [design references](docs/design-references.md), including how its `pluginData`, `devStatus`, and `codeConnect` channels map onto our `pluginData`, `confirmation`, and `codeLinks` fields. [Archify](https://github.com/tt-a1i/archify) is a product reference for interactive diagrams and change walkthroughs. Its [current notice](https://github.com/tt-a1i/archify/blob/main/NOTICE) distinguishes its Apache-2.0 distribution from earlier MIT grants and separately licensed components. [Codex](https://github.com/openai/codex) is an Apache-2.0 integration reference. The [W3C Web Annotation Data Model](https://www.w3.org/TR/annotation-model/) separates a selector from the state of the target. [Playwright Trace Viewer](https://playwright.dev/docs/trace-viewer) and [n8n executions](https://docs.n8n.io/workflows/executions/all-executions/) are cited from the [canvas](docs/canvas-workbench.md) and [field-card](docs/field-card-workbench.md) notes. Further designs in [design references](docs/design-references.md): [3d-force-graph](https://github.com/vasturiano/3d-force-graph), [rrweb](https://github.com/rrweb-io/rrweb), [OpenLineage](https://openlineage.io/docs/spec/facets/job-facets/lineage/), [Immer](https://github.com/immerjs/immer), [Zod](https://github.com/colinhacks/zod), [Ollama](https://github.com/ollama/ollama), [Jest](https://github.com/jestjs/jest), and [Storybook](https://github.com/storybookjs/storybook). No code from these references was copied into this project.

The retired local-model note cites [cognee](https://github.com/topoteretes/cognee) and [fastembed-rs](https://github.com/Anush008/fastembed-rs). The current release does not embed either.

This workbench does not automatically collect agent sessions, execute imported pages, or publish local project data.

## Tests

```sh
npm --prefix web test
npm --prefix web run boundary
cargo test --locked
cargo test --locked --test repository_boundary
```

`web/test/*.test.mjs` covers assembly legality and read-only imports, canvas tool intents and link direction, capture/hotspot validation, finding export fields, graph traversal and the neighborhood slice, the impact and index API contracts, and 3D scene layout (Z-plane order, dense packing, multi-edge lanes, self-loop routing). The Rust suite covers bundle validation and the index/impact paths.
