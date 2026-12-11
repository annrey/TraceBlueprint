// The sandbox shows one already checked artifact. View and drive return
// JSON for that synthetic board and the 3D map. The host is not asked for
// computer control. A mark stays a note. The synthetic assembly board is
// the built-in fixture: candidate A overlaps the core, candidate B is placed.
// That board is not a run of the reviewed project.
//
// Refusal results are the hook boundary for this sandbox. Writing the
// reviewed tree, running it, injecting a script or SDK, scanning unnamed
// sessions, and executing imported HTML each keep their own name. Installing
// a PT-HOOK marker in a target stays unimplemented. This module does not
// read or write the filesystem.

const LOGIC = new Set(['dependsOn', 'readsFrom', 'calls']);
const EVIDENCE = new Set([
  'supportedBy',
  'derivedFrom',
  'affects',
  'documentedBy',
  'recordedIn',
  'performedBy',
]);

export const SANDBOX_BOUNDARY = {
  hostPermission: 'not-requested',
  reviewedProjectRun: 'not-a-run',
  listener: 'not-served',
  ptHookInsertion: 'not-implemented',
};

function planeOf(kind) {
  if (kind === 'target' || kind === 'component') return { plane: 'surface', z: 4.4 };
  if (kind === 'evidence' || kind === 'session' || kind === 'agent' || kind === 'action') {
    return { plane: 'provenance', z: -4.4 };
  }
  return { plane: 'logic', z: 0 };
}

export function edgeReading(edge) {
  const state = edge?.confirmation?.state;
  if (state === 'unresolved' || state === 'stale') return 'unconfirmed';
  if (state === 'confirmed') return 'confirmed-recorded';
  if (edge?.inferred === true) return 'unconfirmed';
  return 'declared';
}

function lineFor(type, reading) {
  if (reading === 'unconfirmed') return 'dashed';
  if (LOGIC.has(type)) return 'solid';
  if (EVIDENCE.has(type)) return 'dashed';
  return 'dotted';
}

export function checkReading(node) {
  if (node?.kind !== 'evidence') return null;
  const check = node.check;
  if (!check || typeof check !== 'object' || Array.isArray(check)) return 'No check recorded';
  if (typeof check.observed !== 'string' || check.observed.trim() === '') return 'Not run';
  return 'check-recorded';
}

// Two controls labeled Review stay two objects. One confirmed link between
// them, or two hotspots on one of those objects, is review-pair-collapsed.
export function reviewPair(snapshot) {
  const nodes = Array.isArray(snapshot?.nodes) ? snapshot.nodes : [];
  const reviewIds = nodes
    .filter((node) => node && node.label === 'Review' && typeof node.id === 'string')
    .map((node) => node.id);
  const reviewSet = new Set(reviewIds);
  const hotspots = Array.isArray(snapshot?.capture?.hotspots) ? snapshot.capture.hotspots : [];
  const reviewHotspots = hotspots.filter((hotspot) => reviewSet.has(hotspot?.nodeId));
  const distinctHotspots = new Set(reviewHotspots.map((hotspot) => hotspot.nodeId));
  if (reviewSet.size < 2 && reviewHotspots.length < 2) return 'not-in-artifact';
  if (reviewSet.size < 2) return 'collapsed';
  if (distinctHotspots.size < reviewHotspots.length) return 'collapsed';
  const edges = Array.isArray(snapshot?.edges) ? snapshot.edges : [];
  const confirmedBetween = edges.some((edge) =>
    reviewSet.has(edge?.from)
    && reviewSet.has(edge?.to)
    && edge?.confirmation?.state === 'confirmed');
  if (confirmedBetween) return 'collapsed';
  return 'two-objects';
}

export function visualEvidence(snapshot, objectId) {
  const hotspots = Array.isArray(snapshot?.capture?.hotspots) ? snapshot.capture.hotspots : [];
  const hotspot = hotspots.find((item) => item?.nodeId === objectId);
  if (!hotspot || !Number.isFinite(hotspot.x) || !Number.isFinite(hotspot.y)
    || !Number.isFinite(hotspot.width) || !Number.isFinite(hotspot.height)) {
    return { result: 'no-visual-locator' };
  }
  const locator = {
    nodeId: objectId,
    x: hotspot.x,
    y: hotspot.y,
    width: hotspot.width,
    height: hotspot.height,
  };
  const spelling = `${locator.x},${locator.y},${locator.width},${locator.height}`;
  const node = (snapshot.nodes ?? []).find((item) => item?.id === objectId);
  const links = Array.isArray(node?.codeLinks) ? node.codeLinks : [];
  const repeatsLocator = links.some((link) =>
    link?.path === objectId || link?.symbol === objectId
    || link?.path === spelling || link?.symbol === spelling);
  if (repeatsLocator) return { result: 'locator-not-code-link', locator };
  return { result: 'visual-locator', locator };
}

function assemblyBoard() {
  return {
    board: 'synthetic-assembly',
    core: [[0, 0]],
    observations: [
      { id: 'A', result: 'overlap' },
      { id: 'B', result: 'placed' },
    ],
    installed: 'B',
  };
}

export function prototypeView(snapshotId, objectId, selectedId, focusedId) {
  return {
    surface: 'prototype',
    snapshotId,
    objectId,
    ...assemblyBoard(),
    hostPermission: SANDBOX_BOUNDARY.hostPermission,
    reviewedProjectRun: SANDBOX_BOUNDARY.reviewedProjectRun,
    selectedObjectId: selectedId,
    focusedObjectId: focusedId,
  };
}

export function mapView(snapshot, snapshotId, objectId, selectedId, focusedId) {
  const counts = { surface: 0, logic: 0, provenance: 0 };
  const nodes = (snapshot.nodes ?? [])
    .filter((node) => node && typeof node.id === 'string')
    .map((node) => {
      const place = planeOf(node.kind);
      const index = counts[place.plane];
      counts[place.plane] += 1;
      return {
        id: node.id,
        label: typeof node.label === 'string' ? node.label : '',
        plane: place.plane,
        x: index * 2.58,
        y: 0,
        z: place.z,
        selected: node.id === selectedId,
      };
    });
  const edges = (snapshot.edges ?? [])
    .filter((edge) => typeof edge?.from === 'string' && typeof edge?.to === 'string' && typeof edge?.type === 'string')
    .map((edge) => {
      const reading = edgeReading(edge);
      return {
        from: edge.from,
        to: edge.to,
        type: edge.type,
        reading,
        line: lineFor(edge.type, reading),
      };
    });
  return {
    surface: 'map',
    snapshotId,
    objectId,
    hostPermission: SANDBOX_BOUNDARY.hostPermission,
    selectedObjectId: selectedId,
    focusedObjectId: focusedId,
    nodes,
    edges,
  };
}

function surfaces(snapshot, snapshotId, objectId, selectedId, focusedId) {
  return {
    prototype: prototypeView(snapshotId, objectId, selectedId, focusedId),
    map: mapView(snapshot, snapshotId, objectId, selectedId, focusedId),
  };
}

export function openedResult(snapshot, snapshotId, objectId) {
  const checks = [];
  for (const node of snapshot.nodes ?? []) {
    const reading = checkReading(node);
    if (reading) checks.push({ objectId: node.id, reading });
  }
  return {
    outcome: 'opened',
    opened: 'in-sandbox',
    snapshotId,
    objectId,
    reviewPair: reviewPair(snapshot),
    unconfirmedEdges: 'kept',
    architectureReading: 'not-read',
    ...SANDBOX_BOUNDARY,
    checks,
    visualEvidence: visualEvidence(snapshot, objectId),
    ...surfaces(snapshot, snapshotId, objectId, objectId, objectId),
  };
}

export function driveResult(action, snapshot, snapshotId, objectId, note) {
  const shared = {
    snapshotId,
    objectId,
    ...SANDBOX_BOUNDARY,
    opened: 'in-sandbox',
    confirmsEdge: false,
    codeLink: 'not-a-code-link',
    ...surfaces(snapshot, snapshotId, objectId, objectId, objectId),
  };
  switch (action) {
    case 'select':
      return { ...shared, outcome: 'prototype-selected' };
    case 'focus':
      return { ...shared, outcome: 'prototype-focused' };
    case 'mark':
      return { ...shared, outcome: 'mark-is-note', note };
    default: {
      const unhandled = action;
      throw new Error(`unhandled drive action: ${unhandled}`);
    }
  }
}

export function refusalResult(action) {
  const base = { ...SANDBOX_BOUNDARY, opened: 'not-opened' };
  switch (action) {
    case 'write-reviewed-tree':
      return { ...base, outcome: 'reviewed-tree-write-refused', written: 'not-written' };
    case 'run-reviewed-tree':
      return { ...base, outcome: 'reviewed-tree-run-refused' };
    case 'inject':
      return { ...base, outcome: 'injection-refused', installed: 'not-installed', marker: 'not-written' };
    case 'scan-sessions':
      return { ...base, outcome: 'unnamed-session-scan-refused', sessions: 'not-scanned' };
    case 'execute-html':
      return { ...base, outcome: 'imported-html-refused', executed: 'not-executed' };
    case 'host-computer-control':
      return { ...base, outcome: 'host-control-refused' };
    case 'confirm-edge':
      return {
        ...base,
        outcome: 'confirmation-refused',
        rewritten: 'not-rewritten',
        confirmation: 'not-confirmed',
      };
    default: {
      const unhandled = action;
      throw new Error(`unhandled refusal action: ${unhandled}`);
    }
  }
}
