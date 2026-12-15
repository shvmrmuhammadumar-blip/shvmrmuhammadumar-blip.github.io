const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (relativePath) => fs.readFileSync(
  path.join(__dirname, '..', relativePath),
  'utf8',
);
const idScreen = read('app/lumo/id.tsx');
const scanner = read('app/scan-qr.tsx');
const layout = read('app/_layout.tsx');
const config = read('app.config.js');
const localization = read('lib/localization.ts');
const { getLumoProfileIdFromQr } = require('../lib/lumo-id-qr-parser.js');

const PROFILE_ID = '550e8400-e29b-41d4-a716-446655440000';

test('LUMO ID renders a QR from the signed-in user profile link', () => {
  assert.match(idScreen, /Linking\.createURL\(\`\/user\/\$\{userId\}\`\)/);
  assert.match(idScreen, /<QRCode/);
  assert.match(idScreen, /value=\{profileLink\}/);
  assert.match(idScreen, /setQrVisible\(true\)/);
});

test('LUMO QR image can be saved locally and shared without a third-party QR service', () => {
  assert.match(idScreen, /toDataURL\(/);
  assert.match(idScreen, /FileSystem\.writeAsStringAsync/);
  assert.match(idScreen, /MediaLibrary\.requestPermissionsAsync\(true, \['photo'\]\)/);
  assert.match(idScreen, /MediaLibrary\.Asset\.create\(fileUri\)/);
  assert.match(idScreen, /Sharing\.shareAsync\(fileUri/);
  assert.doesNotMatch(idScreen, /api\.qrserver|quickchart\.io|chart\.googleapis/);
});

test('scanner accepts only profile links and navigates to the matching profile', () => {
  assert.match(scanner, /CameraView/);
  assert.match(scanner, /barcodeTypes: \['qr'\]/);
  assert.match(scanner, /getLumoProfileIdFromQr\(data\)/);
  assert.match(scanner, /router\.replace\(\`\/user\/\$\{profileId\}\`/);
  assert.match(layout, /name="scan-qr"/);

  assert.equal(getLumoProfileIdFromQr(`lumo://user/${PROFILE_ID}`), PROFILE_ID);
  assert.equal(getLumoProfileIdFromQr(`lumo:///user/${PROFILE_ID}`), PROFILE_ID);
  assert.equal(getLumoProfileIdFromQr(`https://lumo.example/user/${PROFILE_ID}`), PROFILE_ID);
});

test('scanner rejects non-profile URLs and malformed identifiers', () => {
  assert.equal(getLumoProfileIdFromQr('javascript:alert(1)'), null);
  assert.equal(getLumoProfileIdFromQr('mailto:test@example.com'), null);
  assert.equal(getLumoProfileIdFromQr(`lumo://settings/${PROFILE_ID}`), null);
  assert.equal(getLumoProfileIdFromQr('https://lumo.example/user/not-a-uuid'), null);
  assert.equal(getLumoProfileIdFromQr(''), null);
});

test('camera and media-library permissions are configured with purpose-specific copy', () => {
  assert.match(config, /'expo-camera'/);
  assert.match(config, /barcodeScannerEnabled: true/);
  assert.match(config, /'expo-media-library'/);
  assert.match(config, /granularPermissions: \['photo'\]/);
  assert.match(config, /'expo-sharing'/);
});

test('QR and scanner labels are translated in Uzbek, English and Russian', () => {
  for (const key of [
    'Show profile QR',
    'Scan QR code',
    'Save QR image',
    'Share QR image',
    'My LUMO profile QR',
    'Camera permission needed',
    'Allow camera',
    'Invalid QR code. Use a LUMO profile QR.',
    'Your LUMO QR code is now in your gallery.',
  ]) {
    assert.equal(localization.split(`'${key}':`).length - 1, 3, key);
  }
});
