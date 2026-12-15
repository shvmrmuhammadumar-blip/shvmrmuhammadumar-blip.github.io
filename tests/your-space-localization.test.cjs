const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const localizationPath = path.join(root, 'lib', 'localization.ts');
const compiled = ts.transpileModule(fs.readFileSync(localizationPath, 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const localizationModule = new Module(localizationPath, module);
localizationModule.filename = localizationPath;
localizationModule.paths = Module._nodeModulePaths(path.dirname(localizationPath));
localizationModule._compile(compiled, localizationPath);
const { t } = localizationModule.exports;

test('Your Space core navigation and labels are translated in Uzbek, English and Russian', () => {
  const expected = {
    uz: {
      'Your Space': 'Shaxsiy makon',
      COLLECTION: 'TO‘PLAM',
      MOMENT: 'LAHZA',
      'YOUR SPACE': 'SHAXSIY MAKON',
      Collections: 'To‘plamlar',
      Notes: 'Qaydlar',
      Moments: 'Lahzalar',
      'Close Circle': 'Yaqinlar doirasi',
      'Only me': 'Faqat men',
      Close: 'Yopish',
    },
    en: {
      'Your Space': 'Your Space',
      COLLECTION: 'COLLECTION',
      MOMENT: 'MOMENT',
      'YOUR SPACE': 'YOUR SPACE',
      Collections: 'Collections',
      Notes: 'Notes',
      Moments: 'Moments',
      'Close Circle': 'Close Circle',
      'Only me': 'Only me',
      Close: 'Close',
    },
    ru: {
      'Your Space': 'Ваше пространство',
      COLLECTION: 'ПОДБОРКА',
      MOMENT: 'МОМЕНТ',
      'YOUR SPACE': 'ВАШЕ ПРОСТРАНСТВО',
      Collections: 'Подборки',
      Notes: 'Заметки',
      Moments: 'Моменты',
      'Close Circle': 'Близкий круг',
      'Only me': 'Только я',
      Close: 'Закрыть',
    },
  };

  for (const [locale, labels] of Object.entries(expected)) {
    for (const [key, value] of Object.entries(labels)) {
      assert.equal(t(locale, key), value, locale + ': ' + key);
    }
  }
});

test('Your Space screen routes user-facing static labels through the locale helper', () => {
  const screen = fs.readFileSync(path.join(root, 'app', 'your-space.tsx'), 'utf8');
  for (const key of [
    'Curate what matters, share a quick note, and bring your posts together into moments.',
    'Notes that fade',
    'Short updates, visible to the audience you choose, and automatically expire after 24 hours.',
    'Group existing posts into a lasting story. Audience settings apply to the moment and its items.',
    'WHO CAN SEE IT?',
    'What’s on your mind?',
  ]) {
    assert.ok(screen.includes("t(locale, '" + key + "')"), 'Expected translated label: ' + key);
  }
  assert.match(screen, /function audienceLabel\(value: Audience, locale:/);
  assert.match(screen, /locale=\{locale\}/);
});

test('Glass UI package is not direct and remains only as Expo Router transitively requires it', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const router = lock.packages?.['node_modules/expo-router'];
  assert.equal(pkg.dependencies?.['expo-glass-effect'], undefined);
  assert.equal(pkg.devDependencies?.['expo-glass-effect'], undefined);
  assert.equal(lock.packages?.['']?.dependencies?.['expo-glass-effect'], undefined);
  assert.equal(router?.dependencies?.['expo-glass-effect'], '^58.0.5');
  assert.equal(lock.packages?.['node_modules/expo-glass-effect']?.version, '58.0.6');
});
