-- LUMO RLS query-planning cleanup.
-- Existing actor-specific UPDATE policies remain separate where their old/new-row
-- pairing is security-relevant. Only identical indexes and equivalent INSERT
-- alternatives are consolidated.

DO $migration$
DECLARE
  r record;
  v_qual text;
  v_check text;
  v_sql text;
BEGIN
  FOR r IN
    SELECT *
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (
        coalesce(qual, '') ~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
        OR coalesce(qual, '') ~* 'auth[.]jwt[[:space:]]*[(][[:space:]]*[)]'
        OR coalesce(with_check, '') ~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
        OR coalesce(with_check, '') ~* 'auth[.]jwt[[:space:]]*[(][[:space:]]*[)]'
      )
  LOOP
    v_qual := r.qual;
    v_check := r.with_check;

    IF v_qual IS NOT NULL THEN
      v_qual := replace(v_qual, '( SELECT auth.uid() AS uid)', '__LUMO_CACHED_UID__');
      v_qual := replace(v_qual, '( SELECT auth.jwt() AS jwt)', '__LUMO_CACHED_JWT__');
      v_qual := regexp_replace(v_qual, 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]', '(select auth.uid())', 'gi');
      v_qual := regexp_replace(v_qual, 'auth[.]jwt[[:space:]]*[(][[:space:]]*[)]', '(select auth.jwt())', 'gi');
      v_qual := replace(v_qual, '__LUMO_CACHED_UID__', '( SELECT auth.uid() AS uid)');
      v_qual := replace(v_qual, '__LUMO_CACHED_JWT__', '( SELECT auth.jwt() AS jwt)');
    END IF;

    IF v_check IS NOT NULL THEN
      v_check := replace(v_check, '( SELECT auth.uid() AS uid)', '__LUMO_CACHED_UID__');
      v_check := replace(v_check, '( SELECT auth.jwt() AS jwt)', '__LUMO_CACHED_JWT__');
      v_check := regexp_replace(v_check, 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]', '(select auth.uid())', 'gi');
      v_check := regexp_replace(v_check, 'auth[.]jwt[[:space:]]*[(][[:space:]]*[)]', '(select auth.jwt())', 'gi');
      v_check := replace(v_check, '__LUMO_CACHED_UID__', '( SELECT auth.uid() AS uid)');
      v_check := replace(v_check, '__LUMO_CACHED_JWT__', '( SELECT auth.jwt() AS jwt)');
    END IF;

    IF v_qual IS DISTINCT FROM r.qual OR v_check IS DISTINCT FROM r.with_check THEN
      v_sql := format('ALTER POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
      IF v_qual IS NOT NULL THEN
        v_sql := v_sql || format(' USING (%s)', v_qual);
      END IF;
      IF v_check IS NOT NULL THEN
        v_sql := v_sql || format(' WITH CHECK (%s)', v_check);
      END IF;
      EXECUTE v_sql;
    END IF;
  END LOOP;
END
$migration$;

-- Remove exact duplicate indexes; preserve the *_created_at_idx versions.
DROP INDEX IF EXISTS public.notifications_user_created_idx;
DROP INDEX IF EXISTS public.stories_user_created_idx;

-- The three INSERT alternatives have only WITH CHECK predicates. Consolidating
-- them with OR preserves the same union of allowed insert rows.
DROP POLICY IF EXISTS "accepted guests can join live sessions" ON public.live_participants;
DROP POLICY IF EXISTS "hosts can join their own live sessions" ON public.live_participants;
DROP POLICY IF EXISTS "viewers can join visible live sessions" ON public.live_participants;
CREATE POLICY "participants join sessions within their audience"
ON public.live_participants
FOR INSERT
TO authenticated
WITH CHECK (
  (
    user_id = (select auth.uid())
    AND role = 'guest'
    AND status = 'joined'
    AND EXISTS (
      SELECT 1
      FROM public.live_guest_invites i
      WHERE i.session_id = live_participants.session_id
        AND i.guest_id = (select auth.uid())
        AND i.status = 'accepted'
    )
  )
  OR
  (
    user_id = (select auth.uid())
    AND role = 'host'
    AND status = 'joined'
    AND EXISTS (
      SELECT 1
      FROM public.live_sessions s
      WHERE s.id = live_participants.session_id
        AND s.host_id = (select auth.uid())
        AND s.status IN ('starting', 'live')
    )
  )
  OR
  (
    user_id = (select auth.uid())
    AND role = 'viewer'
    AND status = 'joined'
    AND EXISTS (
      SELECT 1
      FROM public.live_sessions s
      WHERE s.id = live_participants.session_id
        AND s.status = 'live'
        AND (
          public.is_platform_developer()
          OR s.audience = 'public'
          OR s.host_id = (select auth.uid())
          OR EXISTS (
            SELECT 1
            FROM public.follows f
            WHERE f.follower_id = (select auth.uid())
              AND f.following_id = s.host_id
          )
          OR EXISTS (
            SELECT 1
            FROM public.live_guest_invites i
            WHERE i.session_id = s.id
              AND i.guest_id = (select auth.uid())
              AND i.status = 'accepted'
          )
        )
    )
  )
);

-- Keep the actor-specific UPDATE policies for invitations and stage changes
-- separate: merging their USING and WITH CHECK predicates independently could
-- permit a requester/host or viewer/guest to cross into the other role's
-- transition because PostgreSQL combines permissive predicates independently.
