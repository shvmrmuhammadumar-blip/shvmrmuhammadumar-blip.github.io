const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const analytics = fs.readFileSync(
  path.join(__dirname, '..', 'app', 'creator-studio', 'analytics.tsx'),
  'utf8',
);

test('Creator Analytics counts comments only on the signed-in creator posts', () => {
  assert.match(analytics, /const commentsQuery = supabase\.from\('comments'\)/);
  assert.match(analytics, /\.select\('post_id, posts!inner\(user_id\)'/);
  assert.match(analytics, /commentsQuery[\s\S]*?\.eq\('posts\.user_id', userId\)/);
  assert.match(analytics, /commentsQuery\.gte\('created_at', since\)/);
});

test('engagement totals include likes and comments and show their separate counts', () => {
  assert.match(analytics, /comments: commentsResult\.count \?\? 0/);
  assert.match(analytics, /label="Engagements" value=\{formatStudioNumber\(data\.likes \+ data\.comments\)\}/);
  assert.match(analytics, /Comments received[\s\S]*?formatStudioNumber\(data\.comments\)/);
  assert.match(analytics, /Likes received[\s\S]*?formatStudioNumber\(data\.likes\)/);
});
