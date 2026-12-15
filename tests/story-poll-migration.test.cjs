const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const migrationPath = path.join(
  __dirname,
  '..',
  'supabase',
  'migrations',
  '20261202070000_interactive_story_polls.sql',
);
const sql = fs.readFileSync(migrationPath, 'utf8');

test('story polls are tied to one story and have two-to-four ordered options', () => {
  assert.match(sql, /story_id uuid not null unique references public\.stories\(id\) on delete cascade/i);
  assert.match(sql, /position smallint not null check \(position between 0 and 3\)/i);
  assert.match(sql, /cardinality\(p_options\) not between 2 and 4/i);
  assert.match(sql, /char_length\(btrim\(coalesce\(item\.value, ''\)\)\) not between 1 and 60/i);
});

test('a viewer can vote only once and cannot vote in their own poll', () => {
  assert.match(sql, /unique \(poll_id, voter_id\)/i);
  assert.match(sql, /public\.is_story_owner\(v_story_id\)/i);
  assert.match(sql, /on conflict \(poll_id, voter_id\) do nothing/i);
  assert.match(sql, /o\.id = p_option_id and o\.poll_id = p_poll_id/i);
});

test('story poll RPCs enforce authentication and story visibility', () => {
  assert.match(sql, /if v_owner is null then/i);
  assert.match(sql, /if not public\.is_story_owner\(p_story_id\) then/i);
  assert.match(sql, /not public\.can_view_story\(v_story_id\)/i);
  assert.match(sql, /not public\.can_view_story\(p_story_id\)/i);
  assert.match(sql, /alter table public\.story_polls enable row level security/i);
  assert.match(sql, /alter table public\.story_poll_options enable row level security/i);
  assert.match(sql, /alter table public\.story_poll_votes enable row level security/i);
});

test('poll results expose aggregates, not voter identities', () => {
  const resultsFunction = sql.split('create or replace function public.get_story_poll_results')[1];
  assert.ok(resultsFunction);
  assert.match(resultsFunction, /'options'/i);
  assert.match(resultsFunction, /count\(\*\)::integer/i);
  assert.match(resultsFunction, /'my_vote_id'/i);
  assert.doesNotMatch(resultsFunction, /jsonb_build_object\([\s\S]*?'voter_id'/i);
});

test('vote rows remain private even from the story owner', () => {
  const votePolicy = sql.match(/create policy story_poll_votes_read_private[\s\S]*?\);/i)?.[0];
  assert.ok(votePolicy);
  assert.match(votePolicy, /using\s*\(\s*voter_id = \(select auth\.uid\(\)\)\s*\)/i);
  assert.doesNotMatch(votePolicy, /is_story_owner|story_polls p/i);
});

test('poll RPC execution is reserved for authenticated users', () => {
  assert.match(sql, /revoke all on function public\.create_story_poll\(uuid, text, text\[\]\) from public, anon/i);
  assert.match(sql, /grant execute on function public\.create_story_poll\(uuid, text, text\[\]\) to authenticated/i);
  assert.match(sql, /grant execute on function public\.cast_story_poll_vote\(uuid, uuid\) to authenticated/i);
  assert.match(sql, /grant execute on function public\.get_story_poll_results\(uuid\) to authenticated/i);
});
