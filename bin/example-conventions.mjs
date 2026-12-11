#!/usr/bin/env node
// Outcome: read one already-written artifact and print the example-convention
// report. Allowed side effect: stdout. The artifact is not rewritten, a
// directory is not listed, and confirm is refused.

import { readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import {
  checkExampleArtifact,
  exitCode,
  importBytesReport,
  pathRefusal,
} from "./example-convention-rules.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const options = {
    confirm: false,
    reviewTree: null,
    snapshotId: null,
    artifact: null,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "confirm") {
      options.confirm = true;
    } else if (arg === "--review-tree") {
      options.reviewTree = argv[index + 1] ?? "";
      index += 1;
    } else if (arg === "--snapshot") {
      options.snapshotId = argv[index + 1] ?? "";
      index += 1;
    } else if (!arg.startsWith("-") && options.artifact == null) {
      options.artifact = arg;
    }
  }
  return options;
}

function emit(report) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return exitCode(report);
}

function isInside(child, parent) {
  const childReal = realpathSync(child);
  const parentReal = realpathSync(parent);
  const rel = relative(parentReal, childReal);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function matchAdapter(artifactPath, catalog) {
  let artifactReal;
  try {
    artifactReal = realpathSync(artifactPath);
  } catch {
    return null;
  }
  for (const entry of catalog.adapters ?? []) {
    try {
      if (realpathSync(join(repoRoot, entry.example)) === artifactReal) return entry;
    } catch {
      // A catalog path that is not on disk is not this artifact.
    }
  }
  return null;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.confirm) {
    process.exitCode = emit(pathRefusal("confirmation-refused", options.artifact ?? "", { claimed: "confirmed" }));
    return;
  }
  if (!options.artifact) {
    process.exitCode = emit(pathRefusal("not-one-artifact", ""));
    return;
  }
  let info;
  try {
    info = statSync(options.artifact);
  } catch {
    process.exitCode = emit(pathRefusal("not-one-artifact", options.artifact));
    return;
  }
  if (!info.isFile()) {
    process.exitCode = emit(pathRefusal("not-one-artifact", options.artifact));
    return;
  }
  if (options.reviewTree != null) {
    if (options.reviewTree === "") {
      process.exitCode = emit(pathRefusal("not-one-artifact", options.artifact));
      return;
    }
    let treeInfo;
    try {
      treeInfo = statSync(options.reviewTree);
    } catch {
      process.exitCode = emit(pathRefusal("not-one-artifact", options.artifact));
      return;
    }
    if (!treeInfo.isDirectory() || isInside(options.artifact, options.reviewTree)) {
      const name = treeInfo.isDirectory() ? "artifact-inside-review-tree" : "not-one-artifact";
      process.exitCode = emit(pathRefusal(name, options.artifact));
      return;
    }
  }
  const catalog = JSON.parse(readFileSync(join(repoRoot, "examples/conventions.json"), "utf8"));
  const adapter = matchAdapter(options.artifact, catalog);
  if (adapter && adapter.role === "export") {
    process.exitCode = emit(importBytesReport(adapter.provider, adapter.example, options.artifact));
    return;
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(options.artifact, "utf8"));
  } catch {
    process.exitCode = emit(pathRefusal("not-json", options.artifact));
    return;
  }
  const report = checkExampleArtifact(parsed, catalog, options.artifact, {
    snapshotId: options.snapshotId || null,
  });
  process.exitCode = emit(report);
}

main();
