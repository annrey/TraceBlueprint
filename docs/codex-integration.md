# Codex integration: selected-session decision map

TraceBlueprint uses one repository for the Rust core, the 2D/3D review
workbench, reusable skills, and host-specific package metadata. This follows
the packaging approach seen in [Superpowers](https://github.com/obra/superpowers)
without importing its code or hooks.

## Local installation

The root `plugin.json` is a portable skills package; `.codex-plugin/plugin.json`
is its Codex compatibility manifest. Both package the shared `skills/`
directory. The repo-scoped Codex marketplace is
`.agents/plugins/marketplace.json`. There is no background listener, shell
hook, model download, or bundled MCP server. Installation does not itself
start a scan or grant access to any session.

1. Obtain two trusted local checkouts at the same revision (or use a separate
   worktree). Build the executable and frontend in one as described in the
   [README](../README.md#run-locally--lancer-en-local). Keep the executable and
   assets there; the plugin does not install a binary. Keep the checkout
   used as the plugin source clean, without `target/`, `web/node_modules/`,
   private files, or session data: the host can copy the source directory
   into its local plugin cache.
2. Open the clean source checkout as a project in a supported Codex desktop client.
   The repo marketplace declares TraceBlueprint Local; restart the desktop
   app if the catalog does not appear, then open Plugins Directory, choose
   that source and install TraceBlueprint. Alternatively, explicitly register
   the local checkout path using `codex plugin marketplace add /absolute/path/to/TraceBlueprint`
   in a supported CLI, then install using the desktop plugin directory or
   `codex plugin add traceblueprint@traceblueprint-local`.
   See [OpenAI's local plugin documentation](https://developers.openai.com/plugins/build/plugins).
3. In a new conversation explicitly invoke the `traceblueprint:session-decision-trace` skill
   and provide a single selected local JSONL path, the installed executable,
   and a private new output pathname. Do not grant broad access to the session directory.

Codex uses a local marketplace for this package. The shared skills need a
local executor and the same trusted TraceBlueprint build you would use from
the terminal.

## Install in Hermes Agent

Use a Hermes release that supports [Portable Agent Plugins v1](https://hermesagent.com/docs/developer-guide/plugins/#portable-agent-plugins-v1-packages).
Set `TRACEBLUEPRINT_REV` to the full Git commit SHA of the revision you want
to install, then run:

```sh
hermes plugins install annrey/TraceBlueprint --ref "$TRACEBLUEPRINT_REV" --no-enable
hermes plugins enable traceblueprint
hermes plugins list --plain --no-bundled
```

For a local checkout, copy the clean package directory into the active
Hermes profile's `plugins/traceblueprint/` directory and then run the same
enable and list commands. Keep `plugin.json`, `skills/`, `docs/`, and
`agents/` together so the skills' relative references resolve.

In a new session, ask Hermes to load `traceblueprint:preview-traceability`
with `skill_view`, and supply the selected bundle and local executable.
For a user-selected **Codex** JSONL export, use
`traceblueprint:session-decision-trace` and provide one input file and a
private new output path. The decision-map CLI accepts Codex JSONL. Plugin
activation registers skills only. Hermes can open them without starting a
scan, loading transcripts, or running an executable.

## Direct CLI use

From the checkout, with Node and Rust prerequisites already installed:

```sh
cargo build --locked
mkdir -p "$HOME/TraceBlueprint-private"
# Choose a new filename in a private non-repository directory.
umask 077
set -C
cargo run --locked -- --output-format legacy session-decisions codex examples/adapters/codex-session-decisions.jsonl > "$HOME/TraceBlueprint-private/session.bundle.json"
set +C
cargo run --locked -- validate "$HOME/TraceBlueprint-private/session.bundle.json"
cargo run --locked -- serve "$HOME/TraceBlueprint-private/session.bundle.json"
```

Replace the synthetic fixture with your explicitly selected local session file.
The output is a canonical bundle that opens in the existing workbench.
Use the printed loopback address. Default CLI envelopes are also supported;
`--output-format legacy` selects the raw bundle for direct consumption.
Without an explicit `--include-excerpts`, user message text is omitted.
Even with bounded redaction, opt-in excerpts may contain private text: keep
them local, inspect before sharing, and do not commit raw logs or generated
session bundles. Never pass a directory or automatically search session history.

The selected file may be incomplete. The map exposes candidate decisions
from recorded user turns (where present), recorded actions and observed
result markers. Mixed Codex rollouts can contain both user events and
user-role response items. Matching visible text and attachment-only messages
are paired within each turn. The map records attachment-only requests
without retaining the media, references, or paths. Recognized injected
context is omitted.
Only the latest preceding user request inside an explicit turn
is suggested as a candidate association. The importer does not classify semantic
approval, link to a specific code symbol or commit, or copy private artifact paths;
explicit file-change entries contribute a count and source line instead. An
inferred chronological association is not a proven
cause or an approval. The same-turn decision → action edge is inferred
(`documentedBy`); an explicitly recorded outcome uses `supportedBy`, and
recorded session membership uses `recordedIn`. A reported tool result is not a
product test. It does not reconstruct hidden reasoning, execute
recorded commands, validate real product behavior, or establish whether a
different session happened elsewhere.

## Adapter support

| Tool | Current integration | Scope |
| --- | --- | --- |
| Codex | Skills-only local package and selected session decision-map CLI | User explicitly selects one local JSONL artifact |
| OpenCode | Existing transcript importer | Explicit selected export/run file |
| Claude Code | Existing transcript importer | Explicit selected transcript file |
| Devin | Existing transcript importer | Explicit selected session export |
| Hermes | Shared portable skills-only plugin | Selected traceability bundles and Codex exports through the same local CLI |

The existing [agent transcript integration](agent-integration.md) describes
the separate import report contract.
