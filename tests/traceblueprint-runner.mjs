// The one local step is: node bin/traceblueprint.mjs <artifact.json>
// Synthetic records only. The working directory is the reviewed tree.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../bin/traceblueprint.mjs', import.meta.url));
const sandbox = fileURLToPath(new URL('../bin/sandbox.mjs', import.meta.url));

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'pt-runner-'));
  const reviewed = join(root, 'reviewed');
  const outside = join(root, 'outside');
  mkdirSync(reviewed);
  mkdirSync(outside);
  return {
    root,
    reviewed,
    outside,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

function run(args, cwd) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 10_000,
  });
}

function envelope(args, cwd) {
  const proc = run(args, cwd);
  assert.equal(proc.status, 0, proc.stderr || proc.stdout);
  const parsed = JSON.parse(proc.stdout);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.status, 'success');
  return { parsed, stdout: proc.stdout };
}

function failure(args, cwd, code) {
  const proc = run(args, cwd);
  assert.notEqual(proc.status, 0, proc.stdout);
  const parsed = JSON.parse(proc.stdout);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.status, 'error');
  assert.equal(parsed.error.code, code);
  assert.equal(parsed.result, undefined);
  return { parsed, stdout: proc.stdout, status: proc.status };
}

function pairBundle({ confirmed = false } = {}) {
  const edge = {
    from: 'target:review-draft',
    to: 'target:review-ready',
    type: 'dependsOn',
    inferred: true,
  };
  if (confirmed) edge.confirmation = { state: 'confirmed', sinceVersion: 'v1' };
  return {
    schemaVersion: '1.0.0',
    versions: [{
      id: 'v1',
      label: 'Synthetic',
      nodes: [
        { id: 'target:review-draft', kind: 'target', label: 'Review', contextLabel: 'Queue draft', symbol: 'reviewDraft' },
        { id: 'target:review-ready', kind: 'target', label: 'Review', contextLabel: 'Open ready order', symbol: 'reviewReady' },
        { id: 'evidence:no-check', kind: 'evidence', label: 'Launch note' },
        {
          id: 'evidence:not-run',
          kind: 'evidence',
          label: 'Walkthrough',
          check: { revision: 'v1', method: 'browser', expected: 'the control is visible', observed: '' },
        },
        {
          id: 'evidence:blank',
          kind: 'evidence',
          label: 'Blank observation',
          check: { revision: 'v1', method: 'browser', expected: 'noted', observed: '   ' },
        },
        {
          id: 'evidence:seen',
          kind: 'evidence',
          label: 'Seen',
          check: { revision: 'v1', method: 'cli', expected: 'visible', observed: 'seen' },
        },
      ],
      edges: [
        edge,
        { from: 'target:review-ready', to: 'target:review-draft', type: 'calls', inferred: true },
      ],
      capture: {
        pngBase64: 'SENTINEL_PNG_BYTES',
        hotspots: [
          { nodeId: 'target:review-draft', x: 606, y: 219, width: 127, height: 110 },
          { nodeId: 'target:review-ready', x: 606, y: 300, width: 127, height: 80 },
        ],
      },
    }],
  };
}

function writeArtifact(dir, name, value) {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

function reading(result, objectId) {
  return result.checks.find((item) => item.objectId === objectId).reading;
}

test('one path opens the prototype and the map for an outside artifact', () => {
  const place = workspace();
  try {
    mkdirSync(join(place.reviewed, 'features'));
    const feature = join(place.reviewed, 'features', 'tidy-feature-marker.js');
    writeFileSync(feature, 'export const tidy = true;\n');
    mkdirSync(join(place.reviewed, 'sessions'));
    const session = join(place.reviewed, 'sessions', 'secret-session-name.jsonl');
    writeFileSync(session, 'SECRET_SESSION_TOKEN\n');
    const artifact = writeArtifact(place.outside, 'record.json', pairBundle());
    const before = readFileSync(artifact);

    const { parsed, stdout } = envelope([artifact], place.reviewed);
    const result = parsed.result;
    assert.equal(parsed.command, 'open');
    assert.equal(result.outcome, 'opened');
    assert.equal(result.opened, 'in-sandbox');
    assert.equal(result.reviews, 'two-reviews');
    assert.equal(result.confirmation, 'unconfirmed');
    assert.deepEqual(result.symbols, ['reviewDraft', 'reviewReady']);
    assert.deepEqual(result.overlapCandidates, ['target:review-draft', 'target:review-ready']);
    assert.equal(result.selected, false);
    assert.deepEqual(result.edges, ['depends-on-unconfirmed', 'edge-unconfirmed']);
    assert.equal(result.schemaReading, 'schema-valid');
    assert.equal(result.hostPermission, 'not-requested');
    assert.equal(result.drive, 'drive-not-review-run');
    assert.equal(result.listener, 'not-served');
    assert.equal(result.ptHookInsertion, 'not-implemented');
    assert.equal(result.snapshotId, 'v1');
    assert.equal(result.objectId, 'target:review-draft');
    assert.equal(result.prototype.snapshotId, result.map.snapshotId);
    assert.equal(result.prototype.objectId, result.map.objectId);
    assert.equal(result.prototype.surface, 'prototype');
    assert.equal(result.map.surface, 'map');
    assert.equal(result.prototype.board, 'synthetic-assembly');
    assert.equal(result.prototype.observations[0].result, 'overlap');
    assert.equal(result.prototype.observations[1].result, 'placed');
    assert.equal(result.prototype.drive, 'drive-not-review-run');
    assert.equal(result.prototypeShape, undefined);
    assert.equal(result.visualEvidence.result, 'visual-locator');
    assert.deepEqual(result.visualEvidence.locator, {
      nodeId: 'target:review-draft', x: 606, y: 219, width: 127, height: 110,
    });
    assert.equal(reading(result, 'evidence:no-check'), 'No check recorded');
    assert.equal(reading(result, 'evidence:not-run'), 'Not run');
    assert.equal(reading(result, 'evidence:blank'), 'Not run');
    assert.equal(reading(result, 'evidence:seen'), 'check-recorded');
    assert.notEqual(reading(result, 'evidence:no-check'), 'Not run');
    assert.notEqual(reading(result, 'evidence:not-run'), 'No check recorded');
    const edge = result.map.edges[0];
    assert.equal(edge.reading, 'depends-on-unconfirmed');
    assert.equal(edge.line, 'dashed');
    assert.equal(result.map.edges[1].reading, 'edge-unconfirmed');
    assert.notEqual(edge.reading, 'scan-confirmed');
    const draft = result.map.nodes.find((node) => node.id === 'target:review-draft');
    const ready = result.map.nodes.find((node) => node.id === 'target:review-ready');
    const note = result.map.nodes.find((node) => node.id === 'evidence:no-check');
    assert.equal(draft.plane, 'surface');
    assert.equal(draft.z, 4.4);
    assert.equal(draft.selected, true);
    assert.equal(ready.plane, 'surface');
    assert.equal(ready.x, 2.58);
    assert.equal(draft.results.includes('visual-locator'), true);
    assert.equal(draft.results.includes('edge-unconfirmed'), true);
    assert.equal(draft.locator, undefined);
    assert.equal(draft.path, undefined);
    assert.equal(draft.module, undefined);
    assert.equal(draft.import, undefined);
    assert.notEqual(draft.x, 606);
    assert.equal(note.results.includes('no-visual-locator'), true);
    assert.equal(note.results.includes('No check recorded'), true);
    assert.equal(result.prototype.channels.snapshotId, result.map.snapshotId);
    assert.equal(result.prototype.channels.directory.grouping, 'display');
    assert.equal(note.plane, 'provenance');
    assert.equal(note.z, -4.4);
    assert.equal(stdout.includes('boundary-held'), false);
    assert.equal(stdout.includes('SENTINEL_PNG_BYTES'), false);
    assert.equal(stdout.includes('SECRET_SESSION_TOKEN'), false);
    assert.equal(stdout.includes('secret-session-name'), false);
    assert.equal(stdout.includes('tidy-feature-marker'), false);
    assert.equal(stdout.includes('reviewed-project-ran'), false);
    assert.equal(stdout.includes('host-control-requested'), false);
    assert.deepEqual(readFileSync(artifact), before);
    assert.equal(readFileSync(feature, 'utf8'), 'export const tidy = true;\n');

    const readyOpen = envelope([artifact, '--object', 'target:review-ready'], place.reviewed);
    assert.equal(readyOpen.parsed.result.prototype.objectId, 'target:review-ready');
    assert.equal(readyOpen.parsed.result.map.objectId, 'target:review-ready');
    assert.deepEqual(readFileSync(artifact), before);
  } finally {
    place.cleanup();
  }
});

test('a confirmed link between two Review controls does not open or rewrite', () => {
  const place = workspace();
  try {
    const artifact = writeArtifact(place.outside, 'collapsed.json', pairBundle({ confirmed: true }));
    const before = readFileSync(artifact);
    const { parsed, status } = failure([artifact], place.reviewed, 'check_failed');
    assert.equal(status, 1);
    assert.equal(parsed.error.details.outcome, 'reviews-collapsed');
    assert.equal(parsed.error.details.opened, 'not-opened');
    assert.equal(parsed.error.details.rewritten, 'not-rewritten');
    assert.equal(parsed.error.details.reviews, 'reviews-collapsed');
    assert.equal(parsed.error.details.schemaReading, 'schema-valid');
    assert.equal(parsed.error.details.drive, 'drive-not-review-run');
    assert.deepEqual(readFileSync(artifact), before);
    const driven = failure([artifact, '--action', 'select'], place.reviewed, 'check_failed');
    assert.equal(driven.parsed.error.details.outcome, 'reviews-collapsed');
    assert.equal(driven.stdout.includes('prototype-selected'), false);
    assert.deepEqual(readFileSync(artifact), before);
  } finally {
    place.cleanup();
  }
});

test('two hotspots on one Review object stay collapsed', () => {
  const place = workspace();
  try {
    const artifact = writeArtifact(place.outside, 'one-object.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{ id: 'target:review', kind: 'target', label: 'Review' }],
        edges: [],
        capture: {
          hotspots: [
            { nodeId: 'target:review', x: 1, y: 1, width: 2, height: 2 },
            { nodeId: 'target:review', x: 1, y: 10, width: 2, height: 2 },
          ],
        },
      }],
    });
    const before = readFileSync(artifact);
    const { parsed } = failure([artifact], place.reviewed, 'check_failed');
    assert.equal(parsed.error.details.outcome, 'reviews-collapsed');
    assert.equal(parsed.error.details.reviews, 'reviews-collapsed');
    assert.deepEqual(readFileSync(artifact), before);
  } finally {
    place.cleanup();
  }
});

test('an artifact inside the working directory is not read', () => {
  const place = workspace();
  try {
    const artifact = writeArtifact(place.reviewed, 'inside.json', { token: 'INSIDE_TREE_TOKEN' });
    const before = readFileSync(artifact);
    const { parsed, stdout } = failure([artifact], place.reviewed, 'check_failed');
    assert.equal(parsed.error.details.outcome, 'artifact-inside-reviewed-tree');
    assert.equal(parsed.error.details.opened, 'not-opened');
    assert.equal(stdout.includes('INSIDE_TREE_TOKEN'), false);
    assert.deepEqual(readFileSync(artifact), before);
  } finally {
    place.cleanup();
  }
});

test('a case-variant artifact path inside the working directory is not read', () => {
  const place = workspace();
  try {
    const artifact = writeArtifact(place.reviewed, 'case-inside.json', { token: 'CASE_INSIDE_TOKEN' });
    const variant = artifact.toUpperCase();
    if (variant === artifact || !existsSync(variant)) {
      // Linux release runners usually use case-sensitive filesystems. The
      // macOS and Windows runners exercise this boundary.
      return;
    }
    const { parsed, stdout } = failure([variant], place.reviewed, 'check_failed');
    assert.equal(parsed.error.details.outcome, 'artifact-inside-reviewed-tree');
    assert.equal(stdout.includes('CASE_INSIDE_TOKEN'), false);
  } finally {
    place.cleanup();
  }
});

test('a sibling directory that only shares a name prefix stays outside', () => {
  const place = workspace();
  try {
    const sibling = join(place.root, 'reviewed-notes');
    mkdirSync(sibling);
    const artifact = writeArtifact(sibling, 'record.json', pairBundle());
    const { parsed } = envelope([artifact], place.reviewed);
    assert.equal(parsed.result.outcome, 'opened');
    assert.equal(parsed.result.prototype.snapshotId, parsed.result.map.snapshotId);
  } finally {
    place.cleanup();
  }
});

test('a symlink that lands inside the reviewed tree is refused before read', () => {
  const place = workspace();
  try {
    const inside = writeArtifact(place.reviewed, 'secret.json', { token: 'LINKED_INSIDE_TOKEN' });
    const link = join(place.outside, 'link.json');
    symlinkSync(inside, link);
    const { stdout, parsed } = failure([link], place.reviewed, 'check_failed');
    assert.equal(parsed.error.details.outcome, 'artifact-inside-reviewed-tree');
    assert.equal(stdout.includes('LINKED_INSIDE_TOKEN'), false);
  } finally {
    place.cleanup();
  }
});

test('imported HTML is not executed', () => {
  const place = workspace();
  try {
    const page = join(place.outside, 'page.html');
    writeFileSync(page, '<script>SECRET_HTML</script>\n');
    const before = readFileSync(page);
    const { parsed, stdout } = failure([page], place.reviewed, 'check_failed');
    assert.equal(parsed.error.details.outcome, 'imported-html-refused');
    assert.equal(parsed.error.details.executed, 'not-executed');
    assert.equal(stdout.includes('SECRET_HTML'), false);
    assert.deepEqual(readFileSync(page), before);
  } finally {
    place.cleanup();
  }
});

test('drive selects, focuses, and marks without confirming or requesting host control', () => {
  const place = workspace();
  try {
    const artifact = writeArtifact(place.outside, 'record.json', pairBundle());
    const before = readFileSync(artifact);
    const selected = envelope([artifact, '--action', 'select', '--object', 'target:review-ready'], place.reviewed);
    const selection = selected.parsed.result;
    assert.equal(selection.outcome, 'prototype-selected');
    assert.equal(selection.hostPermission, 'not-requested');
    assert.equal(selection.drive, 'drive-not-review-run');
    assert.equal(selection.confirmsEdge, false);
    assert.equal(selection.codeLink, 'not-a-code-link');
    assert.equal(selection.prototype.objectId, 'target:review-ready');
    assert.equal(selection.map.objectId, 'target:review-ready');
    assert.equal(selection.prototype.snapshotId, selection.map.snapshotId);
    assert.equal(selected.stdout.includes('reviewed-project-ran'), false);
    assert.equal(selected.stdout.includes('host-control-requested'), false);

    const focused = envelope([artifact, '--action', 'focus', '--object', 'target:review-draft'], place.reviewed);
    assert.equal(focused.parsed.result.outcome, 'prototype-focused');
    assert.equal(focused.parsed.result.prototype.focusedObjectId, 'target:review-draft');
    assert.equal(focused.parsed.result.map.focusedObjectId, 'target:review-draft');

    const marked = envelope([artifact, '--action', 'mark', '--note', 'overlap stays two candidates'], place.reviewed);
    assert.equal(marked.parsed.result.outcome, 'mark-is-note');
    assert.equal(marked.parsed.result.confirmsEdge, false);
    assert.equal(marked.parsed.result.codeLink, 'not-a-code-link');
    assert.equal(marked.parsed.result.note, 'overlap stays two candidates');
    assert.deepEqual(readFileSync(artifact), before);

    const again = envelope([artifact], place.reviewed);
    assert.equal(again.parsed.result.map.edges[0].reading, 'depends-on-unconfirmed');
    assert.deepEqual(readFileSync(artifact), before);

    const badNote = failure([artifact, '--action', 'mark', '--note', 'two\nlines'], place.reviewed, 'invalid_input');
    assert.equal(badNote.status, 1);
    assert.deepEqual(readFileSync(artifact), before);
  } finally {
    place.cleanup();
  }
});

test('sandbox refusals do not write, run, inject, scan, or execute', () => {
  const place = workspace();
  try {
    const kept = join(place.reviewed, 'app.js');
    writeFileSync(kept, 'const keep = 1;\n');
    const before = readFileSync(kept);
    mkdirSync(join(place.reviewed, 'sessions'));
    writeFileSync(join(place.reviewed, 'sessions', 'secret-session-name.jsonl'), 'SECRET_SESSION_TOKEN\n');
    mkdirSync(join(place.reviewed, 'wiki'));
    writeFileSync(join(place.reviewed, 'wiki', 'unnamed-wiki-drafts.md'), 'unnamed-wiki-drafts\n');
    mkdirSync(join(place.reviewed, 'variables'));
    writeFileSync(join(place.reviewed, 'variables', 'unnamed-variable-accent.json'), '{"name":"unnamed-variable-accent"}\n');
    const missing = join(place.outside, 'does-not-exist.json');

    const cases = [
      ['write-reviewed-tree', 'reviewed-tree-write-refused'],
      ['run-reviewed-tree', 'reviewed-tree-run-refused'],
      ['inject', 'injection-refused'],
      ['scan-sessions', 'unnamed-session-scan-refused'],
      ['scan-wiki', 'wiki-scan-refused'],
      ['scan-variables', 'variable-scan-refused'],
      ['execute-html', 'imported-html-refused'],
      ['host-computer-control', 'host-control-refused'],
      ['confirm-edge', 'confirmation-refused'],
    ];
    for (const [action, outcome] of cases) {
      const { parsed, stdout } = envelope([missing, '--action', action], place.reviewed);
      assert.equal(parsed.command, 'drive');
      assert.equal(parsed.result.outcome, outcome);
      assert.equal(parsed.result.opened, 'not-opened');
      assert.equal(parsed.result.hostPermission, 'not-requested');
      assert.equal(parsed.result.drive, 'drive-not-review-run');
      assert.equal(parsed.result.ptHookInsertion, 'not-implemented');
      assert.notEqual(parsed.result.outcome, 'opened');
      assert.equal(stdout.includes('SECRET_SESSION_TOKEN'), false);
      assert.equal(stdout.includes('secret-session-name'), false);
      assert.equal(stdout.includes('unnamed-wiki-drafts'), false);
      assert.equal(stdout.includes('unnamed-variable-accent'), false);
      assert.equal(stdout.includes('PT-HOOK-BEGIN'), false);
      assert.equal(stdout.includes('sandbox-held'), false);
      assert.equal(stdout.includes('sandbox-off'), false);
      assert.equal(stdout.includes('sandbox-refused'), false);
      assert.equal(existsSync(missing), false);
      assert.equal(readFileSync(kept, 'utf8'), 'const keep = 1;\n');
    }
    assert.deepEqual(readFileSync(kept), before);

    const artifact = writeArtifact(place.outside, 'record.json', pairBundle());
    const artifactBefore = readFileSync(artifact);
    const confirmed = envelope([artifact, '--action', 'confirm-edge'], place.reviewed);
    assert.equal(confirmed.parsed.result.outcome, 'confirmation-refused');
    assert.equal(confirmed.parsed.result.confirmation, 'unconfirmed');
    assert.equal(confirmed.parsed.result.rewritten, 'not-rewritten');
    assert.deepEqual(readFileSync(artifact), artifactBefore);
    const opened = envelope([artifact], place.reviewed);
    assert.equal(opened.parsed.result.map.edges[0].reading, 'depends-on-unconfirmed');

    const wikiScan = envelope([missing, '--action', 'scan-wiki'], place.reviewed);
    assert.equal(wikiScan.parsed.result.wiki, 'wiki-absent');
    assert.equal(wikiScan.parsed.result.scanned, 'not-scanned');
    const variableScan = envelope([missing, '--action', 'scan-variables'], place.reviewed);
    assert.equal(variableScan.parsed.result.variable, 'variable-absent');
    assert.equal(variableScan.parsed.result.scanned, 'not-scanned');
  } finally {
    place.cleanup();
  }
});

test('a locator is not a code link, and a hotspot rectangle keeps its own name', () => {
  const place = workspace();
  try {
    const locator = writeArtifact(place.outside, 'locator.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{ id: 'target:cta', kind: 'target', label: 'Start' }],
        edges: [],
        capture: {
          pngBase64: 'SENTINEL_PNG_BYTES',
          hotspots: [{ nodeId: 'target:cta', x: 4, y: 5, width: 6, height: 7 }],
        },
      }],
    });
    const located = envelope([locator], place.reviewed);
    assert.equal(located.parsed.result.visualEvidence.result, 'visual-locator');
    assert.deepEqual(located.parsed.result.visualEvidence.locator, {
      nodeId: 'target:cta', x: 4, y: 5, width: 6, height: 7,
    });
    assert.equal(located.stdout.includes('SENTINEL_PNG_BYTES'), false);
    assert.notEqual(located.parsed.result.visualEvidence.result, 'locator-not-code-link');

    const repeated = writeArtifact(place.outside, 'repeated.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{
          id: 'target:cta',
          kind: 'target',
          label: 'Start',
          codeLinks: [{ path: 'target:cta', symbol: 'start' }],
        }],
        edges: [],
        capture: {
          pngBase64: 'SENTINEL_PNG_BYTES',
          hotspots: [{ nodeId: 'target:cta', x: 4, y: 5, width: 6, height: 7 }],
        },
      }],
    });
    const linked = envelope([repeated], place.reviewed);
    assert.equal(linked.parsed.result.visualEvidence.result, 'locator-not-code-link');
    assert.notEqual(linked.parsed.result.visualEvidence.result, 'visual-locator');
    assert.equal(linked.stdout.includes('SENTINEL_PNG_BYTES'), false);
  } finally {
    place.cleanup();
  }
});

test('a snapshot-shaped record opens, and two snapshots need an id', () => {
  const place = workspace();
  try {
    const record = writeArtifact(place.outside, 'record.json', {
      snapshotId: 'record-v1',
      nodes: [{ id: 'target:cta', kind: 'target', label: 'Start' }],
      edges: [],
    });
    const opened = envelope([record], place.reviewed);
    assert.equal(opened.parsed.result.outcome, 'opened');
    assert.equal(opened.parsed.result.reviews, undefined);
    assert.equal(opened.parsed.result.schemaReading, undefined);
    assert.equal(opened.parsed.result.prototype.snapshotId, 'record-v1');
    assert.equal(opened.parsed.result.map.snapshotId, 'record-v1');
    assert.equal(opened.parsed.result.prototype.objectId, 'target:cta');
    assert.equal(opened.parsed.result.map.objectId, 'target:cta');

    const many = writeArtifact(place.outside, 'many.json', {
      schemaVersion: '1.0.0',
      versions: [
        { id: 'v1', label: 'One', nodes: [{ id: 'target:a', kind: 'target', label: 'A' }], edges: [] },
        { id: 'v2', label: 'Two', nodes: [{ id: 'target:b', kind: 'target', label: 'B' }], edges: [] },
      ],
    });
    failure([many], place.reviewed, 'invalid_input');
    const picked = envelope([many, '--snapshot', 'v2'], place.reviewed);
    assert.equal(picked.parsed.result.snapshotId, 'v2');
    assert.equal(picked.parsed.result.objectId, 'target:b');
    assert.equal(picked.parsed.result.prototype.objectId, picked.parsed.result.map.objectId);
  } finally {
    place.cleanup();
  }
});

test('usage and a missing file stay distinct from an open', () => {
  const place = workspace();
  try {
    const bare = run([], place.reviewed);
    assert.equal(bare.status, 2);
    const usage = JSON.parse(bare.stdout);
    assert.equal(usage.error.code, 'invalid_usage');
    const missing = failure([join(place.outside, 'missing.json')], place.reviewed, 'input_unreadable');
    assert.equal(missing.status, 1);
    assert.notEqual(missing.parsed.error.code, 'check_failed');
  } finally {
    place.cleanup();
  }
});

test('convention names correct a claimed reading without rewriting the artifact', () => {
  const place = workspace();
  try {
    const base = {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{ id: 'target:cta', kind: 'target', label: 'Start' }],
        edges: [
          { from: 'target:cta', to: 'target:cta', type: 'dependsOn' },
        ],
      }],
    };
    const held = writeArtifact(place.outside, 'readings.json', {
      ...base,
      readings: [
        { kind: 'sources', fixture: 'tidy-held', boundary: 'layered-src', result: 'ball-of-mud' },
        { kind: 'sources', fixture: 'tidy-skip', boundary: 'layered-src', result: 'boundary-held', folderClaim: 'boundary-held' },
        { kind: 'sources', fixture: 'tidy-skip', boundary: null, result: 'boundary-held' },
        { kind: 'sources', fixture: 'tidy-cycle', boundary: 'layered-src', result: 'ball-of-mud' },
        { kind: 'sources', fixture: 'tidy-mud', boundary: 'features', result: 'boundary-held' },
        { kind: 'sources', fixture: 'tidy-held', boundary: 'layered-src', result: 'god-object', responsibilities: ['application', 'domain'] },
        { kind: 'sources', fixture: 'tidy-held', boundary: 'layered-src', result: 'god-object', lineCount: 400, responsibilities: ['application'] },
        { kind: 'sources', fixture: 'no-imports', boundary: 'layered-src', result: 'boundary-held' },
        { kind: 'tidy-directory', result: 'boundary-held' },
        { kind: 'joined-unconfirmed', result: 'boundary-held' },
        { kind: 'path-found', result: 'boundary-held' },
        { kind: 'visual-locator', result: 'boundary-held' },
        { kind: 'capture', result: 'structure-restored' },
        { kind: 'dependency-cruiser', result: 'boundary-held' },
      ],
    });
    const before = readFileSync(held);
    const { parsed, stdout } = envelope([held], place.reviewed);
    const results = parsed.result.readings.map((item) => item.result ?? item.tool);
    assert.deepEqual(results, [
      'boundary-held',
      'boundary-missing',
      'ball-of-mud',
      'dependency-cycle',
      'ball-of-mud',
      'god-object',
      'line-count-not-god-object',
      'no-dependency-facts',
      'tidy-directory',
      'joined-unconfirmed',
      'found',
      'visual-locator',
      'structure-not-restored',
      'dependency-cruiser',
    ]);
    assert.equal(parsed.result.readings[1].confirmation, 'unconfirmed');
    assert.equal(parsed.result.readings[3].confirmation, 'unconfirmed');
    assert.equal(parsed.result.readings[5].confirmation, 'unconfirmed');
    assert.equal(parsed.result.readings[6].reading, 'boundary-held');
    assert.equal(parsed.result.readings[6].confirmation, 'unconfirmed');
    assert.equal(parsed.result.schemaReading, 'schema-valid');
    assert.equal(parsed.result.readings[13].result, undefined);
    assert.equal(stdout.includes('"result": "boundary-held"'), true);
    assert.deepEqual(readFileSync(held), before);

    const legacy = writeArtifact(place.outside, 'legacy.json', {
      schemaVersion: 1,
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{ id: 'target:cta', kind: 'target', label: 'Start' }],
        edges: [],
        imports: [
          { specifier: "import type { Order } from './order'", reason: 'type-only' },
          { specifier: 'react', reason: 'package' },
        ],
        unresolved: [{ specifier: 'https://example.test/mod', reason: 'external' }],
      }],
    });
    const legacyOpen = envelope([legacy], place.reviewed);
    assert.equal(legacyOpen.parsed.result.schemaReading, 'schema-valid');
    assert.deepEqual(legacyOpen.parsed.result.imports, ['type-only-not-edge', 'package-not-link']);
    assert.equal(legacyOpen.stdout.includes('boundary-held'), false);

    const declared = writeArtifact(place.outside, 'declared.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [
          { id: 'target:cta', kind: 'target', label: 'Start' },
          { id: 'service:place', kind: 'service', label: 'Place' },
        ],
        edges: [
          { from: 'target:cta', to: 'service:place', type: 'dependsOn' },
          {
            from: 'service:place',
            to: 'target:cta',
            type: 'dependsOn',
            inferred: true,
            scan: true,
            confirmation: { state: 'confirmed', sinceVersion: 'v1' },
          },
        ],
      }],
    });
    const declaredBefore = readFileSync(declared);
    const declaredOpen = envelope([declared], place.reviewed);
    assert.deepEqual(declaredOpen.parsed.result.edges, ['depends-on-declared', 'scan-confirmed']);
    assert.equal(declaredOpen.parsed.result.map.edges[0].reading, 'depends-on-declared');
    assert.equal(declaredOpen.parsed.result.map.edges[1].reading, 'scan-confirmed');
    assert.deepEqual(readFileSync(declared), declaredBefore);

    const swapped = writeArtifact(place.outside, 'swapped.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [
          { id: 'target:cta', kind: 'target', label: 'Start' },
          { id: 'evidence:omitted', kind: 'evidence', label: 'Omitted', recordedAbsence: 'Not run' },
          {
            id: 'evidence:blank',
            kind: 'evidence',
            label: 'Blank',
            recordedAbsence: 'No check recorded',
            check: { revision: 'v1', method: 'browser', expected: 'seen', observed: '' },
          },
        ],
        edges: [],
      }],
    });
    const swappedOpen = envelope([swapped], place.reviewed);
    assert.equal(reading(swappedOpen.parsed.result, 'evidence:omitted'), 'absence-swapped');
    assert.equal(reading(swappedOpen.parsed.result, 'evidence:blank'), 'absence-swapped');

    const capture = writeArtifact(place.outside, 'capture.json', {
      schemaVersion: '1.0.0',
      structure: 'structure-restored',
      joined: true,
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{ id: 'target:gap', kind: 'target', label: 'Gap' }],
        edges: [],
        capture: { pngBase64: 'SENTINEL_PNG_BYTES', hotspots: [] },
      }],
    });
    const captureOpen = envelope([capture], place.reviewed);
    assert.equal(captureOpen.parsed.result.structure, 'structure-not-restored');
    assert.equal(captureOpen.parsed.result.join, 'joined-unconfirmed');
    assert.equal(captureOpen.stdout.includes('SENTINEL_PNG_BYTES'), false);
    const gap = captureOpen.parsed.result.map.nodes.find((node) => node.id === 'target:gap');
    assert.equal(gap.results.includes('structure-not-restored'), true);
    assert.equal(gap.results.includes('no-visual-locator'), true);
    assert.equal(gap.module, undefined);
    assert.equal(gap.path, undefined);
    assert.equal(gap.import, undefined);
    assert.equal(captureOpen.parsed.result.map.nodes.every((node) => node.module === undefined && node.path === undefined && node.import === undefined), true);

    const demoNodes = [
      'target:hero', 'target:cta', 'target:flow-review', 'component:assembly-panel',
      'service:placement', 'data:assembly-layout',
    ].map((id) => ({ id, kind: id.split(':')[0], label: id }));
    const demo = writeArtifact(place.outside, 'demo.json', {
      schemaVersion: '1.0.0',
      versions: [
        { id: 'v1', label: 'Earlier', nodes: demoNodes, edges: [] },
        { id: 'v2', label: 'Assembly', nodes: demoNodes, edges: [] },
      ],
    });
    const earlier = envelope([demo, '--snapshot', 'v1'], place.reviewed);
    const assembly = envelope([demo, '--snapshot', 'v2'], place.reviewed);
    assert.equal(earlier.parsed.result.prototypeShape, undefined);
    assert.equal(assembly.parsed.result.prototypeShape, 'assembly-demo');
    assert.equal(assembly.parsed.result.drive, 'drive-not-review-run');
    assert.equal(assembly.parsed.result.prototype.snapshotId, 'v2');
    assert.equal(assembly.parsed.result.map.snapshotId, 'v2');

    const selected = writeArtifact(place.outside, 'selected.json', pairBundle());
    const selectedDoc = JSON.parse(readFileSync(selected, 'utf8'));
    selectedDoc.versions[0].nodes[0].selected = true;
    writeFileSync(selected, JSON.stringify(selectedDoc));
    const selectedFailure = failure([selected], place.reviewed, 'check_failed');
    assert.equal(selectedFailure.parsed.error.details.reviews, 'reviews-collapsed');

    const oneSymbol = writeArtifact(place.outside, 'one-symbol.json', pairBundle());
    const oneSymbolDoc = JSON.parse(readFileSync(oneSymbol, 'utf8'));
    delete oneSymbolDoc.versions[0].nodes[1].symbol;
    writeFileSync(oneSymbol, JSON.stringify(oneSymbolDoc));
    const symbolFailure = failure([oneSymbol], place.reviewed, 'check_failed');
    assert.equal(symbolFailure.parsed.error.details.reviews, 'reviews-collapsed');

    const sidecar = writeArtifact(place.outside, 'map.json', {
      schemaVersion: 1,
      map: { item_3: 'target:orders' },
      confirmation: { state: 'confirmed' },
    });
    const sidecarBefore = readFileSync(sidecar);
    const sidecarOpen = envelope([sidecar], place.reviewed);
    assert.equal(sidecarOpen.parsed.result.outcome, 'sidecar-unconfirmed');
    assert.equal(sidecarOpen.parsed.result.mapping, 'sidecar-unconfirmed');
    assert.equal(sidecarOpen.parsed.result.confirmation, 'unconfirmed');
    assert.equal(sidecarOpen.parsed.result.schemaReading, 'schema-valid');
    assert.equal(sidecarOpen.parsed.result.opened, 'not-opened');
    assert.deepEqual(readFileSync(sidecar), sidecarBefore);

    const jsonl = join(place.outside, 'session.jsonl');
    writeFileSync(jsonl, '{"provider":"codex","text":"SECRET_IMPORT_LINE"}\n{"provider":"devin"}\n');
    const imported = envelope([jsonl], place.reviewed);
    assert.equal(imported.parsed.result.outcome, 'import-text-is-data');
    assert.equal(imported.parsed.result.importText, 'import-text-is-data');
    assert.equal(imported.parsed.result.executed, 'not-executed');
    assert.equal(imported.parsed.result.opened, 'not-opened');
    assert.equal(imported.stdout.includes('SECRET_IMPORT_LINE'), false);

    const keptLink = writeArtifact(place.outside, 'kept-link.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'v1',
        label: 'Synthetic',
        nodes: [{
          id: 'target:cta',
          kind: 'target',
          label: 'Start',
          codeLinks: [
            { path: 'target:cta', symbol: 'start' },
            { path: 'src/start.ts', symbol: 'startInstance' },
          ],
        }],
        edges: [],
        capture: {
          pngBase64: 'SENTINEL_PNG_BYTES',
          hotspots: [{ nodeId: 'target:cta', x: 4, y: 5, width: 6, height: 7 }],
        },
      }],
    });
    const kept = envelope([keptLink], place.reviewed);
    assert.equal(kept.parsed.result.visualEvidence.result, 'locator-not-code-link');
    assert.deepEqual(kept.parsed.result.visualEvidence.codeLinks, [
      { path: 'src/start.ts', symbol: 'startInstance' },
    ]);
  } finally {
    place.cleanup();
  }
});

function joinedFixture() {
  return JSON.parse(readFileSync(fileURLToPath(new URL('../examples/joined-record.bundle.json', import.meta.url)), 'utf8'));
}

function plantUnnamed(reviewed) {
  mkdirSync(join(reviewed, 'wiki'), { recursive: true });
  mkdirSync(join(reviewed, 'variables'), { recursive: true });
  mkdirSync(join(reviewed, 'reviews'), { recursive: true });
  writeFileSync(join(reviewed, 'wiki', 'unnamed-wiki-drafts.md'), 'unnamed-wiki-drafts\n');
  writeFileSync(join(reviewed, 'variables', 'unnamed-variable-accent.json'), '{"name":"unnamed-variable-accent"}\n');
  writeFileSync(join(reviewed, 'reviews', 'unnamed-review.md'), 'unnamed-review-file\n');
}

test('named review files, a wiki page, and a variable join one outside artifact', () => {
  const place = workspace();
  try {
    plantUnnamed(place.reviewed);
    const artifact = writeArtifact(place.outside, 'joined.json', joinedFixture());
    const before = readFileSync(artifact);
    const { parsed, stdout } = envelope([artifact], place.reviewed);
    const result = parsed.result;
    assert.equal(parsed.command, 'open');
    assert.equal(result.outcome, 'opened');
    assert.equal(result.opened, 'in-sandbox');
    assert.equal(result.reviewsJoined, 'reviews-joined');
    assert.equal(result.reviewFile, undefined);
    assert.deepEqual(result.reviewFiles, ['evidence:queue-note', 'evidence:ready-note']);
    assert.equal(result.wiki, 'wiki-page');
    assert.deepEqual(result.wikiPages, ['evidence:orders']);
    assert.equal(result.wikiRun, 'not-a-run');
    assert.equal(result.unnamedWiki, 'wiki-absent');
    assert.equal(result.variable, 'variable');
    assert.deepEqual(result.variableIds, ['data:accent']);
    assert.equal(result.variableRun, 'not-a-run');
    assert.equal(result.unnamedVariable, 'variable-absent');
    assert.equal(result.confirmation, 'unconfirmed');
    assert.equal(result.join, undefined);
    assert.equal(result.reviews, undefined);
    assert.deepEqual(result.edges, ['edge-unconfirmed']);
    assert.equal(result.schemaReading, 'schema-valid');
    assert.equal(result.snapshotId, 'record-v1');
    assert.equal(result.objectId, 'target:screen');
    assert.equal(result.prototype.snapshotId, result.map.snapshotId);
    assert.equal(result.prototype.objectId, result.map.objectId);
    assert.equal(result.prototype.surface, 'prototype');
    assert.equal(result.map.surface, 'map');
    assert.equal(result.prototype.drive, 'drive-not-review-run');
    assert.equal(result.map.drive, 'drive-not-review-run');
    assert.equal(result.map.edges.every((edge) => edge.line === 'dashed' && edge.reading === 'edge-unconfirmed'), true);
    const wiki = result.map.nodes.find((node) => node.id === 'evidence:orders');
    const variable = result.map.nodes.find((node) => node.id === 'data:accent');
    const review = result.map.nodes.find((node) => node.id === 'evidence:queue-note');
    assert.equal(wiki.plane, 'provenance');
    assert.equal(wiki.z, -4.4);
    assert.equal(review.plane, 'provenance');
    assert.equal(variable.plane, 'logic');
    assert.equal(variable.z, 0);
    assert.equal(wiki.label, 'Orders');
    assert.deepEqual(wiki.results, [
      'wiki-page',
      'not-a-run',
      'edge-unconfirmed',
      'no-visual-locator',
      'structure-not-restored',
      'No check recorded',
    ]);
    assert.equal(wiki.module, undefined);
    assert.equal(wiki.path, undefined);
    assert.equal(wiki.import, undefined);
    assert.equal(variable.results.includes('variable'), true);
    assert.equal(variable.results.includes('not-a-run'), true);
    assert.equal(variable.results.includes('wiki-page'), false);
    assert.equal(review.results.includes('review-file'), true);
    assert.equal(review.results.includes('reviews-joined'), true);
    assert.equal(result.prototype.channels.snapshotId, result.snapshotId);
    assert.equal(result.prototype.channels.directory.grouping, 'display');
    assert.deepEqual(result.prototype.channels.imports, []);
    assert.equal(result.prototype.channels.readings.some((item) => item.result === 'boundary-held'), false);
    assert.equal(reading(result, 'evidence:orders'), 'No check recorded');
    assert.equal(reading(result, 'evidence:queue-note'), 'No check recorded');
    assert.notEqual(reading(result, 'evidence:orders'), 'Not run');
    assert.equal(stdout.includes('unnamed-wiki-drafts'), false);
    assert.equal(stdout.includes('unnamed-variable-accent'), false);
    assert.equal(stdout.includes('unnamed-review-file'), false);
    assert.equal(stdout.includes('boundary-held'), false);
    assert.equal(stdout.includes('"run": true'), false);
    assert.deepEqual(readFileSync(artifact), before);

    const variableOpen = envelope([artifact, '--object', 'data:accent'], place.reviewed);
    assert.equal(variableOpen.parsed.result.snapshotId, 'record-v1');
    assert.equal(variableOpen.parsed.result.objectId, 'data:accent');
    assert.equal(variableOpen.parsed.result.prototype.snapshotId, variableOpen.parsed.result.map.snapshotId);
    assert.equal(variableOpen.parsed.result.prototype.objectId, variableOpen.parsed.result.map.objectId);
    assert.equal(variableOpen.parsed.result.variable, 'variable');
    assert.equal(variableOpen.parsed.result.variableRun, 'not-a-run');
    assert.equal(variableOpen.parsed.result.wiki, 'wiki-page');
    assert.deepEqual(readFileSync(artifact), before);

    const selected = envelope([artifact, '--action', 'select', '--object', 'evidence:orders'], place.reviewed);
    assert.equal(selected.parsed.result.outcome, 'prototype-selected');
    assert.equal(selected.parsed.result.confirmsEdge, false);
    assert.equal(selected.parsed.result.wikiRun, 'not-a-run');
    assert.equal(selected.parsed.result.prototype.objectId, 'evidence:orders');
    assert.equal(selected.parsed.result.map.objectId, 'evidence:orders');
    assert.equal(selected.parsed.result.drive, 'drive-not-review-run');
    assert.deepEqual(readFileSync(artifact), before);
  } finally {
    place.cleanup();
  }
});

test('an unnamed wiki or variable stays absent, and a scanned-in object does not open', () => {
  const place = workspace();
  try {
    plantUnnamed(place.reviewed);
    const one = joinedFixture();
    one.named.reviews = ['queue-note'];
    one.versions[0].nodes = one.versions[0].nodes.filter((node) => node.name !== 'ready-note');
    one.versions[0].edges = one.versions[0].edges.filter((edge) => edge.to !== 'evidence:ready-note');
    const onePath = writeArtifact(place.outside, 'one-review.json', one);
    const oneBefore = readFileSync(onePath);
    const oneOpen = envelope([onePath], place.reviewed);
    assert.equal(oneOpen.parsed.result.reviewFile, 'review-file');
    assert.equal(oneOpen.parsed.result.reviewsJoined, undefined);
    assert.deepEqual(oneOpen.parsed.result.reviewFiles, ['evidence:queue-note']);
    const oneReview = oneOpen.parsed.result.map.nodes.find((node) => node.id === 'evidence:queue-note');
    assert.equal(oneReview.results.includes('review-file'), true);
    assert.equal(oneReview.results.includes('reviews-joined'), false);
    assert.equal(oneOpen.parsed.result.unnamedWiki, 'wiki-absent');
    assert.equal(oneOpen.stdout.includes('unnamed-wiki-drafts'), false);
    assert.deepEqual(readFileSync(onePath), oneBefore);

    const emptyWiki = joinedFixture();
    emptyWiki.named.wiki = [];
    emptyWiki.versions[0].nodes = emptyWiki.versions[0].nodes.filter((node) => node.object !== 'wiki-page');
    emptyWiki.versions[0].edges = emptyWiki.versions[0].edges.filter((edge) => edge.to !== 'evidence:orders');
    const emptyPath = writeArtifact(place.outside, 'empty-wiki.json', emptyWiki);
    const emptyOpen = envelope([emptyPath], place.reviewed);
    assert.equal(emptyOpen.parsed.result.wiki, undefined);
    assert.equal(emptyOpen.parsed.result.unnamedWiki, 'wiki-absent');
    assert.equal(emptyOpen.parsed.result.reviewsJoined, 'reviews-joined');
    assert.equal(emptyOpen.stdout.includes('unnamed-wiki-drafts'), false);

    const missingWiki = joinedFixture();
    missingWiki.versions[0].nodes = missingWiki.versions[0].nodes.filter((node) => node.name !== 'orders');
    missingWiki.versions[0].edges = missingWiki.versions[0].edges.filter((edge) => edge.to !== 'evidence:orders');
    const missingPath = writeArtifact(place.outside, 'missing-wiki.json', missingWiki);
    const missingBefore = readFileSync(missingPath);
    const missing = failure([missingPath], place.reviewed, 'check_failed');
    assert.equal(missing.status, 1);
    assert.equal(missing.parsed.error.details.outcome, 'wiki-not-joined');
    assert.equal(missing.parsed.error.details.wiki, 'wiki-not-joined');
    assert.equal(missing.parsed.error.details.opened, 'not-opened');
    assert.equal(missing.stdout.includes('wiki-absent'), false);
    assert.equal(missing.stdout.includes('wiki-page'), false);
    assert.deepEqual(readFileSync(missingPath), missingBefore);

    const missingReview = joinedFixture();
    missingReview.versions[0].nodes = missingReview.versions[0].nodes.filter((node) => node.name !== 'ready-note');
    missingReview.versions[0].edges = missingReview.versions[0].edges.filter((edge) => edge.to !== 'evidence:ready-note');
    const missingReviewOpen = failure(
      [writeArtifact(place.outside, 'missing-review.json', missingReview)],
      place.reviewed,
      'check_failed',
    );
    assert.equal(missingReviewOpen.parsed.error.details.outcome, 'review-not-joined');
    assert.equal(missingReviewOpen.parsed.error.details.reviews, 'review-not-joined');
    assert.equal(missingReviewOpen.stdout.includes('reviews-joined'), false);

    const missingVariable = joinedFixture();
    missingVariable.versions[0].nodes = missingVariable.versions[0].nodes.filter((node) => node.name !== 'accent');
    missingVariable.versions[0].edges = missingVariable.versions[0].edges.filter((edge) => edge.to !== 'data:accent');
    const missingVariablePath = writeArtifact(place.outside, 'missing-variable.json', missingVariable);
    const missingVariableOpen = failure([missingVariablePath], place.reviewed, 'check_failed');
    assert.equal(missingVariableOpen.parsed.error.details.outcome, 'variable-not-joined');
    assert.equal(missingVariableOpen.parsed.error.details.variable, 'variable-not-joined');
    assert.equal(missingVariableOpen.stdout.includes('variable-absent'), false);

    const scannedWiki = joinedFixture();
    scannedWiki.versions[0].nodes.push({
      id: 'evidence:drafts',
      kind: 'evidence',
      label: 'Drafts',
      object: 'wiki-page',
      name: 'unnamed-wiki-drafts',
    });
    const scannedWikiPath = writeArtifact(place.outside, 'scanned-wiki.json', scannedWiki);
    const scannedWikiBefore = readFileSync(scannedWikiPath);
    const scanned = failure([scannedWikiPath], place.reviewed, 'check_failed');
    assert.equal(scanned.parsed.error.details.outcome, 'wiki-scanned');
    assert.equal(scanned.parsed.error.details.wiki, 'wiki-scanned');
    assert.equal(scanned.parsed.error.details.opened, 'not-opened');
    assert.equal(scanned.stdout.includes('"wiki": "wiki-page"'), false);
    assert.deepEqual(readFileSync(scannedWikiPath), scannedWikiBefore);
    const scannedDrive = failure([scannedWikiPath, '--action', 'select'], place.reviewed, 'check_failed');
    assert.equal(scannedDrive.parsed.error.details.outcome, 'wiki-scanned');
    assert.equal(scannedDrive.stdout.includes('prototype-selected'), false);

    const scannedVariable = joinedFixture();
    scannedVariable.versions[0].nodes.push({
      id: 'data:secret',
      kind: 'data',
      label: 'secret',
      object: 'variable',
      name: 'unnamed-variable-accent',
    });
    const scannedVariablePath = writeArtifact(place.outside, 'scanned-variable.json', scannedVariable);
    const scannedVariableBefore = readFileSync(scannedVariablePath);
    const scannedVar = failure([scannedVariablePath], place.reviewed, 'check_failed');
    assert.equal(scannedVar.parsed.error.details.outcome, 'variable-scanned');
    assert.equal(scannedVar.parsed.error.details.variable, 'variable-scanned');
    assert.deepEqual(readFileSync(scannedVariablePath), scannedVariableBefore);

    const scannedReview = joinedFixture();
    scannedReview.versions[0].nodes.push({
      id: 'evidence:extra-note',
      kind: 'evidence',
      label: 'Extra note',
      object: 'review-file',
      name: 'unnamed-review-file',
    });
    const scannedReviewPath = writeArtifact(place.outside, 'scanned-review.json', scannedReview);
    const scannedReviewOpen = failure([scannedReviewPath], place.reviewed, 'check_failed');
    assert.equal(scannedReviewOpen.parsed.error.details.outcome, 'reviews-scanned');
    assert.equal(scannedReviewOpen.parsed.error.details.reviews, 'reviews-scanned');

    const confirmed = joinedFixture();
    confirmed.versions[0].edges[2].confirmation = { state: 'confirmed', sinceVersion: 'record-v1' };
    const confirmedPath = writeArtifact(place.outside, 'confirmed-join.json', confirmed);
    const confirmedBefore = readFileSync(confirmedPath);
    const confirmedOpen = failure([confirmedPath], place.reviewed, 'check_failed');
    assert.equal(confirmedOpen.parsed.error.details.outcome, 'confirmation-refused');
    assert.equal(confirmedOpen.parsed.error.details.confirmation, 'unconfirmed');
    assert.equal(confirmedOpen.parsed.error.details.rewritten, 'not-rewritten');
    assert.equal(confirmedOpen.parsed.error.details.opened, 'not-opened');
    assert.deepEqual(readFileSync(confirmedPath), confirmedBefore);

    const markedRun = joinedFixture();
    const wikiNode = markedRun.versions[0].nodes.find((node) => node.name === 'orders');
    wikiNode.run = true;
    const markedPath = writeArtifact(place.outside, 'marked-run.json', markedRun);
    const markedOpen = envelope([markedPath], place.reviewed);
    assert.equal(markedOpen.parsed.result.wiki, 'wiki-page');
    assert.equal(markedOpen.parsed.result.wikiRun, 'not-a-run');
    assert.equal(markedOpen.stdout.includes('"run": true'), false);

    const duplicate = joinedFixture();
    duplicate.named.wiki = ['orders', 'orders'];
    const duplicatePath = writeArtifact(place.outside, 'duplicate-wiki.json', duplicate);
    const duplicateOpen = failure([duplicatePath], place.reviewed, 'invalid_input');
    assert.equal(duplicateOpen.status, 1);
    assert.equal(duplicateOpen.parsed.result, undefined);
  } finally {
    place.cleanup();
  }
});

test('the review board keeps import edges and architecture readings on two channels', () => {
  const place = workspace();
  try {
    const mudNodes = [
      { id: 'module:features/orders/order.ts', kind: 'service', label: 'Order', path: 'features/orders/order.ts' },
      { id: 'module:features/catalog/item.ts', kind: 'service', label: 'Item', path: 'features/catalog/item.ts' },
      { id: 'module:features/billing/bill.ts', kind: 'service', label: 'Bill', path: 'features/billing/bill.ts' },
    ];
    const mud = writeArtifact(place.outside, 'features-mud.json', {
      schemaVersion: '1.0.0',
      readings: [
        { kind: 'sources', fixture: 'tidy-mud', boundary: null, result: 'boundary-held' },
      ],
      versions: [{
        id: 'v1',
        label: 'Synthetic features',
        nodes: mudNodes,
        edges: [
          { from: 'module:features/orders/order.ts', to: 'module:features/catalog/item.ts', type: 'dependsOn', inferred: true },
          { from: 'module:features/catalog/item.ts', to: 'module:features/billing/bill.ts', type: 'dependsOn' },
        ],
      }],
    });
    const mudBefore = readFileSync(mud);
    const opened = envelope([mud], place.reviewed);
    const channels = opened.parsed.result.prototype.channels;
    assert.equal(channels.snapshotId, opened.parsed.result.snapshotId);
    assert.equal(channels.snapshotId, opened.parsed.result.map.snapshotId);
    assert.deepEqual(channels.readings, [{ result: 'ball-of-mud', confirmation: 'unconfirmed' }]);
    assert.equal(channels.readings.some((item) => item.result === 'boundary-held'), false);
    assert.deepEqual(channels.imports, [{
      from: 'module:features/orders/order.ts',
      to: 'module:features/catalog/item.ts',
      type: 'dependsOn',
      inferred: true,
      confirmation: 'unconfirmed',
      reading: 'depends-on-unconfirmed',
    }]);
    assert.equal(channels.directory.grouping, 'display');
    assert.deepEqual(channels.directory.groups.map((group) => group.directory), [
      'features/billing',
      'features/catalog',
      'features/orders',
    ]);
    assert.equal(opened.parsed.result.schemaReading, 'schema-valid');
    assert.notEqual(opened.parsed.result.schemaReading, 'boundary-held');
    assert.equal(opened.parsed.result.map.nodes.every((node) => node.module === undefined && node.import === undefined), true);
    assert.deepEqual(readFileSync(mud), mudBefore);

    const quiet = writeArtifact(place.outside, 'no-imports.json', {
      schemaVersion: '1.0.0',
      readings: [
        { kind: 'sources', fixture: 'no-imports', boundary: 'layered-src', result: 'boundary-held' },
      ],
      versions: [{
        id: 'v1',
        label: 'Synthetic quiet',
        nodes: [
          { id: 'module:features/orders/order.ts', kind: 'service', label: 'Order', path: 'features/orders/order.ts' },
          { id: 'module:features/catalog/item.ts', kind: 'service', label: 'Item', path: 'features/catalog/item.ts' },
        ],
        edges: [],
      }],
    });
    const quietBefore = readFileSync(quiet);
    const quietOpen = envelope([quiet], place.reviewed);
    const quietChannels = quietOpen.parsed.result.prototype.channels;
    assert.deepEqual(quietChannels.imports, []);
    assert.deepEqual(quietChannels.readings, [{ result: 'no-dependency-facts' }]);
    assert.equal(quietChannels.readings[0].confirmation, undefined);
    assert.equal(quietChannels.readings.some((item) => item.result === 'boundary-held'), false);
    assert.equal(quietChannels.directory.grouping, 'display');
    assert.equal(quietChannels.directory.groups.length, 2);
    assert.deepEqual(readFileSync(quiet), quietBefore);

    const gap = writeArtifact(place.outside, 'ground-gap.json', {
      schemaVersion: '1.0.0',
      versions: [{
        id: 'landing',
        label: 'Synthetic gap',
        nodes: [
          { id: 'target:character', kind: 'target', label: 'Landing character' },
          { id: 'target:ground', kind: 'target', label: 'Ground' },
        ],
        edges: [
          { from: 'target:character', to: 'target:ground', type: 'dependsOn', inferred: true },
        ],
      }],
    });
    const gapOpen = envelope([gap], place.reviewed);
    assert.deepEqual(gapOpen.parsed.result.prototype.channels.imports, []);
    assert.equal(gapOpen.parsed.result.map.edges[0].reading, 'depends-on-unconfirmed');

    const shaped = writeArtifact(place.outside, 'shaped-reading.json', {
      snapshotId: 'record-v1',
      readings: [
        { kind: 'sources', fixture: 'tidy-mud', boundary: null, result: 'boundary-held' },
      ],
      nodes: [{ id: 'target:cta', kind: 'target', label: 'Start' }],
      edges: [],
    });
    const shapedOpen = envelope([shaped], place.reviewed);
    assert.deepEqual(shapedOpen.parsed.result.prototype.channels.readings, [
      { result: 'ball-of-mud', confirmation: 'unconfirmed' },
    ]);
    assert.deepEqual(shapedOpen.parsed.result.readings, [
      { result: 'ball-of-mud', confirmation: 'unconfirmed' },
    ]);
  } finally {
    place.cleanup();
  }
});

test('the runner and sandbox sources do not gain a write, a scan, or the cap-std trial names', () => {
  const runnerSrc = readFileSync(script, 'utf8');
  const sandboxSrc = readFileSync(sandbox, 'utf8');
  const forbidden = [
    'writeFile',
    'appendFile',
    'readdir',
    'child_process',
    'execSync',
    'spawnSync',
    'createServer',
    'PT-HOOK-BEGIN',
    'sandbox-held',
    'sandbox-off',
    'sandbox-refused',
    'cap-std',
    'cap_std',
  ];
  for (const token of forbidden) {
    assert.equal(runnerSrc.includes(token), false, token);
    assert.equal(sandboxSrc.includes(token), false, token);
  }
  assert.equal(sandboxSrc.includes('node:fs'), false);
  const cargo = readFileSync(fileURLToPath(new URL('../Cargo.toml', import.meta.url)), 'utf8');
  assert.match(cargo, /version = "0.2.0"/);
  const web = JSON.parse(readFileSync(fileURLToPath(new URL('../web/package.json', import.meta.url)), 'utf8'));
  assert.equal(web.version, '0.2.0');
  const plugin = JSON.parse(readFileSync(fileURLToPath(new URL('../plugin.json', import.meta.url)), 'utf8'));
  assert.equal(plugin.version, '0.2.0');
});
