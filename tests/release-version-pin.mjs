import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const hold = "not a v1.0 release";
const schemaSentence = 'schema version "1.0.0" is not the package version';
const falseClaim = /this is (the )?v1\.0 release/i;
const releasedClaim = /v1\.0 is released/i;

const templatePolicy = `# Security Policy

| Version | Supported          |
| ------- | ------------------ |
| 5.1.x   | :white_check_mark: |
| 5.0.x   | :x:                |
| 4.0.x   | :white_check_mark: |
| < 4.0   | :x:                |
`;

function cargoVersion(text) {
  const match = text.match(/^version = "([^"]+)"/m);
  return match ? match[1] : "";
}

function changelogVersion(text) {
  const match = text.match(/^## \[([^\]]+)\]/m);
  return match ? match[1] : "";
}

function supportedVersions(markdown) {
  const supportedMarkers = new Set(["yes", ":white_check_mark:"]);
  const found = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.includes("|")) continue;
    const cells = line.split("|").map((cell) => cell.trim()).filter((cell) => cell.length > 0);
    if (cells.length < 2) continue;
    const [version, support] = cells;
    if (version === "Version" || version.startsWith("-")) continue;
    if (supportedMarkers.has(support)) found.push(version);
  }
  return found;
}

function deniesProductV1(text) {
  return text.includes(hold) && !falseClaim.test(text) && !releasedClaim.test(text);
}

function classifyReleasePin(input) {
  if (!(input.supportedVersions.length === 1 && input.supportedVersions[0] === "0.1.0")) {
    return { result: "false-support-policy", supportedVersions: input.supportedVersions };
  }
  const pins = {
    cargo: input.cargo,
    web: input.web,
    plugin: input.plugin,
    codexPlugin: input.codexPlugin,
    changelog: input.changelog,
  };
  if (Object.values(pins).some((value) => value !== "0.1.0")) {
    return { result: "version-drift", pins };
  }
  const notesHold = deniesProductV1(input.releaseNotes) && input.releaseNotes.includes(schemaSentence);
  const changelogHold = deniesProductV1(input.changelogText);
  if (!notesHold || !changelogHold) {
    return { result: "false-v1-claim" };
  }
  return { result: "package-pinned", version: "0.1.0" };
}

function readPin() {
  const changelogText = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  const releaseNotes = readFileSync(join(root, "docs/release-notes/0.1.0.md"), "utf8");
  const security = readFileSync(join(root, "SECURITY.md"), "utf8");
  return {
    cargo: cargoVersion(readFileSync(join(root, "Cargo.toml"), "utf8")),
    web: JSON.parse(readFileSync(join(root, "web/package.json"), "utf8")).version,
    plugin: JSON.parse(readFileSync(join(root, "plugin.json"), "utf8")).version,
    codexPlugin: JSON.parse(readFileSync(join(root, ".codex-plugin/plugin.json"), "utf8")).version,
    changelog: changelogVersion(changelogText),
    changelogText,
    releaseNotes,
    supportedVersions: supportedVersions(security),
  };
}

const agreed = {
  cargo: "0.1.0",
  web: "0.1.0",
  plugin: "0.1.0",
  codexPlugin: "0.1.0",
  changelog: "0.1.0",
  changelogText: "First pinned package version. This is not a v1.0 release.",
  releaseNotes: `Package version 0.1.0. This is not a v1.0 release. The ${schemaSentence}.`,
  supportedVersions: ["0.1.0"],
};

const templateSupported = supportedVersions(templatePolicy);
assert.deepEqual(templateSupported, ["5.1.x", "4.0.x"]);

const negative = [
  {
    case: "template-security-policy",
    expected: "false-support-policy",
    input: { ...agreed, supportedVersions: templateSupported },
  },
  {
    case: "changelog-ahead-of-crate",
    expected: "version-drift",
    input: { ...agreed, changelog: "0.2.0" },
  },
  {
    case: "notes-claim-v1",
    expected: "false-v1-claim",
    input: {
      ...agreed,
      releaseNotes: "This is the v1.0 release. The test suite passed.",
    },
  },
  {
    case: "notes-omit-hold",
    expected: "false-v1-claim",
    input: {
      ...agreed,
      releaseNotes: `Package version 0.1.0. The ${schemaSentence}.`,
    },
  },
];

const negativeResults = negative.map((entry) => {
  const result = classifyReleasePin(entry.input).result;
  assert.equal(result, entry.expected, entry.case);
  return { case: entry.case, result };
});

assert.equal(classifyReleasePin(agreed).result, "package-pinned");

const live = classifyReleasePin(readPin());
assert.equal(live.result, "package-pinned");

console.log(JSON.stringify({ live, negative: negativeResults }));
