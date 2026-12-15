import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type StoryRow = {
  id: string;
  user_id: string;
  created_at: string;
  media_path: string | null;
  image_url: string | null;
  video_url: string | null;
  media_type: 'image' | 'video' | null;
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function publicImagesPath(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const marker = '/storage/v1/object/public/images/';
    const index = parsed.pathname.indexOf(marker);
    if (index < 0) return null;
    return decodeURIComponent(parsed.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

function getServiceKey() {
  const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (secretKeys) {
    try {
      const parsed = JSON.parse(secretKeys) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // Fall back to the legacy service-role environment variable.
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const authorization = req.headers.get('Authorization');
  const url = Deno.env.get('SUPABASE_URL');
  const publishableKeys = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? (() => {
    try {
      return publishableKeys ? JSON.parse(publishableKeys).default : '';
    } catch {
      return '';
    }
  })();
  const serviceKey = getServiceKey();

  if (!authorization || !url || !anonKey || !serviceKey) {
    return json({ error: 'Missing authentication or server configuration.' }, 401);
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  const user = authData?.user;

  if (authError || !user) return json({ error: 'Authentication required.' }, 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: preferences, error: preferencesError } = await admin
    .from('story_preferences')
    .select('archive_enabled')
    .eq('user_id', user.id)
    .maybeSingle();

  if (preferencesError) return json({ error: 'Could not read story preferences.' }, 500);
  const archiveEnabled = preferences?.archive_enabled ?? true;

  const { data: stories, error: storiesError } = await admin
    .from('stories')
    .select('id, user_id, created_at, media_path, image_url, video_url, media_type')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(500);

  if (storiesError) return json({ error: 'Could not load your stories.' }, 500);

  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  let migrated = 0;
  let deletedExpired = 0;
  let publicCopiesRemoved = 0;
  let skipped = 0;
  let failures = 0;

  for (const story of (stories ?? []) as StoryRow[]) {
    const isExpired = new Date(story.created_at).getTime() < cutoff;
    const path = story.media_path || publicImagesPath(story.image_url) || publicImagesPath(story.video_url);

    if (isExpired && !archiveEnabled) {
      if (path && path.startsWith(user.id + '/')) {
        await admin.storage.from('images').remove([path]);
        await admin.storage.from('story-media').remove([path]);
      }
      const { error: deleteError } = await admin
        .from('stories')
        .delete()
        .eq('id', story.id)
        .eq('user_id', user.id);
      if (deleteError) failures += 1;
      else deletedExpired += 1;
      continue;
    }

    if (!path || !path.startsWith(user.id + '/')) {
      skipped += 1;
      continue;
    }

    // Rows with no public URL are already using the private bucket. This also
    // retries removal of any legacy public copy left by an interrupted run.
    if (!story.image_url && !story.video_url) {
      const { error: cleanupError } = await admin.storage.from('images').remove([path]);
      if (!cleanupError) publicCopiesRemoved += 1;
      else failures += 1;
      continue;
    }

    const { data: oldFile, error: downloadError } = await admin.storage
      .from('images')
      .download(path);

    if (downloadError || !oldFile) {
      failures += 1;
      continue;
    }

    const contentType = oldFile.type ||
      (story.media_type === 'video' ? 'video/mp4' : 'image/jpeg');

    const { error: uploadError } = await admin.storage.from('story-media').upload(
      path,
      oldFile,
      { upsert: true, contentType },
    );

    if (uploadError) {
      failures += 1;
      continue;
    }

    const { error: updateError } = await admin
      .from('stories')
      .update({
        media_path: path,
        image_url: null,
        video_url: null,
      })
      .eq('id', story.id)
      .eq('user_id', user.id);

    if (updateError) {
      await admin.storage.from('story-media').remove([path]);
      failures += 1;
      continue;
    }

    migrated += 1;

    const { error: removeError } = await admin.storage.from('images').remove([path]);
    if (!removeError) publicCopiesRemoved += 1;
    else failures += 1;
  }

  return json({
    migrated,
    deletedExpired,
    publicCopiesRemoved,
    skipped,
    failures,
    archiveEnabled,
  });
});
