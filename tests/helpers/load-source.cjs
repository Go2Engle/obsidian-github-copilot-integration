// Loads a module from src/ for tests: transpiles the TypeScript to CommonJS and
// resolves imports from `mocks` first (stubs for obsidian, the SDK and local
// modules), then from node_modules. The mocks object is read at require time,
// so entries added after creating it still apply.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const SRC = path.join(__dirname, '../../src');

function loadSource(file, mocks = {}) {
  const source = fs.readFileSync(path.join(SRC, file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleStub = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    (id) => mocks[id] || require(id),
    moduleStub,
    moduleStub.exports,
  );
  return moduleStub.exports;
}

module.exports = { loadSource };
