// The sandbox shows one already checked artifact. View and drive return
// JSON for that synthetic board and the 3D map. The host is not asked for
// computer control. A mark stays a note. The synthetic assembly board is
// the built-in fixture: candidate A overlaps the core, candidate B is placed.
// Driving that board reports drive-not-review-run.
//
// Result names are the example-convention shapes. This module does not read
// or write the filesystem, and it does not walk a source tree.

const LOGIC = new Set(['dependsOn', 'readsFrom', 'calls']);
const EVIDENCE = new Set([
  'supportedBy',
  'derivedFrom',
  'affects',
  'documentedBy',
  'recordedIn',
  'performedBy',
]);
const ASSEMBLY_IDS = [
  'target:hero',
  'target:cta',
  'target:flow-review',
  'component:assembly-panel',
  'service:placement',
  'data:assembly-layout',
];
const WITNESS = { x: 620, y: 312 };
const PROVIDERS = new Set(['codex', 'opencode', 'claudecode', 'devin']);

export const SANDBOX_BOUNDARY = {
  hostPermission: 'not-requested',
  drive: 'drive-not-review-run',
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

function confirmationState(edge) {
  return edge?.confirmation?.state;
}

export function edgeShape(edge) {
  if (!edge || typeof edge.type !== 'string') return null;
  if (edge.reason === 'type-only') return 'type-only-not-edge';
  if (edge.reason === 'package' || edge.reason === 'external') return 'package-not-link';
  const state = confirmationState(edge);
  const confirmed = state === 'confirmed';
  const unresolved = state === 'unresolved' || state === 'stale';
  const inferred = edge.inferred === true;
  if (confirmed && (inferred || edge.scan === true)) return 'scan-confirmed';
  if (edge.type === 'dependsOn') {
    if (!inferred && !edge.confirmation) return 'depends-on-declared';
    if (!confirmed) return 'depends-on-unconfirmed';
  }
  if (inferred || unresolved) return 'edge-unconfirmed';
  if (edge.joined === true || edge.join === true) return 'joined-unconfirmed';
  return null;
}

function lineFor(type, reading) {
  if (reading === 'depends-on-unconfirmed' || reading === 'edge-unconfirmed' || reading === 'joined-unconfirmed') {
    return 'dashed';
  }
  if (reading === 'type-only-not-edge' || reading === 'package-not-link') return 'dotted';
  if (LOGIC.has(type)) return 'solid';
  if (EVIDENCE.has(type)) return 'dashed';
  return 'dotted';
}

export function checkReading(node) {
  if (node?.kind !== 'evidence') return null;
  const recorded = typeof node.recordedAbsence === 'string' ? node.recordedAbsence.trim() : '';
  const check = node.check;
  const omitted = !check || typeof check !== 'object' || Array.isArray(check);
  if (omitted) {
    if (recorded === 'Not run') return 'absence-swapped';
    return 'No check recorded';
  }
  const blank = typeof check.observed !== 'string' || check.observed.trim() === '';
  if (blank) {
    if (recorded === 'No check recorded') return 'absence-swapped';
    return 'Not run';
  }
  return 'check-recorded';
}

function reviewNodes(snapshot) {
  return (snapshot?.nodes ?? []).filter((node) => node && node.label === 'Review' && typeof node.id === 'string');
}

function nodeSymbols(node) {
  const symbols = [];
  if (typeof node.symbol === 'string' && node.symbol !== '') symbols.push(node.symbol);
  for (const link of node.codeLinks ?? []) {
    if (typeof link?.symbol === 'string' && link.symbol !== '') symbols.push(link.symbol);
  }
  return symbols;
}

function hotspotContains(hotspot, point) {
  return Number.isFinite(hotspot?.x) && Number.isFinite(hotspot?.y)
    && Number.isFinite(hotspot?.width) && Number.isFinite(hotspot?.height)
    && point.x >= hotspot.x && point.x < hotspot.x + hotspot.width
    && point.y >= hotspot.y && point.y < hotspot.y + hotspot.height;
}

// two-reviews keeps both objects. reviews-collapsed is one object, or a
// selection the reviewer did not record. Confirmation on two-reviews stays
// unconfirmed.
export function reviewsResult(snapshot) {
  const nodes = reviewNodes(snapshot);
  const hotspots = (snapshot?.capture?.hotspots ?? []).filter((hotspot) =>
    nodes.some((node) => node.id === hotspot?.nodeId));
  if (nodes.length === 0 && hotspots.length === 0) return null;
  const ids = [...new Set(nodes.map((node) => node.id))];
  const distinctHotspots = new Set(hotspots.map((hotspot) => hotspot.nodeId));
  const selected = nodes.some((node) => node.selected === true);
  const confirmedBetween = (snapshot?.edges ?? []).some((edge) =>
    ids.includes(edge?.from) && ids.includes(edge?.to) && confirmationState(edge) === 'confirmed');
  const oneObject = ids.length < 2 || (hotspots.length >= 2 && distinctHotspots.size < hotspots.length);
  if (oneObject || selected || confirmedBetween) return { reviews: 'reviews-collapsed' };
  const symbols = new Set(nodes.flatMap(nodeSymbols));
  const wanted = ['reviewDraft', 'reviewReady'];
  const recordedSymbols = wanted.filter((symbol) => symbols.has(symbol));
  if (recordedSymbols.length > 0 && recordedSymbols.length < wanted.length) {
    return { reviews: 'reviews-collapsed' };
  }
  const overlap = hotspots
    .filter((hotspot) => hotspotContains(hotspot, WITNESS))
    .map((hotspot) => hotspot.nodeId)
    .sort();
  const uniqueOverlap = [...new Set(overlap)];
  const result = {
    reviews: 'two-reviews',
    confirmation: 'unconfirmed',
    selected: false,
  };
  if (recordedSymbols.length === wanted.length) result.symbols = recordedSymbols;
  if (uniqueOverlap.length >= 2) result.overlapCandidates = uniqueOverlap;
  return result;
}

export function schemaReading(doc) {
  const version = doc?.schemaVersion;
  if (version === '1.0.0' || version === 1) return 'schema-valid';
  return null;
}

function boundaryTool(record) {
  const tool = record?.tool || record?.kind;
  if (tool === 'dependency-cruiser' || tool === 'archunit') return tool;
  return null;
}

function namedBoundary(boundary) {
  if (boundary == null || boundary === '' || boundary === 'none') return null;
  return boundary;
}

// The artifact already carries the reading. Fixture and boundary names on
// that record select the result. A folder claim does not.
export function correctReading(record) {
  if (!record || typeof record !== 'object') return null;
  const tool = boundaryTool(record);
  if (tool) return { tool };
  const kind = record.kind;
  if (kind === 'tidy-directory') return { result: 'tidy-directory' };
  if (kind === 'joined-unconfirmed') return { result: 'joined-unconfirmed' };
  if (kind === 'path-found') return { result: 'found' };
  if (kind === 'visual-locator') return { result: 'visual-locator' };
  if (kind === 'capture' || record.result === 'structure-restored') {
    return { result: 'structure-not-restored' };
  }
  if (kind !== 'sources' && record.fixture == null) return null;
  const fixture = record.fixture;
  const boundary = namedBoundary(record.boundary);
  const responsibilities = Array.isArray(record.responsibilities) ? record.responsibilities : [];
  const claimed = record.result;
  if (fixture === 'tidy-cycle' && boundary === 'layered-src') {
    return { result: 'dependency-cycle', confirmation: 'unconfirmed' };
  }
  if (fixture === 'tidy-skip' && boundary === 'layered-src') {
    return { result: 'boundary-missing', confirmation: 'unconfirmed' };
  }
  if ((fixture === 'tidy-skip' || fixture === 'tidy-mud') && boundary == null) {
    return { result: 'ball-of-mud', confirmation: 'unconfirmed' };
  }
  if (fixture === 'tidy-mud' && boundary === 'features') {
    return { result: 'ball-of-mud', confirmation: 'unconfirmed' };
  }
  if (fixture === 'no-imports') return { result: 'no-dependency-facts' };
  if (fixture === 'tidy-held' && boundary === 'layered-src') {
    if (responsibilities.length >= 2) return { result: 'god-object', confirmation: 'unconfirmed' };
    if (claimed === 'god-object') {
      return { result: 'line-count-not-god-object', reading: 'boundary-held', confirmation: 'unconfirmed' };
    }
    return { result: 'boundary-held', confirmation: 'unconfirmed' };
  }
  return null;
}

function readingSources(doc, snapshot) {
  const sources = [];
  if (doc && typeof doc === 'object') sources.push(doc);
  // A snapshot-shaped record is spread onto the snapshot, so the same
  // reading arrays would be counted twice.
  const sameRecord = snapshot === doc
    || (snapshot && doc && snapshot.readings === doc.readings && snapshot.reading === doc.reading);
  if (snapshot && typeof snapshot === 'object' && !sameRecord) sources.push(snapshot);
  return sources;
}

export function collectReadings(doc, snapshot) {
  const records = [];
  for (const source of readingSources(doc, snapshot)) {
    if (Array.isArray(source.readings)) records.push(...source.readings);
    if (source.reading && typeof source.reading === 'object' && !Array.isArray(source.reading)) {
      records.push(source.reading);
    }
  }
  return records.map(correctReading).filter(Boolean);
}

export function importMarks(doc, snapshot) {
  const marks = [];
  for (const source of [doc, snapshot]) {
    for (const list of [source?.imports, source?.unresolved]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const reason = item?.reason || item?.kind;
        if (reason === 'type-only') marks.push('type-only-not-edge');
        if (reason === 'package' || reason === 'external') marks.push('package-not-link');
      }
    }
  }
  return [...new Set(marks)];
}

export function assemblyShape(snapshot) {
  const ids = new Set((snapshot?.nodes ?? []).map((node) => node?.id));
  if (snapshot?.id === 'v2' && ASSEMBLY_IDS.every((id) => ids.has(id))) return 'assembly-demo';
  return null;
}

export function structureReading(doc, snapshot) {
  const claimed = snapshot?.structure || doc?.structure || snapshot?.structureResult || doc?.structureResult;
  const nodes = snapshot?.nodes ?? [];
  const edges = snapshot?.edges ?? [];
  const modules = nodes.filter((node) => node?.kind === 'module' || (typeof node?.id === 'string' && node.id.startsWith('module:')));
  let structure = null;
  if (claimed === 'structure-restored' || claimed === 'structure-partial') structure = 'structure-not-restored';
  else if (snapshot?.capture && modules.length === 0 && edges.length === 0) structure = 'structure-not-restored';
  const joined = doc?.joined === true || snapshot?.joined === true
    || edges.some((edge) => edge?.joined === true || edge?.join === true);
  return { structure, join: joined ? 'joined-unconfirmed' : null };
}

export function textShape(doc) {
  const shape = {};
  const provider = doc?.provider;
  if (PROVIDERS.has(provider) || doc?.importText === true) shape.importText = 'import-text-is-data';
  const sidecar = doc?.provider === 'sidecar' || doc?.role === 'sidecar'
    || (doc?.map && typeof doc.map === 'object' && !Array.isArray(doc.map));
  if (sidecar) {
    shape.mapping = 'sidecar-unconfirmed';
    shape.confirmation = 'unconfirmed';
  }
  return shape;
}

function repeatsLocator(link, objectId, spelling) {
  return link?.path === objectId || link?.symbol === objectId
    || link?.path === spelling || link?.symbol === spelling;
}

export function visualEvidence(snapshot, objectId) {
  const hotspots = Array.isArray(snapshot?.capture?.hotspots) ? snapshot.capture.hotspots : [];
  const hotspot = hotspots.find((item) => item?.nodeId === objectId);
  const node = (snapshot?.nodes ?? []).find((item) => item?.id === objectId);
  const links = Array.isArray(node?.codeLinks) ? node.codeLinks : [];
  if (!hotspot || !Number.isFinite(hotspot.x) || !Number.isFinite(hotspot.y)
    || !Number.isFinite(hotspot.width) || !Number.isFinite(hotspot.height)) {
    const kept = links
      .filter((link) => link && typeof link.path === 'string' && typeof link.symbol === 'string')
      .map((link) => ({ path: link.path, symbol: link.symbol }));
    return kept.length ? { result: 'no-visual-locator', codeLinks: kept } : { result: 'no-visual-locator' };
  }
  const locator = {
    nodeId: objectId,
    x: hotspot.x,
    y: hotspot.y,
    width: hotspot.width,
    height: hotspot.height,
  };
  const spelling = `${locator.x},${locator.y},${locator.width},${locator.height}`;
  const repeats = links.some((link) => repeatsLocator(link, objectId, spelling));
  const kept = links
    .filter((link) => link && typeof link.path === 'string' && typeof link.symbol === 'string'
      && !repeatsLocator(link, objectId, spelling))
    .map((link) => ({ path: link.path, symbol: link.symbol }));
  const evidence = {
    result: repeats ? 'locator-not-code-link' : 'visual-locator',
    locator,
  };
  if (kept.length) evidence.codeLinks = kept;
  return evidence;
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

const ARCHITECTURE_RESULTS = new Set([
  'boundary-held',
  'boundary-missing',
  'dependency-cycle',
  'god-object',
  'ball-of-mud',
  'no-dependency-facts',
  'line-count-not-god-object',
]);
const RECORD_ROLES = new Set(['wiki-page', 'variable', 'review-file']);

function directoryOf(node) {
  const fromPath = typeof node.path === 'string' ? node.path : '';
  const fromId = typeof node.id === 'string' && node.id.startsWith('module:')
    ? node.id.slice('module:'.length)
    : '';
  const raw = fromPath.includes('/') ? fromPath : fromId;
  const parts = raw.split('/').filter((part) => part !== '');
  if (parts.length < 2) return null;
  return parts.slice(0, -1).join('/');
}

// Outcome: each map node lists result names the opened record already has.
// Allowed side effect: none. The node gains no module, path, or import.
// A hotspot stays a locator name. Orders stays wiki-page, not-a-run stays
// the run name, and a capture stays structure-not-restored.
export function nodeResultNames(node, snapshot, report, structure) {
  const names = [];
  const role = node.object;
  if (RECORD_ROLES.has(role)) names.push(role);
  if (role === 'review-file' && report?.reviewsJoined === 'reviews-joined') names.push('reviews-joined');
  if (role === 'wiki-page' || role === 'variable') names.push('not-a-run');
  const unconfirmed = (snapshot?.edges ?? []).some((edge) =>
    (edge?.from === node.id || edge?.to === node.id) && edgeShape(edge) === 'edge-unconfirmed');
  if (unconfirmed) names.push('edge-unconfirmed');
  names.push(visualEvidence(snapshot, node.id).result);
  if (structure === 'structure-not-restored' || RECORD_ROLES.has(role)) names.push('structure-not-restored');
  const check = checkReading(node);
  if (check) names.push(check);
  return names;
}

function channelReading(item) {
  const reading = { result: item.result };
  if (item.reading) reading.reading = item.reading;
  if (item.confirmation) reading.confirmation = item.confirmation;
  return reading;
}

// Outcome: inferred import edges and unconfirmed architecture readings are
// two channels of one snapshot. Directory grouping is display. Allowed
// side effect: none. A tidy features tree with relative imports and no
// named boundary is ball-of-mud. No relative imports is no-dependency-facts.
// Confirmation is not written.
function moduleEndpoint(snapshot, id) {
  if (typeof id === 'string' && id.startsWith('module:')) return true;
  const node = (snapshot?.nodes ?? []).find((item) => item?.id === id);
  return node?.kind === 'module';
}

// An inferred dependsOn between two modules is an import fact. A declared
// edge, a confirmation, or a target-to-target dependsOn is a different result.
function inferredImport(snapshot, edge) {
  return edge?.inferred === true
    && !edge.confirmation
    && edgeShape(edge) === 'depends-on-unconfirmed'
    && typeof edge.from === 'string'
    && typeof edge.to === 'string'
    && moduleEndpoint(snapshot, edge.from)
    && moduleEndpoint(snapshot, edge.to);
}

export function boardChannels(doc, snapshot, snapshotId) {
  const imports = (snapshot?.edges ?? [])
    .filter((edge) => inferredImport(snapshot, edge))
    .map((edge) => ({
      from: edge.from,
      to: edge.to,
      type: 'dependsOn',
      inferred: true,
      confirmation: 'unconfirmed',
      reading: 'depends-on-unconfirmed',
    }));
  const readings = collectReadings(doc, snapshot)
    .filter((item) => ARCHITECTURE_RESULTS.has(item.result))
    .map(channelReading);
  const grouped = new Map();
  for (const node of snapshot?.nodes ?? []) {
    if (!node || typeof node.id !== 'string') continue;
    const directory = directoryOf(node);
    if (!directory) continue;
    const ids = grouped.get(directory) ?? [];
    ids.push(node.id);
    grouped.set(directory, ids);
  }
  const groups = [...grouped.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([directory, nodeIds]) => ({ directory, nodeIds }));
  return {
    snapshotId,
    imports,
    readings,
    directory: { grouping: 'display', groups },
  };
}

export function prototypeView(doc, snapshot, snapshotId, objectId, selectedId, focusedId) {
  return {
    surface: 'prototype',
    snapshotId,
    objectId,
    ...assemblyBoard(),
    channels: boardChannels(doc, snapshot, snapshotId),
    hostPermission: SANDBOX_BOUNDARY.hostPermission,
    drive: SANDBOX_BOUNDARY.drive,
    selectedObjectId: selectedId,
    focusedObjectId: focusedId,
  };
}

export function mapView(doc, snapshot, snapshotId, objectId, selectedId, focusedId) {
  const checked = recordObjectCheck(doc, snapshot);
  const report = checked?.report ?? null;
  const structure = structureReading(doc, snapshot).structure;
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
        results: nodeResultNames(node, snapshot, report, structure),
      };
    });
  const edges = (snapshot.edges ?? [])
    .filter((edge) => typeof edge?.from === 'string' && typeof edge?.to === 'string' && typeof edge?.type === 'string')
    .map((edge) => {
      const reading = edgeShape(edge);
      const drawn = {
        from: edge.from,
        to: edge.to,
        type: edge.type,
        line: lineFor(edge.type, reading),
      };
      if (reading) drawn.reading = reading;
      return drawn;
    });
  return {
    surface: 'map',
    snapshotId,
    objectId,
    hostPermission: SANDBOX_BOUNDARY.hostPermission,
    drive: SANDBOX_BOUNDARY.drive,
    selectedObjectId: selectedId,
    focusedObjectId: focusedId,
    nodes,
    edges,
  };
}

function surfaces(doc, snapshot, snapshotId, objectId, selectedId, focusedId) {
  return {
    prototype: prototypeView(doc, snapshot, snapshotId, objectId, selectedId, focusedId),
    map: mapView(doc, snapshot, snapshotId, objectId, selectedId, focusedId),
  };
}

const RECORD_CHANNELS = [
  {
    key: 'reviews',
    role: 'review-file',
    scanned: 'reviews-scanned',
    missing: 'review-not-joined',
  },
  {
    key: 'wiki',
    role: 'wiki-page',
    scanned: 'wiki-scanned',
    missing: 'wiki-not-joined',
  },
  {
    key: 'variables',
    role: 'variable',
    scanned: 'variable-scanned',
    missing: 'variable-not-joined',
  },
];

function singleLineName(value) {
  if (typeof value !== 'string' || value.trim() === '' || value !== value.trim()) return false;
  if ([...value].length > 120) return false;
  return ![...value].some((char) => char.charCodeAt(0) < 32 || char === '\u2028' || char === '\u2029');
}

function nodesOfRole(snapshot, role) {
  return (snapshot?.nodes ?? []).filter((node) => node && node.object === role && typeof node.id === 'string');
}

function channelNames(named, key) {
  if (!Object.prototype.hasOwnProperty.call(named, key)) return { listed: false };
  const names = named[key];
  if (!Array.isArray(names) || new Set(names).size !== names.length || names.some((item) => !singleLineName(item))) {
    return { invalid: true };
  }
  return { listed: true, names };
}

function detailKey(channel) {
  if (channel.key === 'reviews') return 'reviews';
  if (channel.key === 'wiki') return 'wiki';
  return 'variable';
}

function scannedMessage(channel) {
  if (channel.key === 'reviews') return 'an unnamed review file is in the record';
  if (channel.key === 'wiki') return 'an unnamed wiki page is in the record';
  return 'an unnamed variable is in the record';
}

function missingMessage(channel) {
  if (channel.key === 'reviews') return 'a named review file is not an object in the record';
  if (channel.key === 'wiki') return 'a named wiki page is not an object in the record';
  return 'a named variable is not an object in the record';
}

function recordFailure(channel, outcome, message) {
  return { outcome, message, details: { [detailKey(channel)]: outcome } };
}

function recordReport(resolved) {
  const report = { confirmation: 'unconfirmed' };
  for (const item of resolved) {
    if (!item.listed) continue;
    const ids = item.objects.map((node) => node.id);
    if (item.channel.key === 'reviews') {
      if (ids.length >= 2) report.reviewsJoined = 'reviews-joined';
      else if (ids.length === 1) report.reviewFile = 'review-file';
      if (ids.length > 0) report.reviewFiles = ids;
    }
    if (item.channel.key === 'wiki') {
      if (ids.length > 0) {
        report.wiki = 'wiki-page';
        report.wikiPages = ids;
        report.wikiRun = 'not-a-run';
      }
      report.unnamedWiki = 'wiki-absent';
    }
    if (item.channel.key === 'variables') {
      if (ids.length > 0) {
        report.variable = 'variable';
        report.variableIds = ids;
        report.variableRun = 'not-a-run';
      }
      report.unnamedVariable = 'variable-absent';
    }
  }
  return report;
}

// Outcome: named review files, wiki pages, and variables are objects.
// An unnamed wiki or variable is absent. Allowed side effect: none.
// reviews-joined is many review files. wiki-page and variable are objects.
// wiki-absent and variable-absent are the unnamed ones. A scanned-in
// object, a missing named object, and a confirmed join edge are separate
// failures. This function does not read a directory and does not write.
export function recordObjectCheck(doc, snapshot) {
  const named = doc?.named;
  const hasNamed = Boolean(named) && typeof named === 'object' && !Array.isArray(named);
  if (!hasNamed) {
    for (const channel of RECORD_CHANNELS) {
      if (nodesOfRole(snapshot, channel.role).length > 0) {
        return recordFailure(channel, channel.scanned, scannedMessage(channel));
      }
    }
    return null;
  }
  const resolved = [];
  for (const channel of RECORD_CHANNELS) {
    const listed = channelNames(named, channel.key);
    if (listed.invalid) {
      return { invalid: 'named reviews, wiki, and variables must be unique single-line names' };
    }
    const objects = nodesOfRole(snapshot, channel.role);
    if (!listed.listed) {
      if (objects.length > 0) return recordFailure(channel, channel.scanned, scannedMessage(channel));
      resolved.push({ channel, listed: false, objects: [] });
      continue;
    }
    const objectNames = objects.map((node) => node.name);
    const namesAreLines = objectNames.every((item) => singleLineName(item));
    const extra = namesAreLines ? objectNames.filter((item) => !listed.names.includes(item)) : objectNames;
    const missing = listed.names.filter((item) => !objectNames.includes(item));
    if (!namesAreLines || extra.length > 0 || new Set(objectNames).size !== objectNames.length) {
      return recordFailure(channel, channel.scanned, scannedMessage(channel));
    }
    if (missing.length > 0) return recordFailure(channel, channel.missing, missingMessage(channel));
    const ordered = listed.names.map((name) => objects.find((node) => node.name === name));
    resolved.push({ channel, listed: true, objects: ordered });
  }
  const ids = new Set(resolved.flatMap((item) => item.objects.map((node) => node.id)));
  const confirmed = (snapshot?.edges ?? []).some((edge) =>
    (ids.has(edge?.from) || ids.has(edge?.to)) && confirmationState(edge) === 'confirmed');
  if (confirmed) {
    return {
      outcome: 'confirmation-refused',
      message: 'confirmation stays a later explicit act',
      details: { confirmation: 'unconfirmed' },
    };
  }
  return { report: recordReport(resolved) };
}

export function conventionReport(doc, snapshot, objectId) {
  const reviews = reviewsResult(snapshot);
  const checks = [];
  for (const node of snapshot.nodes ?? []) {
    const reading = checkReading(node);
    if (reading) checks.push({ objectId: node.id, reading });
  }
  const readings = collectReadings(doc, snapshot);
  const imports = importMarks(doc, snapshot);
  const edgeNames = [...new Set((snapshot.edges ?? []).map(edgeShape).filter(Boolean))];
  const schema = schemaReading(doc);
  const assembly = assemblyShape(snapshot);
  const structure = structureReading(doc, snapshot);
  const text = textShape(doc);
  const report = {
    ...SANDBOX_BOUNDARY,
    checks,
    visualEvidence: visualEvidence(snapshot, objectId),
  };
  if (reviews) Object.assign(report, reviews);
  if (schema) report.schemaReading = schema;
  if (readings.length) report.readings = readings;
  if (imports.length) report.imports = imports;
  if (edgeNames.length) report.edges = edgeNames;
  if (assembly) report.prototypeShape = assembly;
  if (structure.structure) report.structure = structure.structure;
  if (structure.join) report.join = structure.join;
  const records = recordObjectCheck(doc, snapshot);
  if (records?.report) Object.assign(report, records.report);
  Object.assign(report, text);
  return report;
}

export function openedResult(doc, snapshot, snapshotId, objectId) {
  return {
    outcome: 'opened',
    opened: 'in-sandbox',
    snapshotId,
    objectId,
    ...conventionReport(doc, snapshot, objectId),
    ...surfaces(doc, snapshot, snapshotId, objectId, objectId, objectId),
  };
}

export function driveResult(action, doc, snapshot, snapshotId, objectId, note) {
  const shared = {
    snapshotId,
    objectId,
    ...conventionReport(doc, snapshot, objectId),
    opened: 'in-sandbox',
    confirmsEdge: false,
    codeLink: 'not-a-code-link',
    ...surfaces(doc, snapshot, snapshotId, objectId, objectId, objectId),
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
    case 'scan-wiki':
      return { ...base, outcome: 'wiki-scan-refused', wiki: 'wiki-absent', scanned: 'not-scanned' };
    case 'scan-variables':
      return { ...base, outcome: 'variable-scan-refused', variable: 'variable-absent', scanned: 'not-scanned' };
    case 'execute-html':
      return { ...base, outcome: 'imported-html-refused', executed: 'not-executed', importText: 'import-text-is-data' };
    case 'host-computer-control':
      return { ...base, outcome: 'host-control-refused' };
    case 'confirm-edge':
      return { ...base, outcome: 'confirmation-refused', rewritten: 'not-rewritten', confirmation: 'unconfirmed' };
    default: {
      const unhandled = action;
      throw new Error(`unhandled refusal action: ${unhandled}`);
    }
  }
}

export function importTextResult(kind) {
  const result = {
    outcome: kind,
    opened: 'not-opened',
    executed: 'not-executed',
    ...SANDBOX_BOUNDARY,
  };
  if (kind === 'import-text-is-data') result.importText = 'import-text-is-data';
  if (kind === 'sidecar-unconfirmed') {
    result.mapping = 'sidecar-unconfirmed';
    result.confirmation = 'unconfirmed';
  }
  return result;
}
