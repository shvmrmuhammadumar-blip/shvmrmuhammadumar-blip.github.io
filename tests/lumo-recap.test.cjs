const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '..', 'lib', 'lumo-recap.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const moduleRef = { exports: {} };
vm.runInNewContext(compiled, { module: moduleRef, exports: moduleRef.exports });
const { buildLumoWeeklyRecap } = moduleRef.exports;

test('weekly recap groups real events into content, interactions, messages and views', () => {
  const start = new Date(2026, 11, 1, 0, 0, 0);
  const end = new Date(2026, 11, 7, 23, 59, 0);
  const events = [
    { event_type: 'create_post', occurred_at: '2026-12-01T08:00:00+05:00' },
    { event_type: 'create_story', occurred_at: '2026-12-01T09:00:00+05:00' },
    { event_type: 'like', occurred_at: '2026-12-02T10:00:00+05:00' },
    { event_type: 'comment', occurred_at: '2026-12-02T10:30:00+05:00' },
    { event_type: 'send_message', occurred_at: '2026-12-03T11:00:00+05:00' },
    { event_type: 'reel_watch', occurred_at: '2026-12-04T12:00:00+05:00' },
    { event_type: 'unknown_future_event', occurred_at: '2026-12-04T13:00:00+05:00' },
  ];
  const sessions = [
    { duration_ms: 120_000, started_at: '2026-12-01T08:00:00+05:00' },
    { duration_ms: 180_000, started_at: '2026-12-04T08:00:00+05:00' },
  ];

  const recap = buildLumoWeeklyRecap(events, sessions, start, end);

  assert.equal(recap.shared, 2);
  assert.equal(recap.interactions, 2);
  assert.equal(recap.messages, 1);
  assert.equal(recap.views, 1);
  assert.equal(recap.activeDays, 4);
  assert.equal(recap.timeOnLumoMs, 300_000);
  assert.equal(recap.totalEvents, 7);
  assert.equal(recap.mostActiveDate, '2026-12-01');
  assert.equal(recap.daily.length, 7);
});

test('session time is clipped to the requested week instead of counting older days', () => {
  const start = new Date(2026, 11, 1, 0, 0, 0);
  const end = new Date(2026, 11, 7, 23, 59, 0);
  const recap = buildLumoWeeklyRecap([], [
    { duration_ms: 2 * 60 * 60 * 1000, started_at: '2026-11-30T23:00:00+05:00' },
  ], start, end);

  assert.equal(recap.timeOnLumoMs, 60 * 60 * 1000);
});

test('weekly recap ignores malformed, out-of-window events and invalid durations', () => {
  const start = new Date(2026, 11, 1, 0, 0, 0);
  const end = new Date(2026, 11, 7, 23, 59, 0);
  const recap = buildLumoWeeklyRecap([
    { event_type: 'like', occurred_at: 'not-a-date' },
    { event_type: 'create_post', occurred_at: '2026-11-30T23:59:00+05:00' },
    { event_type: 'create_story', occurred_at: '2026-12-08T00:01:00+05:00' },
  ], [
    { duration_ms: -50, started_at: '2026-12-02T08:00:00+05:00' },
    { duration_ms: Number.NaN, started_at: '2026-12-03T08:00:00+05:00' },
    { duration_ms: 60_000, started_at: 'not-a-date' },
  ], start, end);

  assert.equal(recap.totalEvents, 0);
  assert.equal(recap.shared, 0);
  assert.equal(recap.activeDays, 0);
  assert.equal(recap.timeOnLumoMs, 0);
  assert.equal(recap.mostActiveDate, null);
  assert.ok(recap.daily.every((day) => day.events === 0));
});

test('empty recap returns a stable seven-day chart without invented activity', () => {
  const start = new Date(2026, 11, 1, 0, 0, 0);
  const end = new Date(2026, 11, 7, 23, 59, 0);
  const recap = buildLumoWeeklyRecap([], [], start, end);

  assert.equal(recap.totalEvents, 0);
  assert.equal(recap.daily.length, 7);
  assert.equal(Array.from(recap.daily, (day) => day.events).join(','), '0,0,0,0,0,0,0');
});
