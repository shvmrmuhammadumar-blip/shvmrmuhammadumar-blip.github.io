const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const sourcePath = path.join(root, 'lib', 'orders-localization.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const loaded = new Module(sourcePath, module);
loaded.filename = sourcePath;
loaded.paths = Module._nodeModulePaths(path.dirname(sourcePath));
loaded._compile(compiled, sourcePath);
const { orderText, orderStatusText } = loaded.exports;

test('orders dashboard copy exists in Uzbek, English and Russian', () => {
  const keys = [
    'loading', 'accessRestricted', 'rolesOnly', 'goBack', 'headerTitle',
    'refreshOrders', 'newOrders', 'orders', 'completed', 'setupInProgress',
    'setupTelegram', 'testInProgress', 'testTelegram', 'tabNew', 'tabOrders',
    'tabPortfolio', 'loadFailed', 'retry', 'portfolioRequest', 'website',
    'noPortfolioRequests', 'portfolioEmpty', 'orderNumber', 'noNewOrders',
    'noOrders', 'newOrdersEmpty', 'openedOrdersEmpty', 'product', 'noSku',
    'standardOption', 'customer', 'callCustomer', 'orderDetails', 'placed',
    'officialOrderEyebrow', 'portfolioRequestEyebrow',
    'status', 'markCompleted', 'deleteOrder', 'inquiryTitle', 'contact',
    'language', 'received', 'callClient', 'projectDescription',
    'markContacted', 'deleteRequest', 'requestUpdateFailed',
    'updateRequestTryAgain', 'deleteRequestTitle', 'deleteRequestBody',
    'cancel', 'delete', 'deletePermanently', 'deleteFailed',
    'deleteRequestFailed', 'deleteOrderTitle', 'deleteOrderBody',
    'updateOrderFailed', 'completeOrderFailed', 'deleteOrderFailed',
    'callFailed', 'botReady', 'botButtonsInstalled', 'botSetupFailed',
    'botSetupError', 'telegramConnected', 'telegramDelivered',
    'telegramTestFailed', 'telegramTestError',
  ];

  for (const key of keys) {
    for (const locale of ['uz', 'en', 'ru']) {
      const value = orderText(locale, key);
      assert.equal(typeof value, 'string', locale + ':' + key);
      assert.ok(value.trim().length > 0, locale + ':' + key + ' must not be empty');
    }
  }
});

test('order and inquiry statuses are localized, including Telegram delivery states', () => {
  assert.equal(orderStatusText('uz', 'new'), 'YANGI');
  assert.equal(orderStatusText('ru', 'processing'), 'В РАБОТЕ');
  assert.equal(orderStatusText('en', 'contacted'), 'CONTACTED');
  assert.equal(orderStatusText('uz', 'completed'), 'BAJARILGAN');
  assert.equal(orderStatusText('ru', 'sent'), 'ОТПРАВЛЕНО');
  assert.equal(orderStatusText('en', 'failed'), 'FAILED');
});

test('Orders screen consumes active locale for labels, errors, status and date/price formatting', () => {
  const screen = fs.readFileSync(path.join(root, 'app', 'market', 'originals', 'orders.tsx'), 'utf8');
  assert.match(screen, /usePreferences\(\)/);
  assert.match(screen, /orderText\(locale, key\)/);
  assert.match(screen, /orderStatusText\(locale,/);
  assert.match(screen, /dateLabel\([^\n]+, locale\)/);
  assert.match(screen, /price\([^\n]+, locale\)/);
  assert.match(screen, /getUserFacingError\(/);
  for (const literal of [
    'No portfolio requests yet',
    'No new orders yet',
    'MARK AS CONTACTED',
    'DELETE REQUEST',
    'Order management is available to LUMO Owners',
  ]) {
    assert.equal(screen.includes(literal), false, 'Untranslated UI literal remains: ' + literal);
  }
});
