// Outcome: one reading of source texts the caller selected, against a
// boundary the caller named. Allowed side effect: none. The report is
// returned to the caller. It is not written into the selected tree, it
// stays unconfirmed, and it is not a Relation.
//
// boundary-held, boundary-missing, dependency-cycle, god-object, and
// ball-of-mud are different results. A tidy directory, a schema-valid
// bundle, joined-unconfirmed, a found path, and visual-locator are not
// boundary-held. A capture with no dependency facts stays
// structure-not-restored.

import { compatibleBundleSchemaVersion } from './bundle-schema.ts';
import {
  readProblemStructure,
  type ProblemGraph,
  type StructureRead,
} from './problem-structure.ts';

// `.ts` suffixes: `node --experimental-strip-types` loads this module from
// web/test and does not resolve extensionless TypeScript imports.

export const BUNDLE_RELATIONS = [
  'supportedBy',
  'derivedFrom',
  'affects',
  'dependsOn',
  'readsFrom',
  'calls',
  'documentedBy',
  'recordedIn',
  'performedBy',
] as const;

export type BundleRelation = (typeof BUNDLE_RELATIONS)[number];

export type SourceFile = { path: string; text: string };

export type ImportFact = { from: string; to: string };

export type NamedBoundary = {
  name: string;
  // Outer layer first, inner layer last. A module may import its own
  // layer or the next inner layer. A directory name is not this list.
  layers: readonly { name: string; modules: readonly string[] }[];
};

export type ModuleResponsibility = {
  module: string;
  names: readonly string[];
  // A caller may pass a length. The reading does not use it.
  lines?: number;
};

export type ArchitectureInput =
  | {
      kind: 'sources';
      files: readonly SourceFile[];
      boundary: NamedBoundary | null;
      responsibilities?: readonly ModuleResponsibility[];
    }
  | { kind: 'tidy-directory'; modules: readonly string[] }
  | { kind: 'schema-valid-bundle'; schemaVersion: unknown }
  | { kind: 'joined-unconfirmed' }
  | { kind: 'path-found' }
  | { kind: 'visual-locator' }
  | { kind: 'capture'; capture: unknown; graph?: ProblemGraph };

export type ArchitectureRead =
  | { result: 'boundary-held'; boundary: string; confirmation: 'unconfirmed' }
  | {
      result: 'boundary-missing';
      boundary: string;
      imports: readonly { from: string; to: string; skipped: readonly string[] }[];
      confirmation: 'unconfirmed';
    }
  | { result: 'dependency-cycle'; boundary: string; cycle: readonly string[]; confirmation: 'unconfirmed' }
  | {
      result: 'god-object';
      boundary: string;
      module: string;
      responsibilities: readonly string[];
      confirmation: 'unconfirmed';
    }
  | { result: 'ball-of-mud'; confirmation: 'unconfirmed' }
  | { result: 'no-dependency-facts' }
  | { result: 'tidy-directory' }
  | { result: 'schema-valid'; schemaVersion: string | 1 }
  | { result: 'schema-rejected' }
  | { result: 'joined-unconfirmed' }
  | { result: 'found' }
  | { result: 'visual-locator' }
  | StructureRead;

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts'];

type Health =
  | { tag: 'no-dependency-facts' }
  | { tag: 'ball-of-mud' }
  | {
      tag: 'boundary-missing';
      boundary: string;
      imports: { from: string; to: string; skipped: string[] }[];
    }
  | { tag: 'dependency-cycle'; boundary: string; cycle: string[] }
  | { tag: 'god-object'; boundary: string; module: string; responsibilities: string[] }
  | { tag: 'boundary-held'; boundary: string };

function portable(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '');
}

function isSourcePath(path: string): boolean {
  return SOURCE_EXTENSIONS.some(extension => path.endsWith(extension));
}

function stripComments(text: string): string {
  let out = '';
  let quote: "'" | '"' | '`' | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? '';
    const next = text[index + 1] ?? '';
    if (quote) {
      out += char;
      if (char === '\\') {
        out += next;
        index += 1;
        continue;
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === '/' && next === '/') {
      out += ' ';
      while (index + 1 < text.length && text[index + 1] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      out += ' ';
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index += 1;
      index += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') quote = char;
    out += char;
  }
  return out;
}

function keywordAt(source: string, index: number, word: string): boolean {
  if (!source.startsWith(word, index)) return false;
  const before = source[index - 1];
  if (before && /[A-Za-z0-9_$]/.test(before)) return false;
  const after = source[index + word.length];
  if (after && /[A-Za-z0-9_$]/.test(after)) return false;
  return true;
}

function clauseIsTypeOnly(clause: string): boolean {
  const body = clause.trim();
  if (/^(type|typeof)\b/.test(body)) return true;
  const brace = body.indexOf('{');
  const before = (brace === -1 ? body : body.slice(0, brace)).trim().replace(/,\s*$/, '');
  if (before !== '') return false;
  if (brace === -1) return false;
  const end = body.indexOf('}', brace);
  if (end === -1) return false;
  const parts = body.slice(brace + 1, end).split(',').map(part => part.trim()).filter(Boolean);
  return parts.length > 0 && parts.every(part => /^(type|typeof)\s+\S/.test(part));
}

function collectSpecs(text: string): { spec: string; typeOnly: boolean }[] {
  const source = stripComments(text);
  const specs: { spec: string; typeOnly: boolean }[] = [];
  const length = source.length;

  function skipSpace(at: number): number {
    let cursor = at;
    while (cursor < length && /\s/.test(source[cursor] ?? '')) cursor += 1;
    return cursor;
  }

  function readString(at: number): { end: number; value: string } | null {
    const quote = source[at];
    if (quote !== "'" && quote !== '"' && quote !== '`') return null;
    let value = '';
    let nonStatic = false;
    let cursor = at + 1;
    while (cursor < length) {
      const char = source[cursor] ?? '';
      if (char === '\\') {
        // Match scan's conservative static-string rule: escaped module
        // specifiers are easy to misread, so they are not dependency facts.
        nonStatic = true;
        value += source[cursor + 1] ?? '';
        cursor += 2;
        continue;
      }
      if (quote === '`' && char === '$' && source[cursor + 1] === '{') nonStatic = true;
      if (char === quote) return nonStatic ? null : { end: cursor + 1, value };
      value += char;
      cursor += 1;
    }
    return null;
  }

  function readCallSpec(parenAt: number): { end: number; spec: string | null } {
    let cursor = skipSpace(parenAt);
    if (source[cursor] !== '(') return { end: cursor, spec: null };
    cursor = skipSpace(cursor + 1);
    const parsed = readString(cursor);
    if (!parsed) return { end: cursor, spec: null };
    return { end: parsed.end, spec: parsed.value };
  }

  // A function or class body starts at `{` after `()`. Stop before that
  // brace so `import()` and `require()` inside the body stay visible.
  // A named clause `{ ... } from` has no parenthesis before the brace.
  function readFromClause(kind: 'import' | 'export', start: number): { end: number; spec: { spec: string; typeOnly: boolean } | null } {
    let cursor = skipSpace(start);
    if (source[cursor] === '(' && kind === 'import') {
      const call = readCallSpec(cursor);
      return { end: call.end, spec: call.spec ? { spec: call.spec, typeOnly: false } : null };
    }
    const direct = readString(cursor);
    if (direct && kind === 'import') {
      return { end: direct.end, spec: { spec: direct.value, typeOnly: false } };
    }
    let depth = 0;
    let paren = 0;
    let sawParen = false;
    let fromAt = -1;
    let clause = '';
    let index = cursor;
    while (index < length) {
      const char = source[index] ?? '';
      if (char === "'" || char === '"' || char === '`') {
        const parsed = readString(index);
        if (!parsed) break;
        index = parsed.end;
        continue;
      }
      if (keywordAt(source, index, 'require') || (kind === 'export' && keywordAt(source, index, 'import'))) {
        return { end: index, spec: null };
      }
      if (char === '(') {
        paren += 1;
        sawParen = true;
      } else if (char === ')') {
        paren = Math.max(0, paren - 1);
      } else if (char === '{') {
        if (sawParen && paren === 0) return { end: index, spec: null };
        depth += 1;
      } else if (char === '}') {
        depth = Math.max(0, depth - 1);
      } else if (depth === 0 && paren === 0 && keywordAt(source, index, 'from')) {
        fromAt = index;
        clause = source.slice(cursor, index);
        index += 4;
        break;
      } else if (depth === 0 && paren === 0 && char === ';') {
        return { end: index + 1, spec: null };
      }
      index += 1;
    }
    if (fromAt < 0) return { end: index, spec: null };
    index = skipSpace(index);
    const specString = readString(index);
    if (!specString) return { end: index, spec: null };
    return {
      end: specString.end,
      spec: { spec: specString.value, typeOnly: clauseIsTypeOnly(clause) },
    };
  }

  let index = 0;
  while (index < length) {
    index = skipSpace(index);
    if (index >= length) break;
    const char = source[index];
    if (char === "'" || char === '"' || char === '`') {
      const parsed = readString(index);
      index = parsed ? parsed.end : index + 1;
      continue;
    }
    if (keywordAt(source, index, 'import')) {
      const parsed = readFromClause('import', index + 'import'.length);
      index = Math.max(parsed.end, index + 'import'.length);
      if (parsed.spec) specs.push(parsed.spec);
      continue;
    }
    if (keywordAt(source, index, 'export')) {
      const parsed = readFromClause('export', index + 'export'.length);
      index = Math.max(parsed.end, index + 'export'.length);
      if (parsed.spec) specs.push(parsed.spec);
      continue;
    }
    if (keywordAt(source, index, 'require')) {
      const parsed = readCallSpec(index + 'require'.length);
      index = Math.max(parsed.end, index + 'require'.length);
      if (parsed.spec) specs.push({ spec: parsed.spec, typeOnly: false });
      continue;
    }
    index += 1;
  }
  return specs;
}

function resolveRelative(from: string, spec: string, paths: ReadonlySet<string>): string | null {
  if (!(spec.startsWith('./') || spec.startsWith('../'))) return null;
  if (spec.includes('?') || spec.includes('#') || spec.includes('\\')) return null;
  const parts = from.split('/').slice(0, -1);
  for (const part of spec.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  const candidate = parts.join('/');
  if (paths.has(candidate)) return candidate;
  const twins: readonly (readonly [string, readonly string[]])[] = [
    ['.jsx', ['.tsx']],
    ['.mjs', ['.mts']],
    ['.cjs', ['.cts']],
    ['.js', ['.ts', '.tsx']],
  ];
  for (const [compiled, sources] of twins) {
    if (!candidate.endsWith(compiled)) continue;
    const stem = candidate.slice(0, -compiled.length);
    for (const extension of sources) {
      if (paths.has(stem + extension)) return stem + extension;
    }
  }
  for (const extension of SOURCE_EXTENSIONS) {
    if (paths.has(candidate + extension)) return candidate + extension;
  }
  for (const extension of SOURCE_EXTENSIONS) {
    const index = `${candidate}/index${extension}`;
    if (paths.has(index)) return index;
  }
  return null;
}

// Relative value imports only. Type-only imports, package names, comments,
// and loader suffixes are not dependency facts. This is the same draft
// `scan` records as inferred dependsOn, not a second installer.
export function relativeValueImports(files: readonly SourceFile[]): ImportFact[] {
  const paths = new Set(files.map(file => portable(file.path)).filter(isSourcePath));
  const seen = new Set<string>();
  const facts: ImportFact[] = [];
  for (const file of files) {
    const from = portable(file.path);
    if (!isSourcePath(from)) continue;
    for (const item of collectSpecs(file.text)) {
      if (item.typeOnly) continue;
      const to = resolveRelative(from, item.spec, paths);
      if (!to) continue;
      const key = `${from}\0${to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      facts.push({ from, to });
    }
  }
  facts.sort((left, right) => left.from.localeCompare(right.from) || left.to.localeCompare(right.to));
  return facts;
}

function indexLayers(boundary: NamedBoundary): Map<string, number> | null {
  const layers = new Map<string, number>();
  for (let index = 0; index < boundary.layers.length; index += 1) {
    for (const modulePath of boundary.layers[index]?.modules ?? []) {
      const path = portable(modulePath);
      const existing = layers.get(path);
      if (existing !== undefined && existing !== index) return null;
      layers.set(path, index);
    }
  }
  return layers;
}

function findCycle(imports: readonly ImportFact[]): string[] | null {
  const nodes = [...new Set(imports.flatMap(edge => [edge.from, edge.to]))].sort();
  const next = new Map<string, string[]>();
  for (const node of nodes) next.set(node, []);
  for (const edge of imports) next.get(edge.from)?.push(edge.to);
  for (const list of next.values()) list.sort();

  const cycles: string[][] = [];
  const state = new Map<string, 'in' | 'out'>();
  const stack: string[] = [];

  function visit(node: string): void {
    state.set(node, 'in');
    stack.push(node);
    for (const to of next.get(node) ?? []) {
      const mark = state.get(to);
      if (mark === 'in') {
        const start = stack.indexOf(to);
        if (start >= 0) cycles.push([...stack.slice(start), to]);
      } else if (mark !== 'out') {
        visit(to);
      }
    }
    stack.pop();
    state.set(node, 'out');
  }

  for (const node of nodes) {
    if (!state.has(node)) visit(node);
  }
  if (cycles.length === 0) return null;

  const normalized = cycles.map(cycle => {
    const body = cycle.slice(0, -1);
    let best = body;
    for (let index = 1; index < body.length; index += 1) {
      const rotation = [...body.slice(index), ...body.slice(0, index)];
      if (rotation.join('\0') < best.join('\0')) best = rotation;
    }
    return [...best, best[0] ?? ''];
  });
  normalized.sort((left, right) => left.join('\0').localeCompare(right.join('\0')));
  return normalized[0] ?? null;
}

function findGodObject(
  boundary: NamedBoundary,
  responsibilities: readonly ModuleResponsibility[],
): { module: string; responsibilities: string[] } | null {
  const layerNames = new Set(boundary.layers.map(layer => layer.name));
  const hits: { module: string; responsibilities: string[] }[] = [];
  for (const record of responsibilities) {
    const names = [...new Set(record.names.filter(name => layerNames.has(name)))].sort();
    if (names.length >= 2) hits.push({ module: portable(record.module), responsibilities: names });
  }
  hits.sort((left, right) => left.module.localeCompare(right.module));
  return hits[0] ?? null;
}

function classifySources(
  files: readonly SourceFile[],
  boundary: NamedBoundary | null,
  responsibilities: readonly ModuleResponsibility[] | undefined,
): Health {
  const imports = relativeValueImports(files);
  if (imports.length === 0) return { tag: 'no-dependency-facts' };
  // No named partition, or a single bucket, is one graph. Folder names
  // do not count as a boundary that held.
  if (!boundary || boundary.layers.length < 2) return { tag: 'ball-of-mud' };
  const layers = indexLayers(boundary);
  if (!layers) return { tag: 'ball-of-mud' };
  const covered = imports.filter(edge => layers.has(edge.from) && layers.has(edge.to));
  if (covered.length === 0) return { tag: 'ball-of-mud' };

  const missing: { from: string; to: string; skipped: string[] }[] = [];
  for (const edge of imports) {
    const fromIndex = layers.get(edge.from);
    const toIndex = layers.get(edge.to);
    if (fromIndex === undefined || toIndex === undefined) {
      missing.push({ from: edge.from, to: edge.to, skipped: [] });
      continue;
    }
    const delta = toIndex - fromIndex;
    if (delta === 0 || delta === 1) continue;
    const skipped = delta > 1
      ? boundary.layers.slice(fromIndex + 1, toIndex).map(layer => layer.name)
      : [];
    missing.push({ from: edge.from, to: edge.to, skipped });
  }
  if (missing.length > 0) {
    missing.sort((left, right) => left.from.localeCompare(right.from) || left.to.localeCompare(right.to));
    return { tag: 'boundary-missing', boundary: boundary.name, imports: missing };
  }

  // The allowed direction holds. A ring in that direction is a cycle,
  // including when the folders are tidy. It is not ball-of-mud.
  const cycle = findCycle(imports);
  if (cycle) return { tag: 'dependency-cycle', boundary: boundary.name, cycle };

  const god = findGodObject(boundary, responsibilities ?? []);
  if (god) return { tag: 'god-object', boundary: boundary.name, module: god.module, responsibilities: god.responsibilities };
  return { tag: 'boundary-held', boundary: boundary.name };
}

function reportHealth(health: Health): ArchitectureRead {
  switch (health.tag) {
    case 'no-dependency-facts':
      return { result: 'no-dependency-facts' };
    case 'ball-of-mud':
      return { result: 'ball-of-mud', confirmation: 'unconfirmed' };
    case 'boundary-missing':
      return {
        result: 'boundary-missing',
        boundary: health.boundary,
        imports: health.imports,
        confirmation: 'unconfirmed',
      };
    case 'dependency-cycle':
      return {
        result: 'dependency-cycle',
        boundary: health.boundary,
        cycle: health.cycle,
        confirmation: 'unconfirmed',
      };
    case 'god-object':
      return {
        result: 'god-object',
        boundary: health.boundary,
        module: health.module,
        responsibilities: health.responsibilities,
        confirmation: 'unconfirmed',
      };
    case 'boundary-held':
      return { result: 'boundary-held', boundary: health.boundary, confirmation: 'unconfirmed' };
    default: {
      const unexpected: never = health;
      return unexpected;
    }
  }
}

function schemaResult(schemaVersion: unknown): { result: 'schema-valid'; schemaVersion: string | 1 } | { result: 'schema-rejected' } {
  if (schemaVersion === '1.0.0') return { result: 'schema-valid', schemaVersion: '1.0.0' };
  if (schemaVersion === 1) return { result: 'schema-valid', schemaVersion: 1 };
  if (typeof schemaVersion === 'string' && compatibleBundleSchemaVersion(schemaVersion)) {
    return { result: 'schema-valid', schemaVersion };
  }
  return { result: 'schema-rejected' };
}

export function readArchitecture(input: ArchitectureInput): ArchitectureRead {
  switch (input.kind) {
    case 'sources':
      return reportHealth(classifySources(input.files, input.boundary, input.responsibilities));
    case 'tidy-directory':
      return { result: 'tidy-directory' };
    case 'schema-valid-bundle':
      return schemaResult(input.schemaVersion);
    case 'joined-unconfirmed':
      return { result: 'joined-unconfirmed' };
    case 'path-found':
      return { result: 'found' };
    case 'visual-locator':
      return { result: 'visual-locator' };
    case 'capture':
      return readProblemStructure(input.capture, input.graph);
    default: {
      const unexpected: never = input;
      return unexpected;
    }
  }
}

// A later snapshot may record the import. The relation stays one of the
// nine, inferred, with no confirmation. The reading itself is not that edge.
export function unconfirmedDependency(from: string, to: string): {
  from: string;
  to: string;
  type: 'dependsOn';
  inferred: true;
} {
  return { from: `module:${portable(from)}`, to: `module:${portable(to)}`, type: 'dependsOn', inferred: true };
}
