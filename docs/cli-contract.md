# CLI output contract

The `preview-provenance` batch commands print exactly one JSON document to stdout by default. This contract is versioned with `schemaVersion: 1`; consumers must match on `status`, `command`, and `error.code`, not on human-readable messages or key order.

## Success

```json
{
  "schemaVersion": 1,
  "status": "success",
  "command": "validate",
  "result": {
    "status": "valid",
    "schema": {
      "inputVersion": "1",
      "compatibility": "legacy-v1",
      "currentVersion": "1.0.0"
    },
    "sourceResolution": {
      "status": "notChecked",
      "revisionChecked": false,
      "counts": {
        "total": 1,
        "resolved": 0,
        "staleRevision": 0,
        "contentMismatch": 0,
        "missingSource": 0,
        "symbolNotFound": 0,
        "invalidReference": 0,
        "notChecked": 1
      },
      "references": [
        {
          "snapshot": "parity-v1",
          "nodeId": "component:gateway",
          "path": "src/gateway.ts",
          "symbol": "route",
          "status": "notChecked",
          "reason": "source root not supplied"
        }
      ],
      "referencesOmitted": 0,
      "scope": "Checks symbol presence and recorded source byte digests within the selected root. Revision labels are caller-supplied. Source authenticity, execution, behavior, and causality are outside this check."
    }
  }
}
```

`warnings` is an optional top-level string array. Scan warnings are structured there in envelope mode and do not appear as human-readable stderr.

`scan <source-dir> [snapshot-id] --into <bundle.json>` returns `created` for a new file or `appended` for a new snapshot in an existing valid file. Reusing a snapshot ID returns `conflict`. Confirmation edits only the affected confirmation values. Scan append inserts a snapshot into the existing array. Both preserve the bytes of unrelated fields and coordinate through a persistent sibling lock file. The browser sends its reviewed `bundleSha256` when confirming a link. If the revision changed, confirmation returns HTTP 409 and preserves the bundle on disk.

Each scanned snapshot stores `scanCoverage` with the discovered and scanned module counts, skipped paths with reasons, and partial parse paths. The caller-supplied snapshot ID is a label. `moduleInputsSha256` identifies the TS/JS modules whose bytes the scanner read. For each module in order by portable relative path, it hashes the path's byte length as an unsigned 64-bit big-endian integer, the UTF-8 path, and the lowercase hexadecimal SHA-256 of the file bytes. `moduleContentSha256` stores those per-path hashes. Excluded directories, skipped modules, HTML, and alias configuration are outside the digest's scope.

`validate` reports bundle schema compatibility in `result.schema`: integer `1` is `legacy-v1`, canonical `"1.0.0"` is `current`, and a later stable major-1 release is `compatible-newer`. `scan` writes canonical `"schemaVersion": "1.0.0"`. `migrate <input-bundle> <output-bundle>` converts a legacy integer-`1` bundle to canonical semver without semantic changes by replacing only the version-marker bytes, preserving additive fields, unrelated formatting, and high-precision numeric lexemes. New output files are private (0600 on Unix), cannot overwrite existing files, and are removed if a write error occurs. The command fails with `invalid_input` for already-semver input, `invalid_bundle` for unsupported or malformed schema/input, `input_too_large` when the migrated bytes would cross the readable ceiling, and `conflict` when the output already exists.

`validate` reports structured source-resolution coverage in `result.sourceResolution`. Without `--source-root`, references are `notChecked`. With `validate <bundle> --source-root <dir>`, references are checked read-only beneath that directory. `--source-revision <rev>` compares a caller-supplied identifier to the recorded `revision`. A missing or different identifier returns `staleRevision`. Git revision is outside the check's scope. When the snapshot records a digest for the link path in `scanCoverage.moduleContentSha256`, validation compares source bytes and returns `contentMismatch` if they differ, even when the symbol still exists. Links without a digest retain syntactic resolution.

Other per-reference statuses are `resolved`, `missingSource`, `symbolNotFound`, `ambiguousSymbol`, and `invalidReference`. The aggregate status is `notChecked`, `noReferences`, `resolved`, or `issuesFound`. Symbols must be declared in a completely parsed supported source file. Unsupported languages remain `notChecked`. Absolute paths, parent traversal, backslash paths, and symlinks resolving outside the root are invalid references. Source files over the 256 MiB readable ceiling are unavailable. Resolution covers source bytes and syntactic presence where available. It does not authenticate source, execute code, or verify behavior. Per-reference output is capped at 200 entries, with `referencesOmitted` counting the rest while `counts` covers every reference.

Query commands keep their existing result document inside `result`; HTTP parity compares the HTTP JSON with that unwrapped value. `serve` startup prints a success envelope whose result contains `status`, `url`, `mode`, and `bundleSha256`, then keeps serving.

`inspect` and `review` include `visualEvidence` beside the selected object and its recorded edges. `result` is `visual-locator` when that object has a hotspot: `locator` is `{nodeId, x, y, width, height}` in native pixels. `no-visual-locator` means no hotspot for that object. `locator-not-code-link` means a `codeLinks` entry repeated the hotspot id or the rectangle spelled `x,y,width,height`. That entry is not a code link. `inspect` omits those entries from `object.codeLinks` and keeps any other code link. Neither report copies `pngBase64`. The locator is not a module and not a source anchor.

`import` keeps the compatibility `objectId` for the winning sidecar match and may add `record.mapping` with `basis`, ordered `candidates`, non-winning `conflicts`, `target`, and `confirmation`. Sidecar-derived mappings are always `confirmation: "unconfirmed"`; `target.status` is `unverified` unless optional paired `--bundle`/`--snapshot` arguments validate membership in that snapshot as `present` or `missing`, with `target.bundleSha256` identifying the exact bytes checked. A malformed target bundle is `invalid_bundle`, a missing target snapshot is `invalid_input`, and an oversized target bundle is `input_too_large`.

## Failure

```json
{
  "schemaVersion": 1,
  "status": "error",
  "command": "review",
  "error": {
    "code": "bundle_digest_mismatch",
    "message": "finding was exported against a different bundle"
  }
}
```

A failing command exits nonzero and still prints the envelope to stdout. `error.details` is optional structured context. `check-mapping-proof` uses `check_failed` when evaluation completed but the proof failed; the complete proof report is in `error.details.report`.

Stable codes are: `invalid_usage`, `invalid_input`, `input_unreadable`, `input_too_large`, `write_failed`, `invalid_bundle`, `invalid_finding`, `anchor_not_found`, `bundle_digest_mismatch`, `invalid_query`, `missing_snapshot`, `missing_object`, `snapshot_not_found`, `object_not_found`, `conflict`, `unavailable`, `check_failed`, and `operation_failed`. Messages are explanatory but not contractual.

The retired `cache-candidate-model` and `map-candidates` commands return `unavailable` before reading inputs or touching a cache, even with legacy options. Use `scan` for local static facts and invoke Codex explicitly for AI assistance. Existing mapping evidence remains readable.

`sandbox [--mode on --target <dir> --throwaway <dir>]` is a separate trial. Without `--mode on` the result is `sandbox-off`, including when `--mode off` is set and when the throwaway path sits inside the target. The command does not open those directories. `sandbox-held` requires the mode token `on` and a throwaway directory outside the target. The process may write `sandbox-probe.txt` in that directory. `sandbox-refused` means the mode is `on`, or the mode token only looks on (`ON`, `true`, `sandbox`, `1`, `enabled`), and the throwaway path still reaches the target: it is the target, it is inside the target, it contains the target, or it is a symlink to the target. `reason` is `touches-target`, `escape`, or `unconfined`. The trial does not run the reviewed project, does not inject into it, and does not call a provider API. `serve` is unchanged and still binds loopback. A problem-side capture stays `structure-not-restored`. The package stays 0.2.0.

## Legacy escape

`preview-provenance --output-format legacy <command> ...` preserves the pre-envelope success shape closely enough for migration: JSON commands print the unwrapped result, `validate` prints `Valid bundle`, scan warnings go to stderr, and `serve` prints `Preview available at ...`. The global flag must appear before the command.

The legacy escape is a migration aid, not a second stable machine contract. New automation should consume the default envelope.
