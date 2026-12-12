import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  BUNDLE_RELATIONS,
  readArchitecture,
  relativeValueImports,
  unconfirmedDependency,
} from '../src/architecture-reading.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
const fixtureRoot = join(repoRoot, 'examples/architecture-reading');

function readTree(root) {
  const files = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push({ path: relative(root, full).split('\\').join('/'), text: readFileSync(full, 'utf8') });
    }
  }
  walk(root);
  files.sort((left, right) => left.path.localeCompare(right.path));
  return files;
}

function treeText(root) {
  return readTree(root).map(file => `${file.path}\0${file.text}`).join('\n');
}

const layered = {
  name: 'layered-src',
  layers: [
    { name: 'ui', modules: ['src/ui/screen.ts'] },
    { name: 'application', modules: ['src/application/place.ts'] },
    { name: 'domain', modules: ['src/domain/order.ts'] },
  ],
};

const cycleBoundary = {
  name: 'layered-src',
  layers: [
    { name: 'ui', modules: ['src/ui/screen.ts'] },
    { name: 'application', modules: ['src/application/place.ts', 'src/application/billing.ts'] },
    { name: 'domain', modules: ['src/domain/order.ts'] },
  ],
};

test('a tidy layered tree whose import skips a layer is boundary-missing', () => {
  const root = join(fixtureRoot, 'tidy-skip');
  const before = treeText(root);
  const files = readTree(root);
  const facts = relativeValueImports(files);
  assert.deepEqual(facts, [
    { from: 'src/application/place.ts', to: 'src/domain/order.ts' },
    { from: 'src/ui/screen.ts', to: 'src/domain/order.ts' },
  ]);
  const read = readArchitecture({ kind: 'sources', files, boundary: layered });
  assert.equal(read.result, 'boundary-missing');
  assert.equal(read.confirmation, 'unconfirmed');
  assert.deepEqual(read.imports, [
    { from: 'src/ui/screen.ts', to: 'src/domain/order.ts', skipped: ['application'] },
  ]);
  assert.equal(read.result === 'boundary-held', false);
  assert.equal(JSON.stringify(read).includes('boundary-held'), false);
  assert.equal('score' in read, false);
  assert.equal(treeText(root), before);
  assert.deepEqual(readTree(root), files);
});

test('the same tidy tree is not boundary-held when nobody named a boundary', () => {
  const files = readTree(join(fixtureRoot, 'tidy-skip'));
  const read = readArchitecture({ kind: 'sources', files, boundary: null });
  assert.equal(read.result, 'ball-of-mud');
  assert.equal(read.confirmation, 'unconfirmed');
  assert.equal(read.result === 'boundary-held', false);
  assert.equal(read.result === 'boundary-missing', false);
});

test('a directory listing of that tree is not boundary-held', () => {
  const files = readTree(join(fixtureRoot, 'tidy-skip'));
  const read = readArchitecture({
    kind: 'tidy-directory',
    modules: files.map(file => file.path),
    files,
    boundary: layered,
  });
  assert.equal(read.result, 'tidy-directory');
  assert.equal(read.result === 'boundary-held', false);
  assert.equal(read.result === 'boundary-missing', false);
});

test('a tidy tree whose allowed imports cycle is dependency-cycle', () => {
  const root = join(fixtureRoot, 'tidy-cycle');
  const before = treeText(root);
  const files = readTree(root);
  const read = readArchitecture({ kind: 'sources', files, boundary: cycleBoundary });
  assert.equal(read.result, 'dependency-cycle');
  assert.equal(read.confirmation, 'unconfirmed');
  assert.deepEqual(read.cycle, [
    'src/application/billing.ts',
    'src/application/place.ts',
    'src/application/billing.ts',
  ]);
  assert.equal(read.result === 'boundary-held', false);
  assert.equal(read.result === 'ball-of-mud', false);
  assert.equal(treeText(root), before);
});

test('a tidy features tree with no held boundary is ball-of-mud', () => {
  const root = join(fixtureRoot, 'tidy-mud');
  const before = treeText(root);
  const files = readTree(root);
  assert.equal(files.every(file => file.path.startsWith('src/features/')), true);
  const read = readArchitecture({ kind: 'sources', files, boundary: null });
  assert.equal(read.result, 'ball-of-mud');
  assert.equal(read.confirmation, 'unconfirmed');
  assert.equal(read.result === 'boundary-held', false);
  assert.equal(read.result === 'dependency-cycle', false);
  const oneBucket = readArchitecture({
    kind: 'sources',
    files,
    boundary: {
      name: 'features',
      layers: [{ name: 'features', modules: files.map(file => file.path) }],
    },
  });
  assert.equal(oneBucket.result, 'ball-of-mud');
  assert.equal(treeText(root), before);
});

test('a named direction that holds is boundary-held and stays unconfirmed', () => {
  const root = join(fixtureRoot, 'tidy-held');
  const before = treeText(root);
  const files = readTree(root);
  const read = readArchitecture({ kind: 'sources', files, boundary: layered });
  assert.equal(read.result, 'boundary-held');
  assert.equal(read.boundary, 'layered-src');
  assert.equal(read.confirmation, 'unconfirmed');
  assert.equal('confirmation' in read && read.confirmation === 'confirmed', false);
  assert.equal('score' in read, false);
  assert.equal(treeText(root), before);
});

test('one module carrying two separated responsibilities is god-object', () => {
  const files = readTree(join(fixtureRoot, 'tidy-held'));
  const longSingle = readArchitecture({
    kind: 'sources',
    files,
    boundary: layered,
    responsibilities: [{ module: 'src/domain/order.ts', names: ['domain'], lines: 5000 }],
  });
  assert.equal(longSingle.result, 'boundary-held');
  const unrelated = readArchitecture({
    kind: 'sources',
    files,
    boundary: layered,
    responsibilities: [{ module: 'src/application/place.ts', names: ['parsing', 'formatting'], lines: 5000 }],
  });
  assert.equal(unrelated.result, 'boundary-held');
  const read = readArchitecture({
    kind: 'sources',
    files,
    boundary: layered,
    responsibilities: [
      { module: 'src/domain/order.ts', names: ['domain', 'domain'], lines: 5000 },
      { module: 'src/application/place.ts', names: ['application', 'domain'] },
    ],
  });
  assert.equal(read.result, 'god-object');
  assert.equal(read.confirmation, 'unconfirmed');
  assert.equal(read.module, 'src/application/place.ts');
  assert.deepEqual(read.responsibilities, ['application', 'domain']);
  assert.equal(read.result === 'boundary-held', false);
});

test('a cycle on a held direction stays dependency-cycle when a module also carries two responsibilities', () => {
  const files = readTree(join(fixtureRoot, 'tidy-cycle'));
  const read = readArchitecture({
    kind: 'sources',
    files,
    boundary: cycleBoundary,
    responsibilities: [{ module: 'src/application/place.ts', names: ['application', 'domain'] }],
  });
  assert.equal(read.result, 'dependency-cycle');
  assert.equal(read.result === 'god-object', false);
  assert.equal(read.result === 'ball-of-mud', false);
});

test('an outward import is boundary-missing and is not boundary-held', () => {
  const files = [
    { path: 'src/domain/order.ts', text: "import { show } from '../ui/screen';\nexport function placeOrder(): string { return show(); }\n" },
    { path: 'src/ui/screen.ts', text: 'export function show(): string { return "screen"; }\n' },
    { path: 'src/application/place.ts', text: "import { placeOrder } from '../domain/order';\nexport function submit(): string { return placeOrder(); }\n" },
  ];
  const read = readArchitecture({ kind: 'sources', files, boundary: layered });
  assert.equal(read.result, 'boundary-missing');
  assert.deepEqual(read.imports, [
    { from: 'src/domain/order.ts', to: 'src/ui/screen.ts', skipped: [] },
  ]);
});

test('type-only, package, comment, string, and loader imports are not dependency facts', () => {
  const files = [
    {
      path: 'src/ui/screen.ts',
      text: [
        "import type { OrderId } from '../domain/order';",
        "import { type OrderId as Id } from '../domain/order';",
        "export type { OrderId } from '../domain/order';",
        "const sample = \"import { placeOrder } from '../domain/order';\";",
        "import { placeOrder } from '../domain/order.js?raw';",
        '// import { placeOrder } from "../domain/order";',
        'export function show(id: OrderId): OrderId { return sample as Id; }',
      ].join('\n'),
    },
    { path: 'src/domain/order.ts', text: 'export type OrderId = string;\nexport function placeOrder(id: OrderId): string { return id; }\n' },
  ];
  assert.deepEqual(relativeValueImports(files), []);
  const read = readArchitecture({ kind: 'sources', files, boundary: layered });
  assert.equal(read.result, 'no-dependency-facts');
  assert.equal(read.result === 'boundary-missing', false);
  assert.equal(read.result === 'boundary-held', false);
});

test('escaped or substituted module specifiers stay non-static like scan', () => {
  const files = [
    { path: 'src/x.ts', text: "import { b } from './a\\/b';\nexport const x = b;\n" },
    { path: 'src/y.ts', text: "const lazy = import(`./a/${name}`);\n" },
    { path: 'src/a/b.ts', text: 'export const b = 1;\n' },
  ];
  assert.deepEqual(relativeValueImports(files), []);
});

test('a value import, a mixed type import, a re-export, require, and a .js twin are facts', () => {
  const files = [
    { path: 'src/ui/screen.ts', text: "import { type OrderId, placeOrder } from '../domain/order.js';\nconst extra = require('../application/place');\nexport { placeOrder } from '../domain/order.js';\nvoid extra;\n" },
    { path: 'src/application/place.ts', text: 'export function submit(): string { return "ok"; }\n' },
    { path: 'src/domain/order.ts', text: 'export function placeOrder(): string { return "order"; }\nexport type OrderId = string;\n' },
  ];
  assert.deepEqual(relativeValueImports(files), [
    { from: 'src/ui/screen.ts', to: 'src/application/place.ts' },
    { from: 'src/ui/screen.ts', to: 'src/domain/order.ts' },
  ]);
  const nested = [
    {
      path: 'src/ui/screen.ts',
      text: "export function show(): Promise<string> {\n  return import('../domain/order.js').then(() => 'shown');\n}\nexport const loaded = require('../application/place');\n",
    },
    { path: 'src/application/place.ts', text: 'export function submit(): string { return "ok"; }\n' },
    { path: 'src/domain/order.ts', text: 'export function placeOrder(): string { return "order"; }\n' },
  ];
  assert.deepEqual(relativeValueImports(nested), [
    { from: 'src/ui/screen.ts', to: 'src/application/place.ts' },
    { from: 'src/ui/screen.ts', to: 'src/domain/order.ts' },
  ]);
});

test('a Rust mod cycle is not labeled dependency-cycle', () => {
  const files = [
    { path: 'src/scan.rs', text: 'use crate::assets::serve;\n' },
    { path: 'src/assets.rs', text: 'use crate::scan::draft;\n' },
  ];
  const read = readArchitecture({
    kind: 'sources',
    files,
    boundary: {
      name: 'rust-mods',
      layers: [
        { name: 'scan', modules: ['src/scan.rs'] },
        { name: 'assets', modules: ['src/assets.rs'] },
      ],
    },
  });
  assert.equal(read.result, 'no-dependency-facts');
  assert.equal(read.result === 'dependency-cycle', false);
});

test('a schema-valid bundle, joined-unconfirmed, a found path, and visual-locator are not boundary-held', () => {
  const files = readTree(join(fixtureRoot, 'tidy-held'));
  const bundle = readArchitecture({ kind: 'schema-valid-bundle', schemaVersion: '1.0.0', files, boundary: layered });
  assert.equal(bundle.result, 'schema-valid');
  assert.equal(bundle.schemaVersion, '1.0.0');
  assert.equal(bundle.result === 'boundary-held', false);
  const legacy = readArchitecture({ kind: 'schema-valid-bundle', schemaVersion: 1, files, boundary: layered });
  assert.equal(legacy.result, 'schema-valid');
  assert.equal(legacy.result === 'boundary-held', false);
  const rejected = readArchitecture({ kind: 'schema-valid-bundle', schemaVersion: '2.0.0' });
  assert.equal(rejected.result, 'schema-rejected');
  assert.equal(rejected.result === 'boundary-held', false);
  const joined = readArchitecture({ kind: 'joined-unconfirmed', files, boundary: layered });
  assert.equal(joined.result, 'joined-unconfirmed');
  const path = readArchitecture({ kind: 'path-found', files, boundary: layered });
  assert.equal(path.result, 'found');
  const visual = readArchitecture({ kind: 'visual-locator', files, boundary: layered });
  assert.equal(visual.result, 'visual-locator');
  for (const read of [bundle, legacy, rejected, joined, path, visual]) {
    assert.equal(read.result === 'boundary-held', false);
  }
});

test('a capture with no dependency facts stays structure-not-restored', () => {
  const capture = {
    pngBase64: 'bW9kdWxlOnNyYy9tYWluLnRzeA==',
    width: 64,
    height: 64,
    hotspots: [{ nodeId: 'target:region-1', x: 8, y: 8, width: 24, height: 16 }],
  };
  const graph = {
    nodes: [
      { id: 'module:index.html', label: 'index', kind: 'component' },
      { id: 'module:src/main.tsx', label: 'main', kind: 'service' },
    ],
    edges: [{ from: 'module:index.html', to: 'module:src/main.tsx', type: 'dependsOn', inferred: true }],
  };
  const before = structuredClone(capture);
  const graphBefore = structuredClone(graph);
  const read = readArchitecture({ kind: 'capture', capture, graph });
  assert.equal(read.result, 'structure-not-restored');
  assert.deepEqual(read.modules, []);
  assert.deepEqual(read.edges, []);
  assert.equal(read.result === 'boundary-held', false);
  assert.equal(JSON.stringify(read).includes('module:src/main.tsx'), false);
  assert.deepEqual(capture, before);
  assert.deepEqual(graph, graphBefore);
});

test('a reading placed on a later snapshot stays an unconfirmed dependsOn', () => {
  const edge = unconfirmedDependency('src/ui/screen.ts', 'src/domain/order.ts');
  assert.deepEqual(edge, {
    from: 'module:src/ui/screen.ts',
    to: 'module:src/domain/order.ts',
    type: 'dependsOn',
    inferred: true,
  });
  assert.equal('confirmation' in edge, false);
  assert.equal(BUNDLE_RELATIONS.includes(edge.type), true);
  assert.equal(BUNDLE_RELATIONS.length, 9);
  for (const name of ['boundary-held', 'boundary-missing', 'dependency-cycle', 'god-object', 'ball-of-mud']) {
    assert.equal(BUNDLE_RELATIONS.includes(name), false);
  }
});

test('a module listed in two layers is not boundary-held', () => {
  const files = readTree(join(fixtureRoot, 'tidy-held'));
  const read = readArchitecture({
    kind: 'sources',
    files,
    boundary: {
      name: 'layered-src',
      layers: [
        { name: 'ui', modules: ['src/ui/screen.ts', 'src/application/place.ts'] },
        { name: 'application', modules: ['src/application/place.ts'] },
        { name: 'domain', modules: ['src/domain/order.ts'] },
      ],
    },
  });
  assert.equal(read.result, 'ball-of-mud');
  assert.equal(read.result === 'boundary-held', false);
});
