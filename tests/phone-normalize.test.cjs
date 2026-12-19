const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const helperPath = path.join(root, 'lib', 'phone.ts');
const compiled = ts.transpileModule(fs.readFileSync(helperPath, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const helperModule = new Module(helperPath, module);
helperModule.filename = helperPath;
helperModule.paths = Module._nodeModulePaths(path.dirname(helperPath));
helperModule._compile(compiled, helperPath);

const { normalizePhoneForCall } = helperModule.exports;
const ordersScreen = fs.readFileSync(
  path.join(root, 'app', 'market', 'originals', 'orders.tsx'),
  'utf8',
);

test('phone numbers preserve digits and an optional leading international plus', () => {
  assert.equal(normalizePhoneForCall('+998 90 123 45 67'), '+998901234567');
  assert.equal(normalizePhoneForCall('  +44 (20) 7946-0958  '), '+442079460958');
  assert.equal(normalizePhoneForCall('(998) 90-123-45-67'), '998901234567');
  assert.equal(normalizePhoneForCall('00 1 212 555 0100'), '0012125550100');
});

test('empty or non-numeric input does not create an empty tel target', () => {
  assert.equal(normalizePhoneForCall(''), '');
  assert.equal(normalizePhoneForCall('   '), '');
  assert.equal(normalizePhoneForCall('---'), '');
});

test('both official-order and portfolio-inquiry call actions use the shared safe formatter', () => {
  assert.match(ordersScreen, /normalizePhoneForCall\(selectedOrder\.customer_phone\)/);
  assert.match(ordersScreen, /normalizePhoneForCall\(selectedInquiry\.phone\)/);
  assert.equal((ordersScreen.match(/Linking\.openURL\("tel:" \+ number\)\.catch/g) ?? []).length, 2);
  assert.doesNotMatch(ordersScreen, /selectedInquiry\.phone\.replace\(/);
});
