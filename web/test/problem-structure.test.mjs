import assert from 'node:assert/strict';
import test from 'node:test';

import { readProblemStructure } from '../src/problem-structure.ts';

// Base64 for the text "module:src/main.tsx". The reader must not decode it.
const hiddenModule = 'bW9kdWxlOnNyYy9tYWluLnRzeA==';

function capture(nodeId = 'target:region-1') {
  return {
    pngBase64: hiddenModule,
    width: 64,
    height: 64,
    hotspots: [{ nodeId, x: 8, y: 8, width: 24, height: 16 }],
  };
}

function plausibleGraph(inferred = true) {
  const edge = { from: 'module:index.html', to: 'module:src/main.tsx', type: 'dependsOn' };
  const calls = { from: 'target:region-1', to: 'module:src/main.tsx', type: 'calls' };
  return {
    nodes: [
      { id: 'module:index.html', label: 'index', kind: 'component' },
      { id: 'module:src/main.tsx', label: 'main', kind: 'service' },
      { id: 'target:region-1', label: 'Entry', kind: 'target' },
    ],
    edges: inferred
      ? [{ ...edge, inferred: true }, { ...calls, inferred: true }]
      : [edge, calls],
  };
}

test('a problem-side capture names no project tree', () => {
  const frame = capture();
  const before = structuredClone(frame);
  const read = readProblemStructure(frame);
  assert.equal(read.result, 'structure-not-restored');
  assert.deepEqual(read.modules, []);
  assert.deepEqual(read.edges, []);
  assert.deepEqual(frame, before);
  assert.equal(JSON.stringify(read).includes('module:src/main.tsx'), false);
});

test('a plausible joined graph is not the tree', () => {
  const frame = capture();
  const graph = plausibleGraph(true);
  const frameBefore = structuredClone(frame);
  const graphBefore = structuredClone(graph);
  const read = readProblemStructure(frame, graph);
  assert.equal(read.result, 'structure-not-restored');
  assert.deepEqual(read.modules, []);
  assert.deepEqual(read.edges, []);
  assert.equal(read.result === 'structure-restored', false);
  assert.equal(read.result === 'structure-partial', false);
  const text = JSON.stringify(read);
  assert.equal(text.includes('module:index.html'), false);
  assert.equal(text.includes('module:src/main.tsx'), false);
  assert.equal(text.includes('index'), false);
  assert.equal(text.includes('main'), false);
  assert.deepEqual(frame, frameBefore);
  assert.deepEqual(graph, graphBefore);
});

test('a declared-looking copy of that graph is still not the tree', () => {
  const read = readProblemStructure(capture(), plausibleGraph(false));
  assert.equal(read.result, 'structure-not-restored');
  assert.deepEqual(read.modules, []);
  assert.deepEqual(read.edges, []);
  assert.equal(JSON.stringify(read).includes('module:src/main.tsx'), false);
});

test('the same capture does not choose between two different graphs', () => {
  const frame = capture();
  const other = {
    nodes: [
      { id: 'module:src/server.ts', label: 'server', kind: 'service' },
      { id: 'module:src/game/loop.ts', label: 'loop', kind: 'service' },
    ],
    edges: [
      { from: 'module:src/server.ts', to: 'module:src/game/loop.ts', type: 'dependsOn', inferred: true },
    ],
  };
  const first = readProblemStructure(frame, plausibleGraph(true));
  const second = readProblemStructure(frame, other);
  assert.deepEqual(first, second);
  assert.equal(first.result, 'structure-not-restored');
  assert.equal(JSON.stringify(second).includes('module:src/server.ts'), false);
  assert.equal(JSON.stringify(second).includes('module:src/game/loop.ts'), false);
});

test('a module-shaped hotspot id stays a locator', () => {
  const read = readProblemStructure(capture('module:src/main.tsx'), plausibleGraph(true));
  assert.equal(read.result, 'structure-not-restored');
  assert.deepEqual(read.modules, []);
  assert.equal(JSON.stringify(read).includes('module:src/main.tsx'), false);
});
