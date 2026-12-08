import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const web = join(root, 'web');
const run = (exe, args, cwd = root, shell = false) =>
  execFileSync(exe, args, { cwd, shell, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
const target = /^host: (.+)$/m.exec(run('rustc', ['-vV']))[1];
const cargo = JSON.parse(run('cargo', ['metadata', '--locked', '--format-version', '1', '--filter-platform', target]));
const resolved = new Set(cargo.resolve.nodes.map(node => node.id));
const packages = cargo.packages
  .filter(pkg => resolved.has(pkg.id) && !cargo.workspace_members.includes(pkg.id))
  .map(pkg => ({
    ecosystem: 'Cargo', name: pkg.name, version: pkg.version, license: pkg.license,
    dir: dirname(pkg.manifest_path), licenseFile: pkg.license_file,
  }));

const npmDirectories = run('npm', ['ls', '--omit=dev', '--all', '--parseable'], web, process.platform === 'win32')
  .trim().split(/\r?\n/).slice(1);
for (const dir of npmDirectories) {
  const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  packages.push({ ecosystem: 'npm', name, version, license, dir });
}

const overrides = {
  'Cargo: tree-sitter-typescript@0.23.2': {
    // The published crate omits the license file from this upstream revision.
    licenseFile: fileURLToPath(new URL('./notices/tree-sitter-typescript-0.23.2.LICENSE', import.meta.url)),
    source: 'https://github.com/tree-sitter/tree-sitter-typescript/blob/f975a621f4e7f532fe322e13c4f79495e0a7b2e7/LICENSE',
  },
  'npm: khroma@2.1.0': { license: 'MIT' }, // Declared in the included license file.
  'npm: elkjs@0.12.2': {
    source: 'https://github.com/kieler/elkjs/tree/0.12.2\nhttps://github.com/eclipse-elk/elk/tree/v0.12.2',
  },
};

console.log('Third-party notices for the resolved Cargo graph and npm production dependencies.');
console.log('This inventory can include dependencies whose code is omitted by the build.');
const included = new Set();
for (const pkg of packages.sort((a, b) => label(a).localeCompare(label(b), 'en'))) {
  const id = label(pkg);
  if (included.has(id)) continue;
  included.add(id);
  const override = overrides[id] ?? {};
  const files = readdirSync(pkg.dir, { withFileTypes: true })
    .filter(file => file.isFile() && /^(licen[sc]e|copying|notice|copyright|unlicense)([._-]|$)/i.test(file.name))
    .map(file => join(pkg.dir, file.name))
    .sort();
  if (pkg.licenseFile) files.push(join(pkg.dir, pkg.licenseFile));
  if (override.licenseFile) files.push(override.licenseFile);
  const license = pkg.license ?? override.license;
  if (!license || files.length === 0) throw new Error(`missing third-party license information for ${id}`);
  console.log(`\n${pkg.ecosystem}: ${pkg.name} ${pkg.version} (${license})`);
  if (override.source) console.log(`Upstream source:\n${override.source}`);
  for (const file of new Set(files)) console.log(`\n${readFileSync(file, 'utf8').trimEnd()}`);
}

function label(pkg) {
  return `${pkg.ecosystem}: ${pkg.name}@${pkg.version}`;
}
