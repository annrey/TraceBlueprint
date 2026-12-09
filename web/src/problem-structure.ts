// A problem-side capture is a frame and locators. This read answers
// whether that frame restored a project tree. The 3D map draws logic
// that was selected or recorded; it is a different question, and this
// read does not add modules to that map.

export type StructureEdge = { from: string; to: string; type: string };

export type StructureRead =
  | { result: 'structure-restored'; modules: readonly string[]; edges: readonly StructureEdge[] }
  | { result: 'structure-partial'; present: readonly string[]; missing: readonly string[]; edges: readonly StructureEdge[] }
  | { result: 'structure-not-restored'; modules: readonly []; edges: readonly [] };

export type ProblemGraph = {
  nodes: readonly { id: string; label?: string; kind?: string }[];
  edges: readonly { from: string; to: string; type: string; inferred?: boolean }[];
};

type EdgeTag = 'extracted' | 'inferred' | 'ambiguous';

function notRestored(): StructureRead {
  return { result: 'structure-not-restored', modules: [], edges: [] };
}

function locators(capture: unknown): string[] {
  if (!capture || typeof capture !== 'object' || Array.isArray(capture)) return [];
  const hotspots = (capture as { hotspots?: unknown }).hotspots;
  if (!Array.isArray(hotspots)) return [];
  const ids: string[] = [];
  for (const entry of hotspots) {
    if (!entry || typeof entry !== 'object') continue;
    const nodeId = (entry as { nodeId?: unknown }).nodeId;
    if (typeof nodeId === 'string' && nodeId.trim() !== '') ids.push(nodeId);
  }
  return ids;
}

// A hotspot id is a place on the frame. The raster is not decoded, so a
// path hidden in the pixels is not a module either.
function modulesNamedByCapture(capture: unknown): readonly string[] {
  return locators(capture).filter(locator => captureNamesModule(locator));
}

function captureNamesModule(_locator: string): boolean {
  return false;
}

function problemEdgeTag(edge: { inferred?: boolean }): EdgeTag {
  if (edge.inferred === true) return 'inferred';
  // Removing the inferred flag leaves a plausible declared edge.
  // The capture did not extract it.
  return 'ambiguous';
}

function isExtracted(tag: EdgeTag): boolean {
  switch (tag) {
    case 'extracted':
      return true;
    case 'inferred':
    case 'ambiguous':
      return false;
    default: {
      const unexpected: never = tag;
      return unexpected;
    }
  }
}

function moduleIds(nodes: readonly { id: string; kind?: string }[]): string[] {
  return nodes
    .filter(node => node.kind === 'component' || node.kind === 'service' || node.id.startsWith('module:'))
    .map(node => node.id);
}

// A joined graph is structure only when every module and edge was named
// by the capture. An extra module, or an edge the capture did not extract,
// is a different tree.
function graphAddsStructure(graph: ProblemGraph | undefined, extracted: readonly string[]): boolean {
  const ids = moduleIds(graph?.nodes ?? []);
  if (ids.some(id => !extracted.includes(id))) return true;
  return (graph?.edges ?? []).some(edge => !isExtracted(problemEdgeTag(edge)));
}

export function readProblemStructure(capture: unknown, graph?: ProblemGraph): StructureRead {
  const extracted = modulesNamedByCapture(capture);
  const captureEdges: StructureEdge[] = [];
  // The joined graph is judged first. An extra module or an edge the
  // capture did not extract is not the tree, even when the edge looks declared.
  if (graphAddsStructure(graph, extracted) || extracted.length === 0) return notRestored();

  const present = extracted.filter(id => (graph?.nodes ?? []).some(node => node.id === id));
  const missing = extracted.filter(id => !present.includes(id));
  if (present.length > 0 && missing.length > 0) {
    return { result: 'structure-partial', present, missing, edges: captureEdges };
  }
  if (present.length > 0 && missing.length === 0 && captureEdges.length > 0) {
    return { result: 'structure-restored', modules: present, edges: captureEdges };
  }
  return notRestored();
}
