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
    type: 'calls',
    inferred: true,
  };
  if (confirmed) edge.confirmation = { state: 'confirmed', sinceVersion: 'v1' };
  return {
    schemaVersion: '1.0.0',
    versions: [{
      id: 'v1',
      label: 'Synthetic',
      nodes: [
        { id: 'target:review-draft', kind: 'target', label: 'Review', contextLabel: 'Queue draft' },
        { id: 'target:review-ready', kind: 'target', label: 'Review', contextLabel: 'Open ready order' },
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
      edges: [edge],
      capture: { pngBase64: 'SENTINEL_PNG_BYTES', hotspots: [] },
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
    assert.equal(result.reviewPair, 'two-objects');
    assert.equal(result.unconfirmedEdges, 'kept');
    assert.equal(result.architectureReading, 'not-read');
    assert.equal(result.hostPermission, 'not-requested');
    assert.equal(result.reviewedProjectRun, 'not-a-run');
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
    assert.equal(result.prototype.reviewedProjectRun, 'not-a-run');
    assert.equal(result.visualEvidence.result, 'no-visual-locator');
    assert.equal(reading(result, 'evidence:no-check'), 'No check recorded');
    assert.equal(reading(result, 'evidence:not-run'), 'Not run');
    assert.equal(reading(result, 'evidence:blank'), 'Not run');
    assert.equal(reading(result, 'evidence:seen'), 'check-recorded');
    assert.notEqual(reading(result, 'evidence:no-check'), 'Not run');
    assert.notEqual(reading(result, 'evidence:not-run'), 'No check recorded');
    const edge = result.map.edges[0];
    assert.equal(edge.reading, 'unconfirmed');
    assert.equal(edge.line, 'dashed');
    assert.notEqual(edge.reading, 'confirmed-recorded');
    const draft = result.map.nodes.find((node) => node.id === 'target:review-draft');
    const ready = result.map.nodes.find((node) => node.id === 'target:review-ready');
    const note = result.map.nodes.find((node) => node.id === 'evidence:no-check');
    assert.equal(draft.plane, 'surface');
    assert.equal(draft.z, 4.4);
    assert.equal(draft.selected, true);
    assert.equal(ready.plane, 'surface');
    assert.equal(ready.x, 2.58);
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
    assert.equal(parsed.error.details.outcome, 'review-pair-collapsed');
    assert.equal(parsed.error.details.opened, 'not-opened');
    assert.equal(parsed.error.details.rewritten, 'not-rewritten');
    assert.equal(parsed.error.details.reviewPair, 'collapsed');
    assert.equal(parsed.error.details.architectureReading, 'not-read');
    assert.deepEqual(readFileSync(artifact), before);
    const driven = failure([artifact, '--action', 'select'], place.reviewed, 'check_failed');
    assert.equal(driven.parsed.error.details.outcome, 'review-pair-collapsed');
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
    assert.equal(parsed.error.details.outcome, 'review-pair-collapsed');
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
    assert.equal(selection.reviewedProjectRun, 'not-a-run');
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
    assert.equal(again.parsed.result.map.edges[0].reading, 'unconfirmed');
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
    const missing = join(place.outside, 'does-not-exist.json');

    const cases = [
      ['write-reviewed-tree', 'reviewed-tree-write-refused'],
      ['run-reviewed-tree', 'reviewed-tree-run-refused'],
      ['inject', 'injection-refused'],
      ['scan-sessions', 'unnamed-session-scan-refused'],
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
      assert.equal(parsed.result.reviewedProjectRun, 'not-a-run');
      assert.equal(parsed.result.ptHookInsertion, 'not-implemented');
      assert.notEqual(parsed.result.outcome, 'opened');
      assert.equal(stdout.includes('SECRET_SESSION_TOKEN'), false);
      assert.equal(stdout.includes('secret-session-name'), false);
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
    assert.equal(confirmed.parsed.result.confirmation, 'not-confirmed');
    assert.equal(confirmed.parsed.result.rewritten, 'not-rewritten');
    assert.deepEqual(readFileSync(artifact), artifactBefore);
    const opened = envelope([artifact], place.reviewed);
    assert.equal(opened.parsed.result.map.edges[0].reading, 'unconfirmed');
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
    assert.equal(opened.parsed.result.reviewPair, 'not-in-artifact');
    assert.equal(opened.parsed.result.architectureReading, 'not-read');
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
