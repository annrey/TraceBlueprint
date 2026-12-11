// Static checks for the shared Agent Plugins package and Codex compatibility.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const portable = json('plugin.json');
const compatibility = json('.codex-plugin/plugin.json');
const catalog = json('.agents/plugins/marketplace.json');
const entry = catalog.plugins.find((p) => p.name === portable.name);
assert.ok(entry, 'local catalog contains portable plugin');
assert.equal(portable.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
assert.equal(portable.name, compatibility.name);
assert.equal(portable.version, compatibility.version);
assert.equal(portable.extensions['com.openai'].requires_local_executor, true);
assert.equal(compatibility.requires_local_executor, true);
const localStep = 'node bin/traceblueprint.mjs';
assert.equal(portable.extensions['com.openai'].localStep, localStep);
assert.equal(compatibility.localStep, localStep);
for (const step of [portable.extensions['com.openai'].localStep, compatibility.localStep]) {
  assert.doesNotMatch(step, /preview-provenance|\bscan\b|\bserve\b/);
}
assert.equal(entry.source.source, 'local');
assert.equal(resolve(root, entry.source.path), resolve(root));
assert.equal(compatibility.skills, './skills/');
const skills = readdirSync(join(root, 'skills')).filter(name =>
  existsSync(join(root, 'skills', name, 'SKILL.md')));
for (const name of ['preview-traceability', 'session-decision-trace']) {
  assert.ok(skills.includes(name), `missing shared skill: ${name}`);
  const skill = readFileSync(join(root, 'skills', name, 'SKILL.md'), 'utf8');
  assert.ok(skill.startsWith(`---\nname: ${name}\ndescription: `), `invalid shared skill frontmatter: ${name}`);
  assert.match(skill, /node bin\/traceblueprint\.mjs/);
  assert.doesNotMatch(skill, /session-decisions|preview-provenance|cargo run/);
}
for (const manifest of [portable, portable.extensions['com.openai'], compatibility]) {
  for (const key of ['hooks', 'mcpServers', 'apps', 'onboardingSkill']) {
    assert.ok(!(key in manifest), `unexpected automatic/connected component: ${key}`);
  }
}
for (const path of ['mcp.json', '.mcp.json', '.app.json', 'hooks/hooks.json', 'plugin.yaml']) {
  assert.ok(!existsSync(join(root, path)), `unexpected bundled component: ${path}`);
}
assert.ok(existsSync(join(root, 'docs/codex-integration.md')));
console.log('Shared Codex and Hermes skills-only package static checks passed.');
