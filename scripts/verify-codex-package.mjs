// Static package checks; these do not install or invoke the host plugin.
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
assert.equal(portable.name, compatibility.name);
assert.equal(portable.version, compatibility.version);
assert.equal(portable.extensions['com.openai'].requires_local_executor, true);
assert.equal(compatibility.requires_local_executor, true);
assert.equal(entry.source.source, 'local');
assert.equal(resolve(root, entry.source.path), resolve(root));
assert.equal(compatibility.skills, './skills/');
const skills = readdirSync(join(root, 'skills')).filter(name =>
  existsSync(join(root, 'skills', name, 'SKILL.md')));
for (const name of ['preview-traceability', 'session-decision-trace']) {
  assert.ok(skills.includes(name), `missing shared skill: ${name}`);
}
for (const manifest of [portable, portable.extensions['com.openai'], compatibility]) {
  for (const key of ['hooks', 'mcpServers', 'apps', 'onboardingSkill']) {
    assert.ok(!(key in manifest), `unexpected automatic/connected component: ${key}`);
  }
}
for (const path of ['mcp.json', '.mcp.json', '.app.json', 'hooks/hooks.json']) {
  assert.ok(!existsSync(join(root, path)), `unexpected bundled component: ${path}`);
}
assert.ok(existsSync(join(root, 'docs/codex-integration.md')));
console.log('Codex skills-only package static checks passed (not host installation).');
