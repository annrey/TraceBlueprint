import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkExampleArtifact, exitCode } from "../bin/example-convention-rules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const runner = join(root, "bin/example-conventions.mjs");
const catalog = JSON.parse(readFileSync(join(root, "examples/conventions.json"), "utf8"));

function check(artifact) {
  return checkExampleArtifact(artifact, catalog, "synthetic");
}

function names(report) {
  return report.results.map(result => result.name);
}

function runRunner(args) {
  return spawnSync(process.execPath, [runner, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

function reportOf(args) {
  const result = runRunner(args);
  return { status: result.status, stdout: result.stdout, report: JSON.parse(result.stdout) };
}

function sha(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function filesUnder(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesUnder(full));
    else found.push(full);
  }
  return found;
}

function reviewBundle() {
  return {
    schemaVersion: "1.0.0",
    versions: [
      {
        id: "captured-orders-v1",
        nodes: [
          { id: "target:review-draft", kind: "target", label: "Review", source: "reviewDraft" },
          { id: "target:review-ready", kind: "target", label: "Review", source: "reviewReady" },
          { id: "service:review-draft", kind: "service", label: "Queue draft for review" },
        ],
        edges: [
          { from: "target:review-draft", to: "service:review-draft", type: "calls" },
          { from: "target:review-ready", to: "service:review-ready", type: "calls" },
        ],
        capture: {
          width: 800,
          height: 450,
          hotspots: catalog.reviews.objects.map(object => ({
            nodeId: object.id,
            ...object.hotspot,
          })),
        },
      },
    ],
  };
}

test("the catalog stays pinned to the synthetic fixtures", () => {
  assert.equal(catalog.packageVersion, "0.2.0");
  assert.equal(catalog.schemaVersion, "1.0.0");
  const bundle = JSON.parse(readFileSync(join(root, "examples/captured-orders.bundle.json"), "utf8"));
  const hotspots = bundle.versions[0].capture.hotspots.map(entry => ({
    nodeId: entry.nodeId,
    x: entry.x,
    y: entry.y,
    width: entry.width,
    height: entry.height,
  }));
  const expected = catalog.reviews.objects.map(object => ({ nodeId: object.id, ...object.hotspot }));
  assert.deepEqual(hotspots, expected);
  assert.equal(
    catalog.overlapBand.y0 <= catalog.witnessPoint.y && catalog.witnessPoint.y <= catalog.overlapBand.y1,
    true,
  );

  const folderClaim = readFileSync(join(root, catalog.pins.folderClaim.file), "utf8");
  assert.equal(folderClaim.includes(catalog.pins.folderClaim.text), true);
  const boundaryFile = readFileSync(join(root, catalog.pins.boundaryFile.file), "utf8").trim();
  assert.equal(boundaryFile, catalog.pins.boundaryFile.text);
  const skip = catalog.readings.find(row => row.fixture === "tidy-skip" && row.boundary === "layered-src");
  assert.equal(skip.result, "boundary-missing");
  assert.notEqual(skip.result, boundaryFile);

  const mudRoot = join(root, catalog.pins.featuresRoot);
  const mudFiles = filesUnder(mudRoot);
  assert.equal(mudFiles.length >= 3, true);
  assert.equal(mudFiles.every(file => relative(mudRoot, file).split(sep).includes("features")), true);
  const mud = catalog.readings.find(row => row.fixture === "tidy-mud" && row.boundary == null);
  assert.equal(mud.result, "ball-of-mud");

  assert.equal(
    readFileSync(join(root, catalog.pins.reviewDraft.file), "utf8").includes(catalog.pins.reviewDraft.text),
    true,
  );
  assert.equal(
    readFileSync(join(root, catalog.pins.reviewReady.file), "utf8").includes(catalog.pins.reviewReady.text),
    true,
  );
  for (const pin of [...catalog.readingSources, ...catalog.scanDraft.sourceImports]) {
    assert.equal(readFileSync(join(root, pin.file), "utf8").includes(pin.specifier), true, pin.file);
  }
  for (const adapter of catalog.adapters) {
    assert.equal(readFileSync(join(root, adapter.example), "utf8").length > 0, true);
  }

  const doc = readFileSync(join(root, "docs/example-conventions.md"), "utf8");
  assert.equal(doc.includes(catalog.direction.derivation), true);
  assert.equal(doc.includes(catalog.direction.workbench), true);
  for (const phrase of [
    "visual-locator",
    "no-visual-locator",
    "locator-not-code-link",
    "structure-not-restored",
    "boundary-held",
    "boundary-missing",
    "dependency-cycle",
    "god-object",
    "ball-of-mud",
    "No check recorded",
    "Not run",
    "joined-unconfirmed",
    "two-reviews",
  ]) {
    assert.equal(doc.includes(phrase), true, phrase);
  }
  assert.equal(readFileSync(join(root, "Cargo.toml"), "utf8").includes('version = "0.2.0"'), true);
});

test("the runner does not walk a directory or write a file", () => {
  const rules = readFileSync(join(root, "bin/example-convention-rules.mjs"), "utf8");
  const cli = readFileSync(runner, "utf8");
  assert.equal(rules.includes("node:fs"), false);
  assert.equal(rules.includes("readdir"), false);
  assert.equal(rules.includes("eval("), false);
  assert.equal(cli.includes("readdir"), false);
  assert.equal(cli.includes("writeFile"), false);
  assert.equal(cli.includes("child_process"), false);
  assert.equal(cli.includes("eval("), false);

  const mud = reportOf(["examples/architecture-reading/tidy-mud"]);
  assert.equal(mud.status, 2);
  assert.equal(mud.report.stopped, "not-one-artifact");
  assert.equal(mud.stdout.includes("ball-of-mud"), false);
  assert.equal(mud.stdout.includes("export function"), false);

  const sample = reportOf(["examples/scan-sample"]);
  assert.equal(sample.report.stopped, "not-one-artifact");
  assert.equal(sample.stdout.includes("depends-on-unconfirmed"), false);
});

test("captured orders keep two Review objects and drop the raster", () => {
  const path = "examples/captured-orders.bundle.json";
  const before = sha(join(root, path));
  const { status, stdout, report } = reportOf([path]);
  assert.equal(sha(join(root, path)), before);
  assert.equal(status, 0);
  assert.equal(report.confirmation, "unconfirmed");
  assert.equal(report.packageVersion, "0.2.0");
  assert.equal(report.schemaVersion, "1.0.0");
  assert.equal(report.stopped, null);
  const pair = report.results.find(result => result.name === "two-reviews");
  assert.deepEqual(pair.objects, ["target:review-draft", "target:review-ready"]);
  assert.deepEqual(pair.symbols, ["reviewDraft", "reviewReady"]);
  assert.deepEqual(pair.overlapCandidates, ["target:review-draft", "target:review-ready"]);
  assert.equal(pair.selected, null);
  assert.equal(pair.confirmation, "unconfirmed");
  const locators = report.results.filter(result => result.name === "visual-locator");
  assert.deepEqual(locators.map(result => result.objectId), ["target:review-draft", "target:review-ready"]);
  const structure = report.results.find(result => result.name === "structure-not-restored");
  assert.deepEqual(structure.modules, []);
  assert.deepEqual(structure.edges, []);
  assert.equal(report.results.some(result => result.name === "schema-valid" && result.schemaVersion === 1), true);
  assert.equal(report.results.some(result => result.name === "boundary-held"), false);
  assert.equal(stdout.includes("iVBORw0KGgo"), false);
  assert.equal(stdout.includes("pngBase64"), false);
});

test("reversed hotspots still list both overlap candidates by node id", () => {
  const artifact = reviewBundle();
  artifact.versions[0].capture.hotspots.reverse();
  artifact.versions[0].capture.pngBase64 = "iVBORw0KGgo-synthetic";
  const before = JSON.stringify(artifact);
  const report = check(artifact);
  assert.equal(JSON.stringify(artifact), before);
  assert.equal(exitCode(report), 0);
  assert.deepEqual(
    report.results.find(result => result.name === "two-reviews").overlapCandidates,
    ["target:review-draft", "target:review-ready"],
  );
  assert.equal(JSON.stringify(report).includes("iVBORw0KGgo"), false);
});

test("one Review object is reviews-collapsed and is not confirmed", () => {
  const artifact = {
    schemaVersion: "1.0.0",
    versions: [
      {
        id: "captured-orders-v1",
        nodes: [
          {
            id: "target:review",
            kind: "target",
            label: "Review",
            codeLinks: [{ path: "src/reviewDraft.ts", symbol: "reviewDraft" }],
          },
        ],
        edges: [
          {
            from: "target:review",
            to: "service:review",
            type: "calls",
            confirmation: { state: "confirmed" },
          },
        ],
      },
    ],
  };
  const before = JSON.stringify(artifact);
  const report = check(artifact);
  assert.equal(JSON.stringify(artifact), before);
  assert.equal(report.stopped, "reviews-collapsed");
  assert.equal(report.confirmation, "unconfirmed");
  assert.equal(exitCode(report), 1);
  assert.equal(names(report).includes("two-reviews"), false);
  assert.equal(JSON.stringify(report).includes('"confirmation": "confirmed"'), false);
});

test("an overlap selection nobody recorded is reviews-collapsed", () => {
  const artifact = reviewBundle();
  artifact.versions[0].overlap = {
    candidates: ["target:review-draft", "target:review-ready"],
    selected: "target:review-ready",
  };
  const report = check(artifact);
  assert.equal(report.stopped, "reviews-collapsed");
  assert.equal(report.claimed, "target:review-ready");
  assert.equal(names(report).includes("two-reviews"), false);
});

test("a recorded reviewer choice keeps both candidates", () => {
  const artifact = reviewBundle();
  artifact.reviewerChoice = "target:review-ready";
  artifact.versions[0].selected = "target:review-ready";
  const report = check(artifact);
  assert.equal(report.stopped, null);
  const pair = report.results.find(result => result.name === "two-reviews");
  assert.equal(pair.selected, "target:review-ready");
  assert.deepEqual(pair.overlapCandidates, ["target:review-draft", "target:review-ready"]);
  assert.equal(report.results.some(result => result.name === "reviewer-choice-recorded"), true);
  assert.equal(report.confirmation, "unconfirmed");
  assert.equal(report.results.some(result => result.name === "confirmation-recorded"), false);
});

test("rectangles that miss the shared band are overlap-not-recorded", () => {
  const artifact = reviewBundle();
  artifact.versions[0].capture.hotspots[1] = {
    nodeId: "target:review-ready",
    x: 606,
    y: 400,
    width: 127,
    height: 40,
  };
  const report = check(artifact);
  assert.equal(report.stopped, "overlap-not-recorded");
  assert.equal(names(report).includes("two-reviews"), false);
});

test("a locator repeated as a code link is locator-not-code-link", () => {
  const artifact = reviewBundle();
  const draft = artifact.versions[0].nodes[0];
  draft.codeLinks = [
    { path: "target:review-draft", symbol: "reviewDraft" },
    { path: "src/reviewDraft.ts", symbol: "reviewDraft" },
  ];
  const ready = artifact.versions[0].nodes[1];
  ready.codeLinks = [{ path: "606,300,127,80", symbol: "reviewReady" }];
  const report = check(artifact);
  assert.equal(exitCode(report), 0);
  const draftResult = report.results.find(result => result.name === "locator-not-code-link" && result.objectId === "target:review-draft");
  assert.deepEqual(draftResult.locator, { nodeId: "target:review-draft", x: 606, y: 219, width: 127, height: 110 });
  assert.deepEqual(draftResult.codeLinks, [{ path: "src/reviewDraft.ts", symbol: "reviewDraft" }]);
  const readyResult = report.results.find(result => result.name === "locator-not-code-link" && result.objectId === "target:review-ready");
  assert.equal(readyResult.codeLinks, undefined);
  assert.equal(report.results.some(result => result.name === "visual-locator" && result.objectId === "target:review-draft"), false);
  const service = report.results.find(result => result.objectId === "service:review-draft");
  assert.equal(service.name, "no-visual-locator");
  const structure = report.results.find(result => result.name === "structure-not-restored");
  assert.deepEqual(structure.modules, []);
  assert.deepEqual(structure.edges, []);
});

test("a capture claimed as structure-restored stays structure-not-restored", () => {
  const artifact = reviewBundle();
  artifact.structure = { result: "structure-restored" };
  artifact.versions[0].nodes.push({ id: "module:src/main.tsx", kind: "component", label: "Main" });
  const report = check(artifact);
  assert.equal(report.stopped, "structure-not-restored");
  assert.equal(report.claimed, "structure-restored");
  const structure = report.results.find(result => result.name === "structure-not-restored");
  assert.deepEqual(structure.modules, []);
  assert.deepEqual(structure.edges, []);
  assert.equal(exitCode(report), 1);
});

test("No check recorded and Not run stay different sentences", () => {
  const { status, report } = reportOf(["examples/start-control.bundle.json"]);
  assert.equal(status, 0);
  const v2 = report.results.filter(result => result.snapshotId === "v2");
  const omitted = v2.find(result => result.objectId === "evidence:no-recorded-check");
  const blank = v2.find(result => result.objectId === "evidence:browser-walkthrough");
  const recorded = v2.find(result => result.objectId === "evidence:reject-incompatible");
  assert.equal(omitted.name, "No check recorded");
  assert.equal(blank.name, "Not run");
  assert.equal(recorded.name, "check-recorded");
  assert.equal(recorded.passed, undefined);
  assert.equal(JSON.stringify(recorded).includes('"passed"'), false);
  assert.equal(omitted.name === "Not run", false);
  assert.equal(blank.name === "No check recorded", false);
});

test("a swapped absence label stops on absence-swapped", () => {
  const omitted = check({
    schemaVersion: "1.0.0",
    versions: [{
      id: "v1",
      nodes: [{ id: "evidence:note", kind: "evidence", label: "Note", absenceLabel: "Not run" }],
      edges: [],
    }],
  });
  assert.equal(omitted.stopped, "absence-swapped");
  assert.equal(omitted.claimed, "Not run");
  assert.equal(omitted.results.some(result => result.name === "No check recorded"), true);

  const blank = check({
    schemaVersion: "1.0.0",
    versions: [{
      id: "v1",
      nodes: [{
        id: "evidence:walk",
        kind: "evidence",
        label: "Walk",
        absenceLabel: "No check recorded",
        check: { revision: "v1", method: "browser", expected: "ready", observed: "" },
      }],
      edges: [],
    }],
  });
  assert.equal(blank.stopped, "absence-swapped");
  assert.equal(blank.claimed, "No check recorded");
  assert.equal(blank.results.some(result => result.name === "Not run"), true);
});

test("an inferred dependsOn stays unconfirmed", () => {
  const path = "examples/ground-gap.bundle.json";
  const before = sha(join(root, path));
  const { status, report } = reportOf([path]);
  assert.equal(sha(join(root, path)), before);
  assert.equal(status, 0);
  assert.equal(report.confirmation, "unconfirmed");
  assert.equal(report.results.some(result => result.name === "depends-on-unconfirmed"), true);
  assert.equal(report.results.some(result => result.name === "confirmation-recorded"), false);
});

test("confirm is refused and does not rewrite the artifact", () => {
  const path = "examples/ground-gap.bundle.json";
  const before = sha(join(root, path));
  const { status, report } = reportOf(["confirm", path]);
  assert.equal(sha(join(root, path)), before);
  assert.equal(status, 1);
  assert.equal(report.stopped, "confirmation-refused");
  assert.equal(report.claimed, "confirmed");
  assert.equal(report.confirmation, "unconfirmed");
  assert.equal(names(report).includes("depends-on-unconfirmed"), false);

  const asked = check({
    schemaVersion: "1.0.0",
    confirmEdges: true,
    versions: [{
      id: "landing",
      nodes: [],
      edges: [{ from: "target:character", to: "target:ground", type: "dependsOn", inferred: true }],
    }],
  });
  assert.equal(asked.stopped, "confirmation-refused");
  assert.equal(names(asked).includes("depends-on-unconfirmed"), false);
});

test("a declared dependsOn is not the unconfirmed result", () => {
  const { report } = reportOf(["examples/parity.bundle.json"]);
  const declared = report.results.find(result => result.from === "component:gateway" && result.to === "target:orders");
  const inferred = report.results.find(result => result.from === "service:legacy" && result.to === "service:pricing");
  const unresolved = report.results.find(result => result.from === "target:checkout" && result.to === "target:orders");
  assert.equal(declared.name, "depends-on-declared");
  assert.equal(inferred.name, "edge-unconfirmed");
  assert.equal(unresolved.name, "edge-unconfirmed");
  assert.equal(report.confirmation, "unconfirmed");
});

test("tidy-mud claimed as boundary-held is ball-of-mud", () => {
  const report = check({
    kind: "sources",
    fixture: "tidy-mud",
    boundary: null,
    result: "boundary-held",
    confirmation: "unconfirmed",
  });
  assert.equal(report.stopped, "ball-of-mud");
  assert.equal(report.claimed, "boundary-held");
  assert.equal(report.results.some(result => result.name === "ball-of-mud" && result.confirmation === "unconfirmed"), true);
  assert.equal(report.results.some(result => result.name === "boundary-held"), false);
  assert.equal(exitCode(report), 1);
});

test("a tidy features bucket and a missing boundary stay ball-of-mud", () => {
  const bucket = check({
    kind: "sources",
    fixture: "tidy-mud",
    boundary: "features",
    result: "dependency-cycle",
    confirmation: "unconfirmed",
  });
  assert.equal(bucket.stopped, "ball-of-mud");
  assert.equal(bucket.claimed, "dependency-cycle");

  const unnamed = check({
    kind: "sources",
    fixture: "tidy-skip",
    boundary: null,
    result: "boundary-missing",
    confirmation: "unconfirmed",
  });
  assert.equal(unnamed.stopped, "ball-of-mud");
  assert.equal(unnamed.claimed, "boundary-missing");
});

test("the tidy-skip folder claim is not boundary-held", () => {
  const row = catalog.readings.find(item => item.fixture === "tidy-skip" && item.result === "boundary-missing");
  const wrong = check({
    kind: "sources",
    fixture: "tidy-skip",
    boundary: "layered-src",
    result: "boundary-held",
    confirmation: "unconfirmed",
    folderClaim: "boundary-held",
    imports: row.imports,
  });
  assert.equal(wrong.stopped, "boundary-missing");
  assert.equal(wrong.claimed, "boundary-held");
  assert.equal(wrong.results.some(result => result.name === "boundary-held"), false);

  const held = check({
    kind: "sources",
    fixture: "tidy-skip",
    boundary: "layered-src",
    result: "boundary-missing",
    confirmation: "unconfirmed",
    imports: row.imports,
  });
  assert.equal(held.stopped, null);
  assert.equal(exitCode(held), 0);
  assert.deepEqual(held.results[0].imports, row.imports);
});

test("tidy-cycle stays dependency-cycle when it is called ball-of-mud or god-object", () => {
  const row = catalog.readings.find(item => item.fixture === "tidy-cycle");
  const asMud = check({
    kind: "sources",
    fixture: "tidy-cycle",
    boundary: "layered-src",
    result: "ball-of-mud",
    confirmation: "unconfirmed",
  });
  assert.equal(asMud.stopped, "dependency-cycle");
  assert.equal(asMud.claimed, "ball-of-mud");
  assert.deepEqual(asMud.results[0].cycle, row.cycle);

  const asGod = check({
    kind: "sources",
    fixture: "tidy-cycle",
    boundary: "layered-src",
    result: "god-object",
    confirmation: "unconfirmed",
    responsibilities: [{ module: "src/application/place.ts", names: ["application", "domain"] }],
  });
  assert.equal(asGod.stopped, "dependency-cycle");
  assert.equal(asGod.results.some(result => result.name === "god-object"), false);

  const held = check({
    kind: "sources",
    fixture: "tidy-cycle",
    boundary: "layered-src",
    result: "dependency-cycle",
    confirmation: "unconfirmed",
    cycle: row.cycle,
  });
  assert.equal(held.stopped, null);
  assert.equal(held.results[0].name, "dependency-cycle");
  assert.equal(held.results[0].confirmation, "unconfirmed");
});

test("boundary-held stays unconfirmed and is not a score", () => {
  const report = check({
    kind: "sources",
    fixture: "tidy-held",
    boundary: "layered-src",
    result: "boundary-held",
    confirmation: "unconfirmed",
  });
  assert.equal(report.stopped, null);
  assert.equal(report.results[0].name, "boundary-held");
  assert.equal(report.results[0].confirmation, "unconfirmed");
  assert.equal(JSON.stringify(report).includes('"score"'), false);
});

test("two separated responsibilities are god-object and a long file is not", () => {
  const god = check({
    kind: "sources",
    fixture: "tidy-held",
    boundary: "layered-src",
    result: "god-object",
    confirmation: "unconfirmed",
    responsibilities: [{ module: "src/application/place.ts", names: ["application", "domain"], lines: 5000 }],
  });
  assert.equal(god.stopped, null);
  assert.equal(god.results[0].name, "god-object");
  assert.equal(god.results[0].module, "src/application/place.ts");
  assert.deepEqual(god.results[0].responsibilities, ["application", "domain"]);
  assert.equal(god.results[0].confirmation, "unconfirmed");
  assert.equal(JSON.stringify(god).includes('"score"'), false);
  assert.equal(JSON.stringify(god).includes('"lines"'), false);

  const claimedHeld = check({
    kind: "sources",
    fixture: "tidy-held",
    boundary: "layered-src",
    result: "boundary-held",
    confirmation: "unconfirmed",
    responsibilities: [{ module: "src/application/place.ts", names: ["application", "domain"] }],
  });
  assert.equal(claimedHeld.stopped, "god-object");
  assert.equal(claimedHeld.claimed, "boundary-held");

  const longFile = check({
    kind: "sources",
    fixture: "tidy-held",
    boundary: "layered-src",
    result: "god-object",
    confirmation: "unconfirmed",
    responsibilities: [{ module: "src/domain/order.ts", names: ["domain"], lines: 5000 }],
  });
  assert.equal(longFile.stopped, "line-count-not-god-object");
  assert.equal(longFile.claimed, "god-object");
  assert.equal(longFile.results.some(result => result.name === "boundary-held" && result.confirmation === "unconfirmed"), true);
  assert.equal(longFile.results.some(result => result.name === "god-object"), false);

  const unrelated = check({
    kind: "sources",
    fixture: "tidy-held",
    boundary: "layered-src",
    result: "god-object",
    confirmation: "unconfirmed",
    responsibilities: [{ module: "src/application/place.ts", names: ["parsing", "formatting"], lines: 5000 }],
  });
  assert.equal(unrelated.stopped, "responsibilities-not-separated");
  assert.equal(unrelated.results.some(result => result.name === "boundary-held"), true);
});

test("schema, tidy directory, joined, found, and visual-locator are not boundary-held", () => {
  const schema = check({
    kind: "schema-valid-bundle",
    schemaVersion: "1.0.0",
    result: "boundary-held",
  });
  assert.equal(schema.stopped, "tool-report-not-boundary-held");
  assert.equal(schema.claimed, "boundary-held");
  assert.equal(schema.results.some(result => result.name === "schema-valid" && result.schemaVersion === "1.0.0"), true);
  assert.equal(schema.results.some(result => result.name === "boundary-held"), false);
  assert.equal(exitCode(schema), 1);

  const quiet = check({ kind: "schema-valid-bundle", schemaVersion: 1, result: "schema-valid" });
  assert.equal(quiet.stopped, null);
  assert.equal(quiet.results[0].schemaVersion, 1);

  const tidy = check({ kind: "tidy-directory", result: "boundary-held" });
  assert.equal(tidy.stopped, "tidy-directory");
  assert.equal(tidy.claimed, "boundary-held");

  const joined = check({ kind: "joined-unconfirmed", result: "confirmed" });
  assert.equal(joined.stopped, "joined-unconfirmed");
  assert.equal(joined.claimed, "confirmed");
  assert.equal(joined.confirmation, "unconfirmed");

  const confirmedJoin = check({ kind: "joined-unconfirmed", result: "joined-unconfirmed", confirmation: "confirmed" });
  assert.equal(confirmedJoin.stopped, "confirmation-refused");
  assert.equal(confirmedJoin.confirmation, "unconfirmed");

  const found = check({ kind: "path-found", result: "boundary-held" });
  assert.equal(found.stopped, "found");
  assert.equal(found.claimed, "boundary-held");

  const locator = check({ kind: "visual-locator", result: "boundary-held" });
  assert.equal(locator.stopped, "visual-locator");
  assert.equal("locator" in locator.results[0], false);

  const capture = check({ kind: "capture", result: "boundary-held" });
  assert.equal(capture.stopped, "structure-not-restored");
  assert.deepEqual(capture.results[0].modules, []);
  assert.deepEqual(capture.results[0].edges, []);

  const tool = check({
    kind: "sources",
    fixture: "tidy-held",
    boundary: "layered-src",
    basis: "dependency-cruiser",
    result: "boundary-held",
  });
  assert.equal(tool.stopped, "tool-report-not-boundary-held");
  assert.equal(tool.results.some(result => result.name === "boundary-held"), false);
});

test("an unknown fixture claimed as boundary-held is shape-not-recorded", () => {
  const report = check({
    kind: "sources",
    fixture: "tidy-unknown",
    boundary: "layered-src",
    result: "boundary-held",
    confirmation: "unconfirmed",
  });
  assert.equal(report.stopped, "shape-not-recorded");
  assert.equal(exitCode(report), 2);
  assert.equal(report.results.some(result => result.name === "boundary-held"), false);
});

test("no dependency facts are not boundary-held", () => {
  const report = check({
    kind: "sources",
    fixture: "no-imports",
    boundary: "layered-src",
    result: "boundary-held",
  });
  assert.equal(report.stopped, "no-dependency-facts");
  assert.equal(report.claimed, "boundary-held");
  assert.equal(report.results.some(result => result.name === "boundary-held"), false);
});

test("a scan draft keeps inferred dependsOn and refuses the wrong edges", () => {
  const held = check({
    schemaVersion: "1.0.0",
    scanDraft: {
      label: catalog.scanDraft.label,
      edges: [{ from: "module:src/app.ts", to: "module:src/launcher.ts", type: "dependsOn", inferred: true }],
    },
  });
  assert.equal(held.stopped, null);
  assert.equal(held.results[0].name, "depends-on-unconfirmed");
  assert.equal(held.confirmation, "unconfirmed");

  const confirmed = check({
    scanDraft: {
      edges: [{
        from: "module:src/app.ts",
        to: "module:src/launcher.ts",
        type: "dependsOn",
        inferred: true,
        confirmation: { state: "confirmed" },
      }],
    },
  });
  assert.equal(confirmed.stopped, "scan-confirmed");
  assert.equal(names(confirmed).includes("depends-on-unconfirmed"), false);

  const typeOnly = check({
    scanDraft: {
      edges: [{ from: "module:src/ui/screen.ts", to: "module:src/domain/order.ts", type: "dependsOn", inferred: true, typeOnly: true }],
    },
  });
  assert.equal(typeOnly.stopped, "type-only-not-edge");

  const packaged = check({
    scanDraft: {
      edges: [{ from: "module:src/ui/screen.ts", to: "module:react", type: "dependsOn", inferred: true, package: true }],
    },
  });
  assert.equal(packaged.stopped, "package-not-link");

  const rooted = check({
    scanDraft: {
      label: "Scanned draft — /Users/alice/app",
      edges: [{ from: "module:src/app.ts", to: "module:src/launcher.ts", type: "dependsOn", inferred: true }],
    },
  });
  assert.equal(rooted.stopped, "scan-path-embedded");
  assert.equal(JSON.stringify(rooted).includes("/Users/alice"), false);
});

test("adapter exports are data and a confirmed import is refused", () => {
  for (const adapter of catalog.adapters.filter(entry => entry.role === "export")) {
    const bytes = readFileSync(join(root, adapter.example), "utf8");
    const { status, stdout, report } = reportOf([adapter.example]);
    assert.equal(status, 0, adapter.example);
    assert.equal(report.results[0].name, "import-text-is-data");
    assert.equal(report.results[0].provider, adapter.provider);
    assert.equal(report.results[0].executed, false);
    assert.equal(stdout.includes(bytes), false, adapter.example);
  }
  const sidecar = reportOf(["examples/adapters/map.json"]);
  assert.equal(sidecar.status, 0);
  assert.equal(sidecar.report.results[0].name, "sidecar-unconfirmed");
  assert.equal(sidecar.stdout.includes(readFileSync(join(root, "examples/adapters/map.json"), "utf8")), false);

  const script = "<script>process.exit(0)</script>";
  const executed = check({
    provider: "codex",
    textRole: "data",
    executed: true,
    records: [{ id: "rec:1", kind: "recordedAction", excerpt: script }],
  });
  assert.equal(executed.stopped, "html-not-executed");
  assert.equal(executed.results[0].executed, false);
  assert.equal(JSON.stringify(executed).includes(script), false);

  const data = check({
    provider: "devin",
    records: [{ id: "rec:1", kind: "proposal", excerpt: script }],
  });
  assert.equal(data.stopped, null);
  assert.equal(data.results[0].name, "import-text-is-data");
  assert.equal(data.results[0].executed, false);
  assert.equal(JSON.stringify(data).includes(script), false);

  const confirmed = check({
    provider: "opencode",
    records: [{ id: "rec:1", kind: "observedArtifactChange" }],
    mapping: { confirmation: "confirmed", target: "target:review-draft" },
  });
  assert.equal(confirmed.stopped, "import-not-confirmation");
  assert.equal(confirmed.confirmation, "unconfirmed");
});

test("the candidate map keeps both Review anchors", () => {
  const { status, report } = reportOf(["examples/candidate-mapping.expected.json"]);
  assert.equal(status, 0);
  const pair = report.results.find(result => result.name === "two-reviews");
  assert.deepEqual(pair.objects, ["target:review-draft", "target:review-ready"]);
  assert.deepEqual(pair.symbols, ["reviewDraft", "reviewReady"]);
  assert.equal(pair.confirmation, "unconfirmed");
  assert.equal(report.confirmation, "unconfirmed");
});

test("demo v2 is the prototype shape and v1 is not", () => {
  const { status, report } = reportOf(["examples/demo.bundle.json"]);
  assert.equal(status, 0);
  const assembly = report.results.filter(result => result.name === "assembly-demo");
  assert.deepEqual(assembly.map(result => result.snapshotId), ["v2"]);
  assert.equal(report.results.some(result => result.name === "No check recorded"), true);
  assert.equal(report.confirmation, "unconfirmed");

  const driven = check({
    schemaVersion: 1,
    reviewRun: true,
    versions: [JSON.parse(readFileSync(join(root, "examples/demo.bundle.json"), "utf8")).versions[1]],
  });
  assert.equal(driven.stopped, "drive-not-review-run");
  assert.equal(driven.results.some(result => result.name === "assembly-demo"), true);
});

test("an artifact inside the named review tree is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "example-conventions-"));
  const artifact = join(dir, "record.json");
  const sibling = "secret-review-target.txt";
  writeFileSync(artifact, `${JSON.stringify({ schemaVersion: "1.0.0", versions: [] })}\n`);
  writeFileSync(join(dir, sibling), "synthetic\n");
  const inside = reportOf(["--review-tree", dir, artifact]);
  assert.equal(inside.status, 2);
  assert.equal(inside.report.stopped, "artifact-inside-review-tree");
  assert.equal(inside.stdout.includes(sibling), false);

  const outsideDir = mkdtempSync(join(tmpdir(), "example-conventions-outside-"));
  const outside = join(outsideDir, "record.json");
  writeFileSync(outside, `${JSON.stringify({
    kind: "tidy-directory",
    result: "tidy-directory",
  })}\n`);
  const allowed = reportOf(["--review-tree", dir, outside]);
  assert.equal(allowed.status, 0);
  assert.equal(allowed.report.stopped, null);
  assert.equal(allowed.report.results[0].name, "tidy-directory");
});
