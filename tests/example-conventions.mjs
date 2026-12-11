import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(readFileSync(join(root, "examples/conventions.json"), "utf8"));

function filesUnder(dir) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...filesUnder(full));
    else found.push(full);
  }
  return found;
}

test("the convention files are the shape, and there is no second command", () => {
  assert.equal(existsSync(join(root, "bin/example-conventions.mjs")), false);
  assert.equal(existsSync(join(root, "bin/example-convention-rules.mjs")), false);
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
  assert.equal(doc.includes("node bin/traceblueprint.mjs <artifact>"), true);
  assert.equal(doc.includes("example-conventions.mjs"), false);
  assert.equal(doc.includes("example-convention-rules.mjs"), false);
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
  assert.equal(JSON.stringify(catalog).includes("example-conventions.mjs"), false);
});
