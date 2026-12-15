const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const migration = fs.readFileSync(
  path.join(root, 'supabase', 'migrations', '20261202080000_content_series.sql'),
  'utf8',
);
const manager = fs.readFileSync(path.join(root, 'app', 'lumo', 'series.tsx'), 'utf8');
const viewer = fs.readFileSync(path.join(root, 'app', 'series', '[id].tsx'), 'utf8');
const layout = fs.readFileSync(path.join(root, 'app', '_layout.tsx'), 'utf8');
const space = fs.readFileSync(path.join(root, 'app', 'your-space.tsx'), 'utf8');

test('series rows only reference existing posts and enforce ordered unique episodes', () => {
  assert.match(migration, /post_id uuid not null references public\.posts\(id\) on delete cascade/i);
  assert.match(migration, /unique \(series_id, post_id\)/i);
  assert.match(migration, /unique \(series_id, position\) deferrable initially immediate/i);
  assert.match(migration, /references public\.content_series\(id\) on delete cascade/i);
});

test('series visibility and every episode respect post audience rules', () => {
  assert.match(migration, /private\.can_view_post\(owner_id, visibility\)/i);
  assert.match(migration, /private\.can_view_post\(s\.owner_id, s\.visibility\)/i);
  assert.match(migration, /private\.can_view_post\(p\.user_id, p\.visibility\)/i);
  assert.match(migration, /alter table public\.content_series enable row level security/i);
  assert.match(migration, /alter table public\.content_series_items enable row level security/i);
});

test('only the signed-in owner can create a series and add their own posts', () => {
  assert.match(migration, /owner_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /p\.user_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /revoke all on public\.content_series from public, anon/i);
  assert.match(migration, /grant select, insert, update, delete on public\.content_series to authenticated/i);
});

test('episode reordering is authenticated, owner-scoped and transaction-safe', () => {
  assert.match(migration, /function public\.move_content_series_item\(\s*p_item_id uuid,\s*p_direction text/i);
  assert.match(migration, /set search_path = ''/i);
  assert.match(migration, /set row_security = off/i);
  assert.match(migration, /v_owner_id <> v_user_id/i);
  assert.match(migration, /set constraints content_series_items_series_position_key deferred/i);
  assert.match(migration, /grant execute on function public\.move_content_series_item\(uuid, text\) to authenticated/i);
});

test('series manager creates, adds, removes and reorders episode references', () => {
  assert.match(manager, /from\('content_series'\)/);
  assert.match(manager, /from\('content_series_items'\)/);
  assert.match(manager, /rpc\('move_content_series_item'/);
  assert.match(manager, /Linking\.createURL/);
  assert.match(manager, /Share\.share\(/);
  assert.match(space, /router\.push\('\/lumo\/series'\)/);
});

test('series viewer obtains items through RLS and opens original posts', () => {
  assert.match(viewer, /from\('content_series'\)/);
  assert.match(viewer, /from\('content_series_items'\)/);
  assert.match(viewer, /router\.push\(/);
  assert.match(viewer, /post-viewer\//);
  assert.match(viewer, /Share\.share\(/);
  assert.match(layout, /name="series\/\[id\]"/);
  assert.match(layout, /name="lumo\/series"/);
});

test('series interface translations exist in Uzbek, English and Russian', () => {
  const localization = fs.readFileSync(path.join(root, 'lib', 'localization.ts'), 'utf8');
  for (const key of [
    'LUMO Series',
    'Create series',
    'Series public',
    'Share series',
    'Add episode',
    'Series not available',
    'No visible episodes',
  ]) {
    assert.equal(localization.split("'" + key + "':").length - 1, 3, key);
  }
});
