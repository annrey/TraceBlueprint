import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { joinCaptureAndScan, listScanSources, readJoinedDraftLink } from '../src/capture-join.ts';
import { screenshotBundle } from '../src/capture-draft.ts';
import { isUnconfirmedEdge } from '../src/graph.ts';

const source = JSON.parse(readFileSync(new URL('../../examples/captured-orders.bundle.json', import.meta.url)));
const region = { x: 2, y: 3, width: 4, height: 5 };
const digest = 'a'.repeat(64);

function scanBundle(extra = {}) {
  return {
    schemaVersion: '1.0.0',
    versions: [{
      id: 'scan-v1',
      label: 'Scanned draft — all links unconfirmed',
      nodes: [
        {
          id: 'module:src/queue.ts',
          label: 'queue',
          kind: 'service',
          description: 'Scanned module — unconfirmed draft structure.',
          codeLinks: [{ path: 'src/queue.ts', symbol: 'queue', language: 'typescript', revision: 'scan-v1' }],
          pluginData: { 'scan.extractor': 'typescript-parser-v2', 'scan.symbolbasis': 'stem' },
        },
        { id: 'module:src/ready.ts', label: 'ready', kind: 'service' },
      ],
      edges: [
        { from: 'module:src/queue.ts', to: 'module:src/ready.ts', type: 'dependsOn', inferred: true },
      ],
      scanCoverage: {
        revisionBasis: 'callerSuppliedSnapshotId',
        moduleInputsSha256: digest,
        moduleContentSha256: { 'src/queue.ts': digest, 'src/ready.ts': digest },
        discoveredModules: 2,
        scannedModules: 2,
        skippedFiles: [],
        partialParseFiles: [],
      },
      ...extra,
    }],
  };
}

function join(capture, scan = scanBundle(), act = 'leave-unconfirmed', sourceId = 'module:src/queue.ts') {
  const snapshot = capture.versions[0];
  return joinCaptureAndScan(
    capture, snapshot.id, region, { label: 'Status panel' }, scan, 'scan-v1', sourceId, act,
  );
}

test('a selected region and a selected scan become one unconfirmed snapshot', () => {
  const capture = screenshotBundle(source.versions[0].capture.pngBase64);
  const scan = scanBundle();
  const captureBefore = structuredClone(capture);
  const scanBefore = structuredClone(scan);
  const outcome = join(capture, scan);
  assert.equal(outcome.result, 'joined-unconfirmed');
  assert.deepEqual(capture, captureBefore);
  assert.deepEqual(scan, scanBefore);
  const snapshot = outcome.bundle.versions[0];
  assert.equal(outcome.bundle.schemaVersion, '1.0.0');
  assert.deepEqual(snapshot.nodes.map(node => node.id), [
    'target:region-1', 'module:src/queue.ts', 'module:src/ready.ts',
  ]);
  assert.equal(snapshot.capture.hotspots.length, 1);
  assert.equal(snapshot.capture.hotspots[0].nodeId, 'target:region-1');
  assert.equal(snapshot.capture.pngBase64, source.versions[0].capture.pngBase64);
  assert.equal(snapshot.scanCoverage.moduleContentSha256['src/queue.ts'], digest);
  const proposed = snapshot.edges.find(edge => edge.from === 'target:region-1');
  assert.deepEqual(proposed, {
    from: 'target:region-1', to: 'module:src/queue.ts', type: 'calls', inferred: true,
  });
  assert.equal(readJoinedDraftLink(snapshot, 'target:region-1', 'module:src/queue.ts'), 'unconfirmed');
  assert.equal(isUnconfirmedEdge(proposed), true);
  assert.equal(snapshot.edges.some(edge => edge.type === 'dependsOn' && edge.inferred === true), true);
  assert.equal(listScanSources(scan).result, 'listed');
});

test('a joined draft that contains both objects is not a confirmed link', () => {
  const capture = screenshotBundle(source.versions[0].capture.pngBase64);
  const outcome = join(capture);
  assert.equal(outcome.result, 'joined-unconfirmed');
  const snapshot = structuredClone(outcome.bundle.versions[0]);
  const proposed = snapshot.edges.find(edge => edge.from === outcome.targetId);
  delete proposed.inferred;
  assert.equal(readJoinedDraftLink(snapshot, outcome.targetId, outcome.sourceId), 'declared');
  assert.equal(isUnconfirmedEdge(proposed), false);
  assert.equal(proposed.type === 'calls' && !isUnconfirmedEdge(proposed), true);
  proposed.confirmation = { state: 'confirmed' };
  assert.equal(readJoinedDraftLink(snapshot, outcome.targetId, outcome.sourceId), 'confirmed');
  const refused = join(capture, scanBundle(), 'confirm-now');
  assert.equal(refused.result, 'refused-confirmed');
  assert.equal(refused.bundle, undefined);
});

test('declared links from the open capture stay out of the joined snapshot', () => {
  const capture = structuredClone(source);
  capture.versions[0].nodes.push({ id: 'target:status-panel', label: 'Status panel', kind: 'target' });
  const outcome = joinCaptureAndScan(
    capture,
    capture.versions[0].id,
    region,
    { existingId: 'target:status-panel' },
    scanBundle(),
    'scan-v1',
    'module:src/ready.ts',
    'leave-unconfirmed',
  );
  assert.equal(outcome.result, 'joined-unconfirmed');
  const snapshot = outcome.bundle.versions[0];
  assert.deepEqual(snapshot.nodes.map(node => node.id), [
    'target:status-panel', 'module:src/queue.ts', 'module:src/ready.ts',
  ]);
  assert.equal(snapshot.edges.some(edge => edge.from === 'target:review-draft' || edge.to === 'service:review-draft'), false);
  assert.equal(readJoinedDraftLink(snapshot, 'target:status-panel', 'module:src/ready.ts'), 'unconfirmed');
  assert.equal(capture.versions[0].capture.hotspots.length, source.versions[0].capture.hotspots.length);
});

test('an earlier scan confirmation is not retargeted onto the proposed link', () => {
  const scan = scanBundle();
  scan.versions[0].edges[0].confirmation = {
    state: 'confirmed', note: 'import checked', sinceVersion: 'scan-v1',
  };
  const before = structuredClone(scan);
  const outcome = join(screenshotBundle(source.versions[0].capture.pngBase64), scan);
  assert.equal(outcome.result, 'joined-unconfirmed');
  assert.deepEqual(scan, before);
  const snapshot = outcome.bundle.versions[0];
  const imported = snapshot.edges.find(edge => edge.type === 'dependsOn');
  assert.deepEqual(imported.confirmation, { state: 'confirmed', note: 'import checked' });
  assert.equal(imported.confirmation.sinceVersion, undefined);
  const proposed = snapshot.edges.find(edge => edge.type === 'calls');
  assert.equal(proposed.confirmation, undefined);
  assert.equal(proposed.inferred, true);
  assert.equal(readJoinedDraftLink(snapshot, outcome.targetId, outcome.sourceId), 'unconfirmed');
});

test('a relation whose endpoint kinds violate the bundle schema is scan-invalid', () => {
  const capture = screenshotBundle(source.versions[0].capture.pngBase64);
  const invalid = scanBundle();
  invalid.versions[0].edges[0].type = 'performedBy';
  assert.equal(listScanSources(invalid).result, 'scan-invalid');
  assert.equal(join(capture, invalid).result, 'scan-invalid');
});

test('controlled node and edge fields that violate the bundle schema are scan-invalid', () => {
  const cases = [
    ['edge note', scan => { scan.versions[0].edges[0].note = 'bad\nnote'; }],
    ['confirmation note', scan => { scan.versions[0].edges[0].confirmation = { state: 'confirmed', note: 'bad\nnote' }; }],
    ['node description', scan => { scan.versions[0].nodes[0].description = 42; }],
    ['node status', scan => { scan.versions[0].nodes[0].status = 'unknown'; }],
    ['code link symbol', scan => { scan.versions[0].nodes[0].codeLinks[0].symbol = 'bad symbol'; }],
    ['plugin data value', scan => { scan.versions[0].nodes[0].pluginData['scan.extractor'] = 'bad\nvalue'; }],
  ];
  for (const [name, mutate] of cases) {
    const scan = scanBundle();
    mutate(scan);
    assert.equal(listScanSources(scan).result, 'scan-invalid', name);
  }
});

test('a missing source, a colliding id, and a ranked candidate stay distinct', () => {
  const capture = screenshotBundle(source.versions[0].capture.pngBase64);
  assert.equal(join(capture, scanBundle(), 'leave-unconfirmed', 'module:missing.ts').result, 'source-missing');
  const colliding = scanBundle();
  colliding.versions[0].nodes.push({ id: 'target:region-1', label: 'same', kind: 'service' });
  assert.equal(join(capture, colliding).result, 'id-conflict');
  const ranked = scanBundle();
  ranked.versions[0].edges[0].mappingCandidate = { extractor: 'retired' };
  assert.equal(join(capture, ranked).result, 'scan-invalid');
  assert.equal(join(capture, { schemaVersion: '1.0.0', versions: [] }).result, 'scan-invalid');
  const envelope = { schemaVersion: 1, status: 'success', command: 'scan', result: scanBundle() };
  assert.equal(join(capture, envelope).result, 'joined-unconfirmed');
  assert.equal(join(capture, { schemaVersion: 1, status: 'success', command: 'validate', result: scanBundle() }).result, 'scan-invalid');
  assert.equal(join(capture, { schemaVersion: 1, status: 'success', command: 'scan', result: { status: 'created', outputPath: 'out.json' } }).result, 'scan-invalid');
  assert.equal(joinCaptureAndScan(
    capture, 'missing', region, { label: 'Status panel' }, scanBundle(), 'scan-v1', 'module:src/queue.ts', 'leave-unconfirmed',
  ).result, 'capture-invalid');
  assert.equal(join(capture, scanBundle(), 'leave-unconfirmed').result, 'joined-unconfirmed');
  assert.equal(joinCaptureAndScan(
    capture, capture.versions[0].id, { ...region, width: 0 }, { label: 'Status panel' },
    scanBundle(), 'scan-v1', 'module:src/queue.ts', 'leave-unconfirmed',
  ).result, 'region-invalid');
});
