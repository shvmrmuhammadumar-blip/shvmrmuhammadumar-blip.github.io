const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const passwordSecurity = fs.readFileSync(path.join(root, 'lib/password-security.ts'), 'utf8');
const auth = fs.readFileSync(path.join(root, 'lib/auth.tsx'), 'utf8');
const settings = fs.readFileSync(path.join(root, 'app/settings/[section].tsx'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

test('HIBP check uses SHA-1 range lookup with only the five-character prefix', () => {
  assert.match(passwordSecurity, /createSha1\(\)/);
  assert.match(passwordSecurity, /digest\.update\(value, 'utf8'\)/);
  assert.match(passwordSecurity, /https:\/\/api\.pwnedpasswords\.com\/range\//);
  assert.match(passwordSecurity, /hash\.slice\(0, 5\)/);
  assert.match(passwordSecurity, /hash\.slice\(5\)/);
  assert.match(passwordSecurity, /'Add-Padding': 'true'/);
  assert.match(passwordSecurity, /count > 0/);
  assert.doesNotMatch(passwordSecurity, /console\.(?:log|warn|error)/);
  assert.doesNotMatch(passwordSecurity, /fetch\([^\n]*password/i);
});

test('LUMO blocks leaked passwords before Supabase signup', () => {
  assert.match(auth, /assertPasswordNotLeaked/);
  assert.match(auth, /await assertPasswordNotLeaked\(password\)/);
  assert.ok(auth.indexOf('await assertPasswordNotLeaked(password)') < auth.indexOf('supabase.auth.signUp'));
});

test('LUMO blocks leaked passwords before changing an account password', () => {
  assert.match(settings, /assertPasswordNotLeaked/);
  assert.match(settings, /await assertPasswordNotLeaked\(password\)/);
  assert.ok(settings.indexOf('await assertPasswordNotLeaked(password)') < settings.indexOf('supabase.auth.updateUser({ password })'));
});

test('SHA-1 implementation matches a standard known-answer vector', () => {
  const sha1 = require('node-forge/lib/sha1');
  const digest = sha1.create();
  digest.update('password', 'utf8');
  assert.equal(digest.digest().toHex(), '5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8');
});

test('node-forge SHA-1 module is declared as a direct, locked dependency', () => {
  assert.equal(pkg.dependencies['node-forge'], '^1.4.3');
  assert.equal(lock.packages[''].dependencies['node-forge'], '^1.4.3');
  assert.equal(lock.packages['node_modules/node-forge'].version, '1.4.3');
});
