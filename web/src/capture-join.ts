// `.ts` suffixes: `node --experimental-strip-types` loads this module from
// web/test and does not resolve extensionless TypeScript imports.
import { draftCaptureBundle } from './capture-draft.ts';
import { readCapture, type Region } from './capture.ts';
import { edgeState, type Confirmation, type Edge, type Node } from './graph.ts';
import type { Bundle, BundleVersion } from './state.ts';

// The join reads the capture bundle and the scan bundle the reviewer
// selected. It does not open a source tree, and it does not write either
// input. The proposed edge stays unconfirmed; a later confirm is a
// separate act. A snapshot that merely contains both objects is not
// that confirmation.

export type ProposedLinkAct = 'leave-unconfirmed' | 'confirm-now';

// `declared` and `confirmed` both count as support for a calls path.
// A joined draft that only holds the two objects can be mistaken for
// either of those. `unconfirmed` is the only reading this join may emit.
export type DraftLinkReading = 'unconfirmed' | 'declared' | 'confirmed' | 'absent';

export type JoinResult =
  | {
      result: 'joined-unconfirmed';
      bundle: Bundle;
      snapshotId: string;
      targetId: string;
      sourceId: string;
    }
  | { result: 'refused-confirmed' }
  | { result: 'region-invalid' }
  | { result: 'capture-invalid' }
  | { result: 'scan-invalid' }
  | { result: 'source-missing' }
  | { result: 'id-conflict' };

export type ListedScan =
  | { result: 'scan-invalid' }
  | {
      result: 'listed';
      snapshots: { id: string; label: string; sources: { id: string; label: string }[] }[];
    };

type Target = { existingId: string } | { label: string };

type PreparedScan = {
  id: string;
  label: string;
  nodes: Node[];
  edges: Edge[];
  scanCoverage: unknown;
};

const joinedSnapshotId = 'joined-draft';
const nodeKinds = new Set([
  'target', 'decision', 'evidence', 'component', 'service', 'data', 'session', 'agent', 'action',
]);
const sourceKinds = new Set(['component', 'service']);
const relations = new Set([
  'supportedBy', 'derivedFrom', 'affects', 'dependsOn', 'readsFrom', 'calls',
  'documentedBy', 'recordedIn', 'performedBy',
]);
const confirmationStates = new Set<Confirmation['state']>(['confirmed', 'unresolved', 'stale']);

export function readJoinedDraftLink(
  snapshot: { edges: readonly Edge[] },
  targetId: string,
  sourceId: string,
): DraftLinkReading {
  const matches = snapshot.edges.filter(edge =>
    edge.from === targetId && edge.to === sourceId && edge.type === 'calls');
  if (matches.length === 0) return 'absent';
  if (matches.some(edge => edgeState(edge) === 'confirmed')) return 'confirmed';
  if (matches.some(edge => edgeState(edge) === 'declared')) return 'declared';
  return 'unconfirmed';
}

export function listScanSources(scanBundle: unknown): ListedScan {
  const read = readScanBundle(scanBundle);
  if (read.result === 'scan-invalid') return read;
  return {
    result: 'listed',
    snapshots: read.snapshots.map(snapshot => ({
      id: snapshot.id,
      label: snapshot.label,
      sources: snapshot.nodes
        .filter(node => sourceKinds.has(node.kind))
        .map(node => ({ id: node.id, label: node.label })),
    })),
  };
}

export function joinCaptureAndScan(
  captureBundle: Bundle,
  captureSnapshotId: string,
  region: Region,
  target: Target,
  scanBundle: unknown,
  scanSnapshotId: string,
  sourceId: string,
  act: ProposedLinkAct,
): JoinResult {
  const captureSnapshot = captureBundle.versions.find(version => version.id === captureSnapshotId);
  if (!captureSnapshot?.capture) return { result: 'capture-invalid' };

  let drafted: Bundle;
  try {
    drafted = draftCaptureBundle(captureBundle, captureSnapshotId, region, target);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('captured frame')) return { result: 'capture-invalid' };
    return { result: 'region-invalid' };
  }
  const draftedSnapshot = drafted.versions.find(version => version.id === captureSnapshotId);
  if (!draftedSnapshot) return { result: 'capture-invalid' };

  const beforeIds = new Set(captureSnapshot.nodes.map(node => node.id));
  const targetId = 'existingId' in target
    ? target.existingId
    : draftedSnapshot.nodes.find(node => !beforeIds.has(node.id))?.id;
  const targetNode = targetId
    ? draftedSnapshot.nodes.find(node => node.id === targetId && node.kind === 'target')
    : undefined;
  if (!targetId || !targetNode) return { result: 'region-invalid' };

  const frame = readCapture(draftedSnapshot.capture, draftedSnapshot.nodes);
  const hotspot = frame?.hotspots.find(item => item.nodeId === targetId);
  const pngBase64 = capturePng(draftedSnapshot.capture);
  if (!frame || !hotspot || !pngBase64) return { result: 'region-invalid' };

  const scan = readScanBundle(scanBundle);
  if (scan.result === 'scan-invalid') return scan;
  const scanSnapshot = scan.snapshots.find(item => item.id === scanSnapshotId);
  if (!scanSnapshot) return { result: 'scan-invalid' };
  if (scanSnapshot.nodes.some(node => node.id === targetId)) return { result: 'id-conflict' };

  const source = scanSnapshot.nodes.find(node => node.id === sourceId);
  if (!source || !sourceKinds.has(source.kind)) return { result: 'source-missing' };

  switch (act) {
    case 'confirm-now':
      return { result: 'refused-confirmed' };
    case 'leave-unconfirmed':
      break;
    default: {
      const unexpected: never = act;
      return unexpected;
    }
  }

  // The version pointer stays on the scan snapshot the reviewer confirmed
  // earlier. This bundle does not contain that snapshot, and the pointer
  // is not moved onto the new snapshot id.
  const copiedEdges = scanSnapshot.edges
    .filter(edge => edge.from !== targetId && edge.to !== targetId)
    .map(edge => copyScanEdge(edge));
  const proposed: Edge = { from: targetId, to: sourceId, type: 'calls', inferred: true };
  const snapshot: BundleVersion & { scanCoverage?: unknown } = {
    id: joinedSnapshotId,
    label: 'Joined draft — proposed link unconfirmed',
    nodes: [structuredClone(targetNode), ...scanSnapshot.nodes.map(node => structuredClone(node))],
    edges: [...copiedEdges, proposed],
    capture: {
      pngBase64,
      width: frame.width,
      height: frame.height,
      hotspots: [hotspot],
    },
    scanCoverage: structuredClone(scanSnapshot.scanCoverage),
  };
  if (readJoinedDraftLink(snapshot, targetId, sourceId) !== 'unconfirmed') {
    return { result: 'refused-confirmed' };
  }
  if (proposed.inferred !== true || proposed.confirmation) return { result: 'refused-confirmed' };
  const bundle: Bundle = { schemaVersion: '1.0.0', versions: [snapshot] };
  return {
    result: 'joined-unconfirmed',
    bundle,
    snapshotId: joinedSnapshotId,
    targetId,
    sourceId,
  };
}

function copyScanEdge(edge: Edge): Edge {
  const copy = structuredClone(edge);
  if (!copy.confirmation) return copy;
  const note = copy.confirmation.note;
  copy.confirmation = note ? { state: copy.confirmation.state, note } : { state: copy.confirmation.state };
  return copy;
}

// Default `scan` stdout is the CLI envelope. `--into` writes the bundle
// itself. Both are a selected scan. Another command's envelope is not.
function unwrapScanEnvelope(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  const envelope = value as { schemaVersion?: unknown; status?: unknown; command?: unknown; result?: unknown };
  if (envelope.schemaVersion === 1 && envelope.status === 'success' && envelope.command === 'scan'
    && envelope.result && typeof envelope.result === 'object') {
    return envelope.result;
  }
  return value;
}

function capturePng(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return;
  const pngBase64 = (value as { pngBase64?: unknown }).pngBase64;
  return typeof pngBase64 === 'string' ? pngBase64 : undefined;
}

function readScanBundle(value: unknown): { result: 'scan-invalid' } | { result: 'ready'; snapshots: PreparedScan[] } {
  const bundle = unwrapScanEnvelope(value);
  if (!bundle || typeof bundle !== 'object') return { result: 'scan-invalid' };
  const versions = (bundle as { versions?: unknown }).versions;
  if (!Array.isArray(versions)) return { result: 'scan-invalid' };
  const snapshots: PreparedScan[] = [];
  for (const version of versions) {
    if (!version || typeof version !== 'object' || !('scanCoverage' in version)) continue;
    const read = readScanSnapshot(version);
    if (!read) return { result: 'scan-invalid' };
    snapshots.push(read);
  }
  if (snapshots.length === 0) return { result: 'scan-invalid' };
  return { result: 'ready', snapshots };
}

function readScanSnapshot(value: object): PreparedScan | undefined {
  const snapshot = value as {
    id?: unknown;
    label?: unknown;
    nodes?: unknown;
    edges?: unknown;
    scanCoverage?: unknown;
  };
  if (typeof snapshot.id !== 'string' || snapshot.id.trim() === '' || [...snapshot.id].length > 128) return;
  if (typeof snapshot.label !== 'string' || snapshot.label.trim() === '') return;
  if (!validCoverage(snapshot.scanCoverage)) return;
  if (!Array.isArray(snapshot.nodes) || snapshot.nodes.length === 0) return;
  const nodes: Node[] = [];
  const seen = new Set<string>();
  const kinds = new Map<string, string>();
  for (const entry of snapshot.nodes) {
    const node = readNode(entry);
    if (!node || seen.has(node.id)) return;
    seen.add(node.id);
    kinds.set(node.id, node.kind);
    nodes.push(node);
  }
  if (!Array.isArray(snapshot.edges)) return;
  const edges: Edge[] = [];
  for (const entry of snapshot.edges) {
    const edge = readEdge(entry, kinds);
    if (!edge) return;
    edges.push(edge);
  }
  return { id: snapshot.id, label: snapshot.label, nodes, edges, scanCoverage: snapshot.scanCoverage };
}

function validCoverage(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const digests = (value as { moduleContentSha256?: unknown }).moduleContentSha256;
  if (!digests || typeof digests !== 'object' || Array.isArray(digests)) return false;
  return Object.entries(digests).every(([path, digest]) =>
    safeRelativePath(path) && typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest));
}

function safeRelativePath(path: string): boolean {
  if (!path || path.includes('\\') || path.startsWith('/')) return false;
  return path.split('/').every(part => part.length > 0 && part !== '..');
}

function readNode(value: unknown): Node | undefined {
  if (!value || typeof value !== 'object') return;
  const node = value as Node;
  if (typeof node.id !== 'string' || node.id.trim() === '' || [...node.id].length > 128) return;
  if (typeof node.label !== 'string' || node.label.trim() === '') return;
  if (!nodeKinds.has(node.kind)) return;
  for (const field of ['description', 'content'] as const) {
    const text = node[field];
    if (text !== undefined && text !== null && typeof text !== 'string') return;
  }
  if (node.status !== undefined && node.status !== null && !['supported', 'missing'].includes(node.status)) return;
  if (node.codeLinks !== undefined && !validCodeLinks(node.codeLinks)) return;
  if (node.pluginData !== undefined && !validPluginData(node.pluginData)) return;
  if (node.check !== undefined) return;
  return node;
}

function singleLineText(value: string, max: number): boolean {
  return value.trim() !== '' && [...value].length <= max
    && !/[\p{Cc}\u2028\u2029]/u.test(value);
}

function validLinkPath(path: string): boolean {
  return path.trim() !== '' && [...path].length <= 300
    && !/[\p{Cc}'"]/u.test(path);
}

function validLinkSymbol(symbol: string): boolean {
  return symbol.trim() !== '' && [...symbol].length <= 100
    && !/[\p{Cc}\s'"]/u.test(symbol);
}

function validCodeLinks(value: unknown): value is NonNullable<Node['codeLinks']> {
  if (!Array.isArray(value) || value.length > 10) return false;
  return value.every(entry => {
    if (!entry || typeof entry !== 'object') return false;
    const link = entry as { path?: unknown; symbol?: unknown; language?: unknown; revision?: unknown };
    const keys = Object.keys(entry);
    if (keys.some(key => !['path', 'symbol', 'language', 'revision'].includes(key))) return false;
    return typeof link.path === 'string' && validLinkPath(link.path)
      && typeof link.symbol === 'string' && validLinkSymbol(link.symbol)
      && (link.language === undefined || (typeof link.language === 'string' && singleLineText(link.language, 30)))
      && (link.revision === undefined || (typeof link.revision === 'string' && singleLineText(link.revision, 128)));
  });
}

function validPluginData(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  if (entries.length > 50) return false;
  return entries.every(([key, entry]) =>
    /^[a-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/.test(key) && [...key].length <= 64
    && typeof entry === 'string' && singleLineText(entry, 500));
}

function relationEndpointsValid(edge: Edge, nodeKinds: ReadonlyMap<string, string>): boolean {
  const from = nodeKinds.get(edge.from);
  const to = nodeKinds.get(edge.to);
  if (!from || !to) return false;
  if (edge.type === 'documentedBy') {
    return ['target', 'decision', 'component', 'service', 'data'].includes(from)
      && ['action', 'evidence'].includes(to);
  }
  if (edge.type === 'recordedIn') return from === 'action' && to === 'session';
  if (edge.type === 'performedBy') return from === 'action' && to === 'agent';
  return true;
}

function readEdge(value: unknown, nodeKinds: ReadonlyMap<string, string>): Edge | undefined {
  if (!value || typeof value !== 'object') return;
  const edge = value as Edge & { mappingCandidate?: unknown };
  if (!nodeKinds.has(edge.from) || !nodeKinds.has(edge.to) || !relations.has(edge.type)) return;
  if (!relationEndpointsValid(edge, nodeKinds)) return;
  if (edge.inferred !== undefined && typeof edge.inferred !== 'boolean') return;
  if (edge.note !== undefined && (typeof edge.note !== 'string' || !singleLineText(edge.note, 500))) return;
  if (edge.confirmation !== undefined && !validConfirmation(edge.confirmation)) return;
  // A ranked candidate is not a scan fact. The join does not carry it forward.
  if ('mappingCandidate' in edge) return;
  return edge;
}

function validConfirmation(value: unknown): value is Confirmation {
  if (!value || typeof value !== 'object') return false;
  const confirmation = value as Confirmation & Record<string, unknown>;
  const keys = Object.keys(confirmation);
  if (keys.some(key => !['state', 'note', 'sinceVersion'].includes(key))) return false;
  if (typeof confirmation.state !== 'string' || !confirmationStates.has(confirmation.state)) return false;
  if (confirmation.note !== undefined
    && (typeof confirmation.note !== 'string' || !singleLineText(confirmation.note, 500))) return false;
  if (confirmation.sinceVersion !== undefined
    && (typeof confirmation.sinceVersion !== 'string' || !singleLineText(confirmation.sinceVersion, 128))) return false;
  return true;
}
