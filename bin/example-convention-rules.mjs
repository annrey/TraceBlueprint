// Outcome: classify one already-written artifact against the example
// conventions. Allowed side effect: none. The report is returned to the
// caller. The artifact is not rewritten, a directory is not walked, and
// this check does not confirm an edge.
//
// two-reviews, the five architecture readings, visual-locator,
// no-visual-locator, locator-not-code-link, structure-not-restored,
// "No check recorded", and "Not run" are different results. A tidy
// directory, schemaVersion "1.0.0", joined-unconfirmed, a found path,
// and visual-locator are not boundary-held. Two Review controls collapsed
// into one object are reviews-collapsed, not two-reviews.
//
// This module is JavaScript rather than TypeScript because the small
// runner is the one node step and is not part of web/src. The switch over
// reading kinds throws in the default so a newly listed kind fails until
// it is handled. Input that names an unknown kind is shape-not-recorded.

const RESULT_NAMES = new Set([
  "two-reviews",
  "reviews-collapsed",
  "reviewer-choice-recorded",
  "symbol-not-recorded",
  "overlap-not-recorded",
  "boundary-held",
  "boundary-missing",
  "dependency-cycle",
  "god-object",
  "ball-of-mud",
  "no-dependency-facts",
  "tidy-directory",
  "schema-valid",
  "schema-rejected",
  "joined-unconfirmed",
  "found",
  "visual-locator",
  "no-visual-locator",
  "locator-not-code-link",
  "structure-not-restored",
  "No check recorded",
  "Not run",
  "check-recorded",
  "check-unshaped",
  "absence-swapped",
  "depends-on-unconfirmed",
  "depends-on-declared",
  "edge-unconfirmed",
  "confirmation-recorded",
  "confirmation-refused",
  "import-text-is-data",
  "import-not-confirmation",
  "sidecar-unconfirmed",
  "assembly-demo",
  "drive-not-review-run",
  "scan-confirmed",
  "type-only-not-edge",
  "package-not-link",
  "scan-path-embedded",
  "line-count-not-god-object",
  "responsibilities-not-separated",
  "tool-report-not-boundary-held",
  "reading-shape-mismatch",
  "shape-not-recorded",
  "not-one-artifact",
  "artifact-inside-review-tree",
  "not-json",
  "html-not-executed",
]);

const READING_KINDS = new Set([
  "sources",
  "tidy-directory",
  "schema-valid-bundle",
  "joined-unconfirmed",
  "path-found",
  "visual-locator",
  "capture",
]);

const PROVIDERS = new Set(["codex", "opencode", "claudecode", "devin"]);

const RECORD_KINDS = new Set([
  "proposal",
  "recordedAction",
  "observedArtifactChange",
  "verification",
  "humanApproval",
]);

const UNCHECKED = new Set([
  "shape-not-recorded",
  "not-one-artifact",
  "artifact-inside-review-tree",
  "not-json",
]);

const FORBIDDEN_FIELDS = new Set(["score", "passed", "ok", "success", "pngBase64"]);

function blank(artifact) {
  return {
    schemaVersion: "1.0.0",
    packageVersion: "0.2.0",
    confirmation: "unconfirmed",
    artifact,
    results: [],
    stopped: null,
    claimed: null,
  };
}

function push(report, result) {
  if (!RESULT_NAMES.has(result.name)) {
    throw new Error(`unexpected example-convention result: ${result.name}`);
  }
  for (const key of Object.keys(result)) {
    if (FORBIDDEN_FIELDS.has(key)) {
      throw new Error(`forbidden result field: ${key}`);
    }
  }
  if (result.confirmation === "confirmed") {
    throw new Error("a check result cannot confirm an edge");
  }
  report.results.push(result);
}

function stop(report, name, extra = {}) {
  const fields = { ...extra };
  const hasClaimed = Object.prototype.hasOwnProperty.call(fields, "claimed");
  const claimed = fields.claimed;
  delete fields.claimed;
  push(report, { name, ...fields });
  report.stopped = name;
  if (hasClaimed) report.claimed = claimed;
  return report;
}

function halt(report, name, extra = {}) {
  report.stopped = name;
  if (Object.prototype.hasOwnProperty.call(extra, "claimed")) {
    report.claimed = extra.claimed;
  }
  return report;
}

function deepEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function schemaOf(schemaVersion) {
  if (schemaVersion === "1.0.0" || schemaVersion === 1) {
    return { name: "schema-valid", schemaVersion };
  }
  return { name: "schema-rejected" };
}

function sameBoundary(rowBoundary, readingBoundary) {
  return (rowBoundary ?? null) === (readingBoundary ?? null);
}

function conventionResult(row) {
  const result = { name: row.result };
  if (typeof row.confirmation === "string") result.confirmation = row.confirmation;
  if (typeof row.boundary === "string") result.boundary = row.boundary;
  if (typeof row.module === "string") result.module = row.module;
  if (Array.isArray(row.responsibilities)) result.responsibilities = row.responsibilities;
  if (Array.isArray(row.imports)) result.imports = row.imports;
  if (Array.isArray(row.cycle)) result.cycle = row.cycle;
  if (row.result === "structure-not-restored") {
    result.modules = [];
    result.edges = [];
  }
  return result;
}

function carriesPair(reading, row) {
  if (!row || typeof row.module !== "string" || !Array.isArray(row.responsibilities)) return false;
  const entries = Array.isArray(reading.responsibilities) ? reading.responsibilities : [];
  return entries.some(entry => {
    if (!entry || entry.module !== row.module || !Array.isArray(entry.names)) return false;
    return row.responsibilities.every(name => entry.names.includes(name));
  });
}

function hasSkip(imports) {
  return Array.isArray(imports) && imports.some(edge => Array.isArray(edge?.skipped) && edge.skipped.length > 0);
}

function shapeMatches(row, reading) {
  if (Array.isArray(row.imports) && !deepEqual(reading.imports, row.imports)) return false;
  if (Array.isArray(row.cycle) && !deepEqual(reading.cycle, row.cycle)) return false;
  if (typeof row.module === "string" && !carriesPair(reading, row)) return false;
  return true;
}

function finishRow(report, row, reading) {
  push(report, conventionResult(row));
  if (reading.confirmation === "confirmed") {
    return stop(report, "confirmation-refused", { claimed: "confirmed" });
  }
  if (reading.result !== row.result) {
    return halt(report, row.result, { claimed: reading.result ?? null });
  }
  if (!shapeMatches(row, reading)) {
    return stop(report, "reading-shape-mismatch", { claimed: reading.result ?? null });
  }
  return report;
}

function rejectGod(report, plain, reading) {
  if (plain) push(report, conventionResult(plain));
  const entries = Array.isArray(reading.responsibilities) ? reading.responsibilities : [];
  const names = new Set();
  let lines = false;
  for (const entry of entries) {
    if (!entry) continue;
    if (typeof entry.lines === "number") lines = true;
    for (const name of entry.names ?? []) names.add(name);
  }
  const stopName = names.size < 2 && lines ? "line-count-not-god-object" : "responsibilities-not-separated";
  return stop(report, stopName, { claimed: "god-object" });
}

function checkSources(report, reading, catalog) {
  const rows = catalog.readings.filter(row =>
    row.kind === "sources"
    && row.fixture === reading.fixture
    && sameBoundary(row.boundary, reading.boundary));
  if (rows.length === 0) return stop(report, "shape-not-recorded");
  const god = rows.find(row => Array.isArray(row.responsibilities));
  const plain = rows.find(row => !Array.isArray(row.responsibilities));
  if (god && carriesPair(reading, god)) return finishRow(report, god, reading);
  if (reading.result === "god-object" && god) return rejectGod(report, plain, reading);
  if (!plain) return stop(report, "shape-not-recorded");
  if (plain.result === "boundary-held" && hasSkip(reading.imports)) {
    push(report, {
      name: "boundary-missing",
      confirmation: "unconfirmed",
      boundary: plain.boundary,
    });
    return halt(report, "boundary-missing", { claimed: reading.result ?? null });
  }
  return finishRow(report, plain, reading);
}

function checkSchemaKind(report, reading) {
  const schema = schemaOf(reading.schemaVersion);
  if (schema.name === "schema-rejected") return stop(report, "schema-rejected");
  push(report, schema);
  if (reading.result === "boundary-held") {
    return stop(report, "tool-report-not-boundary-held", { claimed: "boundary-held" });
  }
  if (reading.result != null && reading.result !== "schema-valid") {
    return halt(report, "schema-valid", { claimed: reading.result });
  }
  return report;
}

function checkFixed(report, reading, catalog) {
  const row = catalog.readings.find(item => item.kind === reading.kind);
  if (!row) return stop(report, "shape-not-recorded");
  return finishRow(report, row, reading);
}

function checkReading(report, reading, catalog) {
  if (!reading || typeof reading !== "object") return stop(report, "shape-not-recorded");
  if (reading.result === "boundary-held" && (reading.basis === "dependency-cruiser" || reading.basis === "archunit")) {
    return stop(report, "tool-report-not-boundary-held", { claimed: "boundary-held" });
  }
  if (!READING_KINDS.has(reading.kind)) return stop(report, "shape-not-recorded");
  switch (reading.kind) {
    case "sources":
      return checkSources(report, reading, catalog);
    case "tidy-directory":
    case "joined-unconfirmed":
    case "path-found":
    case "visual-locator":
    case "capture":
      return checkFixed(report, reading, catalog);
    case "schema-valid-bundle":
      return checkSchemaKind(report, reading);
    default: {
      const unexpected = reading.kind;
      throw new Error(`unexpected reading kind: ${unexpected}`);
    }
  }
}

function embedsMachinePath(label) {
  if (typeof label !== "string") return false;
  if (label.startsWith("/")) return true;
  if (label.includes("/Users/") || label.includes("/home/") || label.includes("\\")) return true;
  return /^[A-Za-z]:/.test(label);
}

function checkScanDraft(report, draft) {
  if (embedsMachinePath(draft.label)) return stop(report, "scan-path-embedded");
  if (!Array.isArray(draft.edges) || draft.edges.length === 0) {
    return stop(report, "reading-shape-mismatch");
  }
  for (const edge of draft.edges) {
    if (!edge || typeof edge !== "object") return stop(report, "reading-shape-mismatch");
    if (edge.typeOnly === true || edge.reason === "type-only") {
      return stop(report, "type-only-not-edge", { from: edge.from, to: edge.to });
    }
    if (edge.package === true || edge.external === true) {
      return stop(report, "package-not-link", { from: edge.from, to: edge.to });
    }
    if (edge.confirm === true) return stop(report, "confirmation-refused", { claimed: "confirmed" });
    if (edge.confirmation?.state === "confirmed" || edge.inferred !== true || edge.type !== "dependsOn") {
      return stop(report, "scan-confirmed", { from: edge.from, to: edge.to });
    }
    push(report, {
      name: "depends-on-unconfirmed",
      from: edge.from,
      to: edge.to,
      type: "dependsOn",
    });
  }
  return report;
}

function checkImport(report, artifact) {
  if (!PROVIDERS.has(artifact.provider)) return stop(report, "shape-not-recorded");
  if (artifact.executed === true || artifact.textRole === "script" || artifact.textRole === "instruction") {
    return stop(report, "html-not-executed", { executed: false });
  }
  const mappingConfirmation = artifact.mapping && artifact.mapping.confirmation;
  if (artifact.confirmation === "confirmed" || mappingConfirmation === "confirmed") {
    return stop(report, "import-not-confirmation", { claimed: "confirmed" });
  }
  const records = Array.isArray(artifact.records) ? artifact.records : [];
  for (const record of records) {
    if (!record || !RECORD_KINDS.has(record.kind)) return stop(report, "reading-shape-mismatch");
  }
  push(report, {
    name: "import-text-is-data",
    provider: artifact.provider,
    executed: false,
    records: records.length,
  });
  return report;
}

function checkCandidateMap(report, artifact, catalog) {
  const ids = catalog.reviews.objects.map(object => object.id);
  const same = artifact.negativeCases?.sameLabel;
  const mappings = artifact.mappings;
  if (!Array.isArray(same) || !mappings || typeof mappings !== "object") {
    return stop(report, "reviews-collapsed");
  }
  const sameSorted = [...same].sort((left, right) => left.localeCompare(right));
  const keySorted = Object.keys(mappings).sort((left, right) => left.localeCompare(right));
  const expected = [...ids].sort((left, right) => left.localeCompare(right));
  if (!deepEqual(sameSorted, expected) || !deepEqual(keySorted, expected)) {
    return stop(report, "reviews-collapsed");
  }
  const targets = expected.map(id => mappings[id]);
  if (new Set(targets).size !== expected.length) return stop(report, "reviews-collapsed");
  for (const object of catalog.reviews.objects) {
    if (typeof mappings[object.id] !== "string" || !mappings[object.id].includes(object.symbol)) {
      return stop(report, "symbol-not-recorded", { objectId: object.id });
    }
  }
  if (artifact.confirmation === "confirmed") {
    return stop(report, "confirmation-refused", { claimed: "confirmed" });
  }
  push(report, {
    name: "two-reviews",
    objects: expected,
    symbols: expected.map(id => catalog.reviews.objects.find(object => object.id === id).symbol),
    confirmation: "unconfirmed",
  });
  return report;
}

function checkSidecar(report, artifact) {
  if (artifact.confirmation === "confirmed") {
    return stop(report, "import-not-confirmation", { claimed: "confirmed" });
  }
  push(report, { name: "sidecar-unconfirmed" });
  return report;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textsFor(version, id) {
  const nodes = Array.isArray(version.nodes) ? version.nodes : [];
  const byId = new Map(nodes.filter(node => node && node.id).map(node => [node.id, node]));
  const chunks = [];
  const collect = node => {
    if (!node) return;
    if (typeof node.source === "string") chunks.push(node.source);
    for (const link of Array.isArray(node.codeLinks) ? node.codeLinks : []) {
      if (link && typeof link.symbol === "string") chunks.push(link.symbol);
      if (link && typeof link.path === "string") chunks.push(link.path);
    }
  };
  collect(byId.get(id));
  for (const edge of Array.isArray(version.edges) ? version.edges : []) {
    if (edge && edge.from === id && edge.type === "calls") collect(byId.get(edge.to));
  }
  return chunks;
}

function hasSymbol(chunks, symbol) {
  const pattern = new RegExp(`\\b${escapeRegExp(symbol)}\\b`);
  return chunks.some(chunk => pattern.test(chunk));
}

function hotspotList(version) {
  const capture = version.capture;
  if (!capture || typeof capture !== "object" || !Array.isArray(capture.hotspots)) return [];
  return capture.hotspots.filter(entry => entry && typeof entry === "object").map(entry => ({
    nodeId: entry.nodeId,
    x: entry.x,
    y: entry.y,
    width: entry.width,
    height: entry.height,
  }));
}

function containsPoint(hotspot, point) {
  return Number.isInteger(hotspot.x)
    && Number.isInteger(hotspot.y)
    && Number.isInteger(hotspot.width)
    && Number.isInteger(hotspot.height)
    && Number.isInteger(point.x)
    && Number.isInteger(point.y)
    && point.x >= hotspot.x
    && point.x < hotspot.x + hotspot.width
    && point.y >= hotspot.y
    && point.y < hotspot.y + hotspot.height;
}

function hotspotsAt(hotspots, point) {
  const hits = [];
  for (const hotspot of hotspots) {
    if (typeof hotspot.nodeId !== "string" || !containsPoint(hotspot, point)) continue;
    if (!hits.includes(hotspot.nodeId)) hits.push(hotspot.nodeId);
  }
  return hits;
}

function explicitChoice(artifact, version, ids) {
  const choice = version.reviewerChoice ?? artifact.reviewerChoice ?? null;
  return typeof choice === "string" && ids.includes(choice) ? choice : null;
}

function recordedSelection(version) {
  if (typeof version.selected === "string") return version.selected;
  if (version.capture && typeof version.capture.selected === "string") return version.capture.selected;
  if (version.overlap && typeof version.overlap.selected === "string") return version.overlap.selected;
  return null;
}

function checkReviews(report, artifact, version, catalog) {
  const nodes = Array.isArray(version.nodes) ? version.nodes : [];
  const labeled = nodes.filter(node => node && node.label === catalog.reviews.label);
  if (labeled.length === 0) return null;
  const ids = catalog.reviews.objects.map(object => object.id);
  const present = new Set(nodes.map(node => node && node.id));
  const expected = [...ids].sort((left, right) => left.localeCompare(right));
  if (labeled.length !== ids.length || ids.some(id => !present.has(id))) {
    return stop(report, "reviews-collapsed");
  }
  for (const object of catalog.reviews.objects) {
    if (!hasSymbol(textsFor(version, object.id), object.symbol)) {
      return stop(report, "symbol-not-recorded", { objectId: object.id });
    }
  }
  const choice = explicitChoice(artifact, version, ids);
  const selected = recordedSelection(version);
  if (selected != null && selected !== choice) {
    return stop(report, "reviews-collapsed", { claimed: selected });
  }
  const hotspots = hotspotList(version);
  if (hotspots.length > 0) {
    const hits = hotspotsAt(hotspots, catalog.witnessPoint).sort((left, right) => left.localeCompare(right));
    if (!deepEqual(hits, expected)) return stop(report, "overlap-not-recorded");
  } else {
    const candidates = Array.isArray(version.overlap?.candidates)
      ? [...version.overlap.candidates].sort((left, right) => left.localeCompare(right))
      : null;
    if (!candidates || !deepEqual(candidates, expected)) return stop(report, "overlap-not-recorded");
  }
  push(report, {
    name: "two-reviews",
    objects: expected,
    symbols: expected.map(id => catalog.reviews.objects.find(object => object.id === id).symbol),
    overlapCandidates: expected,
    selected: choice,
    confirmation: "unconfirmed",
  });
  if (choice) push(report, { name: "reviewer-choice-recorded", objectId: choice });
  return null;
}

function rectangleSpelling(locator) {
  return `${locator.x},${locator.y},${locator.width},${locator.height}`;
}

function repeatsLocator(link, locator) {
  if (!link || typeof link.path !== "string" || typeof link.symbol !== "string") return false;
  const rectangle = rectangleSpelling(locator);
  return link.path === locator.nodeId
    || link.symbol === locator.nodeId
    || link.path === rectangle
    || link.symbol === rectangle;
}

function checkVisual(report, version, objectId) {
  const byNode = new Map();
  for (const hotspot of hotspotList(version)) {
    if (typeof hotspot.nodeId === "string" && !byNode.has(hotspot.nodeId)) byNode.set(hotspot.nodeId, hotspot);
  }
  const nodes = (Array.isArray(version.nodes) ? version.nodes : []).filter(node => {
    if (!node || typeof node.id !== "string") return false;
    return objectId == null || node.id === objectId;
  });
  if (objectId != null && nodes.length === 0) return stop(report, "shape-not-recorded", { objectId });
  for (const node of nodes) {
    const hotspot = byNode.get(node.id);
    const links = Array.isArray(node.codeLinks) ? node.codeLinks : [];
    if (!hotspot) {
      push(report, { name: "no-visual-locator", objectId: node.id, snapshotId: version.id });
      continue;
    }
    const locator = {
      nodeId: hotspot.nodeId,
      x: hotspot.x,
      y: hotspot.y,
      width: hotspot.width,
      height: hotspot.height,
    };
    if (![locator.x, locator.y, locator.width, locator.height].every(Number.isInteger)) {
      return stop(report, "check-unshaped", { objectId: node.id });
    }
    if (links.some(link => repeatsLocator(link, locator))) {
      const kept = links
        .filter(link => !repeatsLocator(link, locator))
        .map(link => ({ path: link.path, symbol: link.symbol }));
      const result = {
        name: "locator-not-code-link",
        objectId: node.id,
        snapshotId: version.id,
        locator,
      };
      if (kept.length > 0) result.codeLinks = kept;
      push(report, result);
      continue;
    }
    push(report, { name: "visual-locator", objectId: node.id, snapshotId: version.id, locator });
  }
  return null;
}

function absenceOf(node) {
  if (!Object.prototype.hasOwnProperty.call(node, "check")) {
    return { name: "No check recorded" };
  }
  const check = node.check;
  if (!check || typeof check !== "object" || Array.isArray(check)) return { name: "check-unshaped" };
  if (typeof check.method !== "string" || check.method.trim() === "" || typeof check.expected !== "string") {
    return { name: "check-unshaped" };
  }
  if (!Object.prototype.hasOwnProperty.call(check, "observed") || typeof check.observed !== "string" || check.observed.trim() === "") {
    return { name: "Not run" };
  }
  return {
    name: "check-recorded",
    method: check.method,
    expected: check.expected,
    observed: check.observed,
  };
}

function checkEvidence(report, version, objectId) {
  const nodes = (Array.isArray(version.nodes) ? version.nodes : []).filter(node => {
    if (!node || node.kind !== "evidence") return false;
    return objectId == null || node.id === objectId;
  });
  for (const node of nodes) {
    const derived = absenceOf(node);
    if (derived.name === "check-unshaped") {
      return stop(report, "check-unshaped", { objectId: node.id, snapshotId: version.id });
    }
    push(report, { ...derived, objectId: node.id, snapshotId: version.id });
    if (typeof node.absenceLabel === "string" && node.absenceLabel !== derived.name) {
      return stop(report, "absence-swapped", { claimed: node.absenceLabel, objectId: node.id });
    }
  }
  return null;
}

function classifyEdge(edge) {
  const state = edge.confirmation && typeof edge.confirmation === "object" ? edge.confirmation.state : null;
  if (edge.confirm === true) return { stop: "confirmation-refused", claimed: "confirmed" };
  if (edge.typeOnly === true || edge.reason === "type-only") return { stop: "type-only-not-edge" };
  if (edge.package === true || edge.external === true) return { stop: "package-not-link" };
  if (state === "confirmed") {
    return { name: "confirmation-recorded", recordedState: "confirmed", source: "artifact" };
  }
  const unconfirmed = edge.inferred === true || state === "unresolved" || state === "stale";
  if (edge.type === "dependsOn" && unconfirmed) return { name: "depends-on-unconfirmed" };
  if (edge.type === "dependsOn" && !unconfirmed) return { name: "depends-on-declared" };
  if (unconfirmed) return { name: "edge-unconfirmed" };
  return null;
}

function checkEdges(report, version) {
  for (const edge of Array.isArray(version.edges) ? version.edges : []) {
    if (!edge || typeof edge !== "object") continue;
    const classified = classifyEdge(edge);
    if (!classified) continue;
    if (classified.stop) {
      const extra = { from: edge.from, to: edge.to };
      if (classified.claimed) extra.claimed = classified.claimed;
      return stop(report, classified.stop, extra);
    }
    const result = {
      name: classified.name,
      snapshotId: version.id,
      from: edge.from,
      to: edge.to,
      type: edge.type,
    };
    if (classified.recordedState) {
      result.recordedState = classified.recordedState;
      result.source = classified.source;
    }
    push(report, result);
  }
  return null;
}

function isAssembly(version, catalog) {
  if (!version || version.id !== catalog.assemblySnapshotId) return false;
  if (typeof version.previewMode === "string" && version.previewMode !== "assembly-demo") return false;
  const ids = new Set((Array.isArray(version.nodes) ? version.nodes : []).map(node => node && node.id));
  return catalog.assemblyNodeIds.every(id => ids.has(id));
}

function checkAssembly(report, artifact, version, catalog) {
  if (!isAssembly(version, catalog)) return null;
  push(report, { name: "assembly-demo", snapshotId: version.id });
  if (
    artifact.reviewRun === true
    || artifact.ran === "review-project"
    || version.reviewRun === true
    || version.ran === "review-project"
  ) {
    return stop(report, "drive-not-review-run");
  }
  return null;
}

function structureClaim(artifact, version) {
  if (artifact.structure && typeof artifact.structure.result === "string") return artifact.structure.result;
  if (typeof version.structureResult === "string") return version.structureResult;
  if (
    artifact.result === "structure-restored"
    || artifact.result === "structure-partial"
    || artifact.result === "structure-not-restored"
  ) {
    return artifact.result;
  }
  return null;
}

function checkStructure(report, artifact, version) {
  if (!version.capture || typeof version.capture !== "object") return null;
  const claim = structureClaim(artifact, version);
  push(report, {
    name: "structure-not-restored",
    snapshotId: version.id,
    modules: [],
    edges: [],
  });
  if (claim != null && claim !== "structure-not-restored") {
    return halt(report, "structure-not-restored", { claimed: claim });
  }
  return null;
}

function checkVersion(report, artifact, version, catalog, objectId) {
  if (!version || typeof version !== "object") return null;
  const reviews = checkReviews(report, artifact, version, catalog);
  if (reviews) return reviews;
  const evidence = checkEvidence(report, version, objectId);
  if (evidence) return evidence;
  const edges = checkEdges(report, version);
  if (edges) return edges;
  const visual = checkVisual(report, version, objectId);
  if (visual) return visual;
  const assembly = checkAssembly(report, artifact, version, catalog);
  if (assembly) return assembly;
  return checkStructure(report, artifact, version);
}

function checkBundle(report, artifact, catalog, options) {
  const schema = schemaOf(artifact.schemaVersion);
  if (schema.name === "schema-rejected") return stop(report, "schema-rejected");
  push(report, schema);
  if (artifact.result === "boundary-held") {
    return stop(report, "tool-report-not-boundary-held", { claimed: "boundary-held" });
  }
  let versions = artifact.versions;
  if (options.snapshotId) {
    versions = versions.filter(version => version && version.id === options.snapshotId);
    if (versions.length === 0) return stop(report, "shape-not-recorded");
  }
  for (const version of versions) {
    const outcome = checkVersion(report, artifact, version, catalog, options.objectId ?? null);
    if (outcome) return outcome;
  }
  return report;
}

export function checkExampleArtifact(artifact, catalog, artifactPath = "", options = {}) {
  const report = blank(artifactPath);
  if (!artifact || typeof artifact !== "object" || Array.isArray(artifact)) {
    return stop(report, "shape-not-recorded");
  }
  if (artifact.confirm === true || artifact.confirmEdges === true) {
    return stop(report, "confirmation-refused", { claimed: "confirmed" });
  }
  if (artifact.reading && typeof artifact.reading === "object") {
    return checkReading(report, artifact.reading, catalog);
  }
  if (artifact.scanDraft && typeof artifact.scanDraft === "object") {
    return checkScanDraft(report, artifact.scanDraft);
  }
  if (Array.isArray(artifact.versions)) return checkBundle(report, artifact, catalog, options);
  if (typeof artifact.provider === "string") return checkImport(report, artifact);
  if (artifact.mappings && artifact.negativeCases) return checkCandidateMap(report, artifact, catalog);
  if (artifact.map && typeof artifact.map === "object") return checkSidecar(report, artifact);
  if (typeof artifact.kind === "string") return checkReading(report, artifact, catalog);
  return stop(report, "shape-not-recorded");
}

export function importBytesReport(provider, example, artifactPath) {
  const report = blank(artifactPath);
  push(report, {
    name: "import-text-is-data",
    provider,
    example,
    executed: false,
  });
  return report;
}

export function pathRefusal(name, artifactPath, extra) {
  const report = blank(artifactPath);
  return stop(report, name, extra);
}

export function exitCode(report) {
  if (report.stopped == null) return 0;
  if (UNCHECKED.has(report.stopped)) return 2;
  return 1;
}
