const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const helperPath = path.join(__dirname, '..', 'lib', 'feed-ranking.ts');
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

const { rankFeedPosts } = helperModule.exports;
const now = Date.parse('2026-11-30T12:00:00.000Z');

function post(id, userId, ageHours, likes = 0, comments = 0) {
  return {
    id,
    user_id: userId,
    created_at: new Date(now - ageHours * 60 * 60 * 1000).toISOString(),
    likes: Array.from({ length: likes }, () => ({})),
    comments: [{ count: comments }],
  };
}

test('fresh posts rank above much older posts with the same engagement', () => {
  const recent = post('recent', 'a', 2, 4, 1);
  const old = post('old', 'b', 120, 4, 1);
  assert.deepEqual(rankFeedPosts([old, recent], [], now).map((item) => item.id), ['recent', 'old']);
});

test('visible engagement improves ranking without overriding freshness completely', () => {
  const recentQuiet = post('quiet', 'a', 1, 0, 0);
  const recentEngaged = post('engaged', 'b', 1, 20, 8);
  const oldEngaged = post('old-engaged', 'c', 150, 100, 30);
  const ranked = rankFeedPosts([recentQuiet, oldEngaged, recentEngaged], [], now);
  assert.equal(ranked[0].id, 'engaged');
  assert.notEqual(ranked[0].id, 'old-engaged');
});

test('followed creators receive an affinity boost when other signals are comparable', () => {
  const followed = post('followed', 'friend', 24, 3, 1);
  const discovery = post('discovery', 'new', 24, 3, 1);
  assert.deepEqual(
    rankFeedPosts([discovery, followed], ['friend'], now).map((item) => item.id),
    ['followed', 'discovery'],
  );
});

test('the visible sequence is diversified when alternative creators exist', () => {
  const input = [
    post('a1', 'a', 0, 100, 30),
    post('a2', 'a', 1, 90, 20),
    post('a3', 'a', 2, 80, 20),
    post('a4', 'a', 3, 70, 20),
    post('b1', 'b', 0, 10, 2),
    post('c1', 'c', 0, 10, 2),
  ];
  const ranked = rankFeedPosts(input, ['a'], now);
  const firstFive = ranked.slice(0, 5);
  const authorCounts = firstFive.reduce((counts, item) => {
    counts[item.user_id] = (counts[item.user_id] ?? 0) + 1;
    return counts;
  }, {});
  assert.ok(authorCounts.a <= 3);
  assert.ok(firstFive.some((item) => item.user_id === 'b' || item.user_id === 'c'));
});

test('ranking is deterministic and does not mutate the input array', () => {
  const input = [post('b', 'b', 4, 2, 1), post('a', 'a', 4, 2, 1)];
  const snapshot = [...input];
  const first = rankFeedPosts(input, [], now).map((item) => item.id);
  const second = rankFeedPosts(input, [], now).map((item) => item.id);
  assert.deepEqual(first, second);
  assert.deepEqual(input, snapshot);
});
