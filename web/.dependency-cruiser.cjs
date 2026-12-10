// Derivation modules do not import the DOM shell. web/src does not import Rust src/.
// A type import counts. The CameraPreset import in state.ts is outside these rules.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'derivation-not-shell',
      comment:
        'graph.ts, path-query.ts, problem-structure.ts, and bundle-schema.ts do not import views/, main.ts, or shell.ts.',
      severity: 'error',
      from: {
        path: '^src/(graph|path-query|problem-structure|bundle-schema)\\.ts$',
      },
      to: {
        path: '^src/(views/|main\\.ts$|shell\\.ts$)',
      },
    },
    {
      name: 'web-not-rust-src',
      comment: 'The workbench resolves bundle JSON, not the Rust sources under the repository src/.',
      severity: 'error',
      from: { path: '^src/' },
      to: { path: '(?:^|/)\\.\\./src/' },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules|\\.rs$',
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.mjs', '.js', '.cjs', '.json', '.rs'],
    },
  },
};
