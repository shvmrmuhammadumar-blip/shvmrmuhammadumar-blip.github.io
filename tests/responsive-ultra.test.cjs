const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const helperPath = path.join(__dirname, '..', 'lib', 'responsive.ts');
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

const {
  getMarketGridMetrics,
  getResponsiveViewportMode,
  getSearchGridMetrics,
} = helperModule.exports;

test('responsive density and grids remain valid from 200px through desktop widths', () => {
  const widths = [200, 220, 239, 240, 260, 279, 280, 299, 300, 319, 320, 360, 380, 420, 599, 600, 768, 899, 900, 1024, 1280, 1440, 1920];

  for (const width of widths) {
    const mode = getResponsiveViewportMode(width);
    const search = getSearchGridMetrics(width);
    const market = getMarketGridMetrics(width);

    assert.equal(mode.ultraCompact, width < 280, 'Wrong ultra-compact mode at ' + width + 'px');
    assert.equal(mode.compactPhone, width < 380, 'Wrong compact-phone mode at ' + width + 'px');
    assert.ok(mode.horizontalPadding * 2 < width, 'Padding consumes the viewport at ' + width + 'px');
    assert.ok(search.gridWidth > 0 && search.gridWidth <= width, 'Search grid exceeds viewport at ' + width + 'px');
    assert.ok(search.cardWidth > 0 && search.cardWidth <= search.gridWidth, 'Search card exceeds grid at ' + width + 'px');
    assert.ok(market.gridWidth > 0 && market.gridWidth <= width, 'Market grid exceeds viewport at ' + width + 'px');
    assert.ok(market.cardWidth > 0 && market.cardWidth <= market.gridWidth, 'Market card exceeds grid at ' + width + 'px');
    assert.equal(search.columns, width < 340 ? 1 : width < 760 ? 2 : width < 1180 ? 3 : 4);
    assert.equal(market.columns, width < 320 ? 1 : width < 530 ? 2 : width < 900 ? 3 : 4);
  }
});

test('tab shell and shared overlays keep critical controls inside a 200px viewport', () => {
  const tabs = fs.readFileSync(path.join(__dirname, '..', 'app', '(tabs)', '_layout.tsx'), 'utf8');
  const globalCss = fs.readFileSync(path.join(__dirname, '..', 'global.css'), 'utf8');
  const gifts = fs.readFileSync(path.join(__dirname, '..', 'app', 'gifts', 'index.tsx'), 'utf8');
  const call = fs.readFileSync(path.join(__dirname, '..', 'components', 'DirectCallRoom.web.tsx'), 'utf8');

  assert.ok(tabs.includes("headerWidth < 280 && { display: 'none' }"));
  assert.ok(tabs.includes("tabIconSlot: { width: 44, height: 44"));
  assert.ok(globalCss.includes('#root *'));
  assert.ok(globalCss.includes('@media (max-width: 319px)'));
  assert.ok(gifts.includes("giftCardUltraCompact: { width: '100%', maxWidth: '100%', minWidth: 0"));
  assert.ok(gifts.includes('inventoryCardUltraCompact'));
  assert.ok(call.includes('videoTile: { width: "48%", minWidth: 0'));
});
