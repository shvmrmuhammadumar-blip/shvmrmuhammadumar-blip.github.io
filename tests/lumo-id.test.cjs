const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (relativePath) => fs.readFileSync(
  path.join(__dirname, '..', relativePath),
  'utf8',
);
const screen = read('app/lumo/id.tsx');
const layout = read('app/_layout.tsx');
const space = read('app/your-space.tsx');
const localization = read('lib/localization.ts');

test('LUMO ID derives from the authenticated account and loads only that profile', () => {
  assert.match(screen, /session\?\.user\?\.id/);
  assert.match(screen, /userId\.replace\(\/-\/g, ''\)\.toUpperCase\(\)/);
  assert.match(screen, /\.eq\('id', userId\)/);
  assert.doesNotMatch(screen, /select\([^)]*(email|phone)/i);
});

test('LUMO ID uses the registered app deep-link scheme and native share sheet', () => {
  assert.match(read('app.json'), /"scheme":\s*"lumo"/);
  assert.match(screen, /Linking\.createURL/);
  assert.match(screen, /\/user\//);
  assert.match(screen, /Share\.share\(/);
  assert.match(layout, /name="lumo\/id"/);
  assert.match(space, /router\.push\('\/lumo\/id'\)/);
});

test('LUMO ID copy is translated into every supported language', () => {
  for (const key of [
    'LUMO ID',
    'One stable identity for your profile.',
    'Share LUMO ID',
    'Find me on LUMO',
    'Your ID is derived from your account UUID and does not expose your email or phone number.',
  ]) {
    assert.equal(localization.split("'" + key + "':").length - 1, 3, key);
  }
});

test('LUMO ID action buttons use the theme inverse foreground token', () => {
  assert.match(screen, /palette\.inverseText/);
  assert.doesNotMatch(screen, /palette\.canvas/);
});
