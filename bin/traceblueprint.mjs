#!/usr/bin/env node
// One local step: node bin/traceblueprint.mjs <artifact.json>
//
// Outcome: read one artifact that already sits outside the reviewed tree,
// check it against the example-convention shapes, and open its synthetic
// prototype and 3D map in the sandbox. The reviewed tree is the process
// working directory. This command does not list that directory, does not
// write it, and does not rewrite the artifact.
//
// Allowed side effect: read the one named artifact when it resolves outside
// the working directory.
//
// Named results follow the example conventions: two-reviews,
// reviews-collapsed, the five architecture readings, schema-valid,
// tidy-directory, no-dependency-facts, depends-on-unconfirmed,
// depends-on-declared, edge-unconfirmed, type-only-not-edge,
// package-not-link, scan-confirmed, No check recorded, Not run,
// check-recorded, absence-swapped, visual-locator, no-visual-locator,
// locator-not-code-link, structure-not-restored, joined-unconfirmed,
// import-text-is-data, sidecar-unconfirmed, assembly-demo,
// drive-not-review-run, and confirmation-refused.
// Named record objects: reviews-joined, review-file, wiki-page, variable,
// wiki-absent, variable-absent, wiki-scanned, variable-scanned,
// reviews-scanned, wiki-not-joined, variable-not-joined, review-not-joined,
// wiki-scan-refused, variable-scan-refused, and not-a-run.
// schemaVersion "1.0.0" and integer 1 are schema-valid.
// The package stays 0.2.0. Nothing is served, so no port is bound.

import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';

import {
  driveResult,
  importTextResult,
  openedResult,
  recordObjectCheck,
  refusalResult,
  reviewsResult,
  schemaReading,
  textShape,
} from './sandbox.mjs';

const MAX_BYTES = 8 * 1024 * 1024;
const USAGE = 'Usage: node bin/traceblueprint.mjs <artifact.json> [--snapshot <id>] [--object <id>] [--action select|focus|mark|write-reviewed-tree|run-reviewed-tree|inject|scan-sessions|scan-wiki|scan-variables|execute-html|host-computer-control|confirm-edge] [--note <text>]';

const REFUSALS = new Set([
  'write-reviewed-tree',
  'run-reviewed-tree',
  'inject',
  'scan-sessions',
  'scan-wiki',
  'scan-variables',
  'execute-html',
  'host-computer-control',
  'confirm-edge',
]);
const DRIVES = new Set(['select', 'focus', 'mark']);

function emit(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function succeed(command, result) {
  emit({ schemaVersion: 1, status: 'success', command, result });
}

function fail(command, code, message, details, exitCode) {
  const error = { code, message };
  if (details) error.details = details;
  emit({ schemaVersion: 1, status: 'error', command, error });
  process.exitCode = exitCode;
}

function stop(command, code, message, details) {
  const exitCode = code === 'invalid_usage' ? 2 : 1;
  fail(command, code, message, details, exitCode);
}

function canonicalPath(path) {
  const abs = resolve(path);
  const tail = [];
  let current = abs;
  for (;;) {
    try {
      return join(realpathSync.native(current), ...tail);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = dirname(current);
      if (parent === current) return abs;
      tail.unshift(basename(current));
      current = parent;
    }
  }
}

// Component-wise. A sibling whose name only shares a prefix, such as
// reviewed-notes beside reviewed, stays outside.
function isInside(child, parent) {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function parseArgs(argv) {
  const args = argv.slice(2);
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) return { help: true };
  let artifact = null;
  let snapshot = null;
  let objectId = null;
  let action = null;
  let note = null;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg.startsWith('-') && artifact === null) {
      artifact = arg;
      continue;
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith('-')) return { usage: true };
    index += 1;
    if (arg === '--snapshot' && snapshot === null) snapshot = value;
    else if (arg === '--object' && objectId === null) objectId = value;
    else if (arg === '--action' && action === null) action = value;
    else if (arg === '--note' && note === null) note = value;
    else return { usage: true };
  }
  if (!artifact) return { usage: true };
  return { artifact, snapshot, objectId, action, note };
}

function validNote(note) {
  if (typeof note !== 'string' || note.trim() === '') return false;
  if ([...note].length > 500) return false;
  return ![...note].some((char) => char.charCodeAt(0) < 32 || char === '\u2028' || char === '\u2029');
}

function snapshotsOf(doc) {
  if (doc && Array.isArray(doc.versions)) {
    return doc.versions
      .filter((version) => version && typeof version.id === 'string' && Array.isArray(version.nodes));
  }
  if (doc && Array.isArray(doc.nodes)) {
    const id = typeof doc.snapshotId === 'string' ? doc.snapshotId : doc.id;
    if (typeof id !== 'string' || id === '') return [];
    return [{ ...doc, id }];
  }
  return [];
}

function chooseSnapshot(doc, snapshotId) {
  const snapshots = snapshotsOf(doc);
  if (snapshots.length === 0) return { code: 'invalid_bundle', message: 'artifact has no snapshot' };
  if (snapshotId) {
    const found = snapshots.find((snapshot) => snapshot.id === snapshotId);
    if (!found) return { code: 'snapshot_not_found', message: 'snapshot not found' };
    return { snapshot: found };
  }
  if (snapshots.length === 1) return { snapshot: snapshots[0] };
  return { code: 'invalid_input', message: 'snapshot id is required when the artifact has more than one snapshot' };
}

function chooseObject(snapshot, objectId) {
  const nodes = (snapshot.nodes ?? []).filter((node) => node && typeof node.id === 'string');
  if (objectId) {
    const found = nodes.find((node) => node.id === objectId);
    if (!found) return { code: 'object_not_found', message: 'object not found' };
    return { node: found };
  }
  const node = nodes.find((item) => item.kind === 'target') ?? nodes[0];
  if (!node) return { code: 'invalid_bundle', message: 'snapshot has no object' };
  return { node };
}

function looksLikeHtml(bytes, filePath) {
  const ext = extname(filePath).toLowerCase();
  if (ext === '.html' || ext === '.htm') return true;
  const prefix = bytes.subarray(0, 128).toString('utf8').trimStart().toLowerCase();
  return prefix.startsWith('<!doctype html')
    || prefix.startsWith('<html')
    || prefix.startsWith('<script')
    || prefix.startsWith('<svg');
}

function boundaryDetails(outcome, extra) {
  return {
    outcome,
    opened: 'not-opened',
    rewritten: 'not-rewritten',
    hostPermission: 'not-requested',
    drive: 'drive-not-review-run',
    listener: 'not-served',
    ptHookInsertion: 'not-implemented',
    ...extra,
  };
}

function readChecked(artifactArg, options) {
  let reviewedReal;
  try {
    reviewedReal = realpathSync.native(process.cwd());
  } catch (error) {
    return { code: 'operation_failed', message: error.message };
  }
  let artifactReal;
  try {
    artifactReal = canonicalPath(resolve(reviewedReal, artifactArg));
  } catch (error) {
    return { code: 'input_unreadable', message: error.message };
  }
  if (isInside(artifactReal, reviewedReal)) {
    return {
      code: 'check_failed',
      message: 'artifact is inside the reviewed tree',
      details: boundaryDetails('artifact-inside-reviewed-tree'),
    };
  }
  let info;
  try {
    info = statSync(artifactReal);
  } catch (error) {
    return { code: 'input_unreadable', message: `could not read artifact: ${error.message}` };
  }
  if (!info.isFile()) return { code: 'invalid_input', message: 'artifact must be a file' };
  if (info.size > MAX_BYTES) return { code: 'input_too_large', message: 'artifact is over the 8 MiB readable ceiling' };
  const bytes = readFileSync(artifactReal);
  if (looksLikeHtml(bytes, artifactReal)) {
    return {
      code: 'check_failed',
      message: 'imported HTML was not executed',
      details: boundaryDetails('imported-html-refused', { executed: 'not-executed', importText: 'import-text-is-data' }),
    };
  }
  const body = bytes.toString('utf8');
  if (extname(artifactReal).toLowerCase() === '.jsonl' || jsonlRecords(body)) {
    return { importKind: 'import-text-is-data' };
  }
  let doc;
  try {
    doc = JSON.parse(body);
  } catch {
    return { code: 'invalid_bundle', message: 'artifact is not a JSON record' };
  }
  if (snapshotsOf(doc).length === 0) {
    const text = textShape(doc);
    if (text.mapping) return { importKind: 'sidecar-unconfirmed', schema: schemaReading(doc) };
    if (text.importText) return { importKind: 'import-text-is-data', schema: schemaReading(doc) };
    return { code: 'invalid_bundle', message: 'artifact has no snapshot' };
  }
  const chosen = chooseSnapshot(doc, options.snapshot);
  if (chosen.code) return chosen;
  const pair = reviewsResult(chosen.snapshot);
  if (pair?.reviews === 'reviews-collapsed') {
    const schema = schemaReading(doc);
    return {
      code: 'check_failed',
      message: 'the two Review controls are one object',
      details: boundaryDetails('reviews-collapsed', {
        reviews: 'reviews-collapsed',
        ...(schema ? { schemaReading: schema } : {}),
      }),
    };
  }
  const records = recordObjectCheck(doc, chosen.snapshot);
  if (records?.invalid) return { code: 'invalid_input', message: records.invalid };
  if (records?.outcome) {
    const schema = schemaReading(doc);
    return {
      code: 'check_failed',
      message: records.message,
      details: boundaryDetails(records.outcome, {
        ...records.details,
        ...(schema ? { schemaReading: schema } : {}),
      }),
    };
  }
  const object = chooseObject(chosen.snapshot, options.objectId);
  if (object.code) return object;
  return { doc, snapshot: chosen.snapshot, objectId: object.node.id };
}

function jsonlRecords(body) {
  const lines = body.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length < 2) return false;
  return lines.every((line) => {
    try {
      JSON.parse(line);
      return true;
    } catch {
      return false;
    }
  });
}

function main() {
  const parsed = parseArgs(process.argv);
  if (parsed.help) {
    succeed('help', { usage: USAGE, reviewedTree: 'working-directory', listener: 'not-served' });
    return;
  }
  if (parsed.usage) {
    stop('open', 'invalid_usage', USAGE);
    return;
  }
  const command = parsed.action ? 'drive' : 'open';
  if (parsed.note !== null && parsed.action !== 'mark') {
    stop(command, 'invalid_input', 'a note is only a mark on the synthetic board');
    return;
  }
  if (parsed.action === 'mark' && !validNote(parsed.note)) {
    stop(command, 'invalid_input', 'mark needs one single-line note of 1 to 500 characters');
    return;
  }
  if (parsed.action && REFUSALS.has(parsed.action)) {
    succeed('drive', refusalResult(parsed.action));
    return;
  }
  if (parsed.action && !DRIVES.has(parsed.action)) {
    stop('drive', 'invalid_usage', USAGE);
    return;
  }
  const checked = readChecked(parsed.artifact, parsed);
  if (checked.code) {
    stop(command, checked.code, checked.message, checked.details);
    return;
  }
  if (checked.importKind) {
    const result = importTextResult(checked.importKind);
    if (checked.schema) result.schemaReading = checked.schema;
    succeed('open', result);
    return;
  }
  const snapshotId = checked.snapshot.id;
  if (!parsed.action) {
    succeed('open', openedResult(checked.doc, checked.snapshot, snapshotId, checked.objectId));
    return;
  }
  succeed('drive', driveResult(parsed.action, checked.doc, checked.snapshot, snapshotId, checked.objectId, parsed.note));
}

main();
