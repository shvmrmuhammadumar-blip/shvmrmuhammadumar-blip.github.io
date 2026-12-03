const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const helperPath = path.join(__dirname, '..', 'lib', 'responsive.ts');
const source = fs.readFileSync(helperPath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const helperModule = new Module(helperPath, module);
helperModule.filename = helperPath;
helperModule.paths = Module._nodeModulePaths(path.dirname(helperPath));
helperModule._compile(compiled, helperPath);

const { getAppSidebarWidth, getAppContentWidth } = helperModule.exports;

test('GitHub Pages shell sidebar expands without a desktop breakpoint jump', () => {
  assert.equal(getAppSidebarWidth(899, true), 0);
  assert.equal(getAppSidebarWidth(900, true), 76);
  assert.equal(getAppSidebarWidth(1280, true), 236);
  assert.equal(getAppSidebarWidth(1280, false), 0);
  assert.ok(Math.abs(getAppContentWidth(1279, true) - 1043.421052631579) < 0.001);
  assert.equal(getAppContentWidth(1280, true), 1044);
  assert.ok(getAppContentWidth(1280, true) - getAppContentWidth(1279, true) < 1);
});
