import React, { Suspense, lazy, useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { ListViewToken } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import PostCard from '../../components/PostCard';
const UniversalForwardModal = lazy(() => import('../../components/UniversalForwardModal'));
import type { ForwardSource } from '../../components/UniversalForwardModal';
import StoriesBar from '../../components/StoriesBar';
import { Alert } from '../../lib/alert';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { POST_SELECT, setLike, toggleLikeLocally } from '../../lib/api';
import { rankFeedPosts } from '../../lib/feed-ranking';
import { getEquippedProfileFrames } from '../../lib/profile-cosmetics';
import type { ProfileFrameSlug } from '../../components/ProfileCosmeticFrame';
import { trackContentOpen } from '../../lib/studio-analytics';
import { colors } from '../../lib/theme';
import { usePreferences } from '../../lib/preferences';
import { getUserFacingError } from '../../lib/user-facing-error';
import type { Post } from '../../lib/types';
import { useThemedStyles } from "../../lib/theme-styles";

type FeedFilter = 'for-you' | 'following';

function getErrorMessage(error: unknown) {
  return getUserFacingError(error, { context: 'load', operation: 'load feed' });
}

export default function Feed() {
  const lumoStyles = useThemedStyles(styles);
  const { session } = useAuth();
  const { palette } = usePreferences();
  const me = session!.user.id;
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<FeedFilter>('for-you');
  const [sensitiveContentMode, setSensitiveContentMode] = useState<'show' | 'blur' | 'hide'>('blur');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [forwardSource, setForwardSource] = useState<ForwardSource | null>(null);
  const [profileFrameSlugs, setProfileFrameSlugs] = useState<Record<string, ProfileFrameSlug>>({});

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 55, minimumViewTime: 250 }).current;
  const onViewableItemsChanged = useRef(
    ({ changed }: { viewableItems: ListViewToken[]; changed: ListViewToken[] }) => {
      changed.forEach(({ item, isViewable }) => {
        if (!isViewable) return;
        const post = item as Post;
        if (post.media_type === 'video' || post.video_url) return;
        void trackContentOpen({ ownerId: post.user_id, viewerId: me, contentId: post.id, contentType: 'post' });
      });
    },
  ).current;

  const load = useCallback(async () => {
    // Saved-post state is secondary UI data. Start it in parallel, but do not
    // let a slow saved_post query block the first feed render.
    const savedPostsPromise = supabase
      .from('saved_post')
      .select('post_id')
      .eq('user_id', me);

    const [
      { data: follows, error: followsError },
      { data: contentSettings, error: contentSettingsError },
    ] = await Promise.all([
      supabase.from('follows').select('following_id').eq('follower_id', me),
      (supabase as any).from('content_preferences')
        .select('recommendations_enabled, sensitive_content_mode')
        .eq('user_id', me)
        .maybeSingle(),
    ]);
    if (followsError) throw followsError;
    if (contentSettingsError) throw contentSettingsError;

    void Promise.resolve(savedPostsPromise)
      .then(({ data: savedRows, error: savedError }) => {
        if (!savedError && savedRows) {
          setSavedPostIds(new Set(savedRows.map((row) => row.post_id)));
        }
      })
      .catch(() => undefined);

    const recommendationsEnabled = contentSettings?.recommendations_enabled ?? true;
    const nextSensitiveMode = contentSettings?.sensitive_content_mode ?? 'blur';
    setSensitiveContentMode(nextSensitiveMode);

    const followingIds = [...new Set((follows ?? []).map((follow) => follow.following_id))];
    const followedIds = [...new Set([me, ...followingIds])];
    if (filter === 'following' && followingIds.length === 0) {
      setPosts([]);
      setProfileFrameSlugs({});
      setLoadError('');
      return;
    }

    let request = (supabase as any).from('posts').select(POST_SELECT)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50);
    if (filter === 'following') {
      request = request.in('user_id', followingIds);
    } else if (!recommendationsEnabled) {
      request = request.in('user_id', followedIds);
    }
    if (nextSensitiveMode === 'hide') {
      request = request.eq('is_sensitive', false);
    }
    const { data, error } = await request;
    if (error) throw error;

    const loadedPosts = (data as unknown as Post[]) ?? [];
    const visiblePosts = filter === 'for-you' && recommendationsEnabled
      ? rankFeedPosts(loadedPosts, followedIds)
      : loadedPosts;
    setPosts(visiblePosts);
    void getEquippedProfileFrames([...new Set(loadedPosts.map((post) => post.user_id))])
      .then((frames) => {
        const next: Record<string, ProfileFrameSlug> = {};
        for (const [userId, frame] of Object.entries(frames)) next[userId] = frame.slug;
        setProfileFrameSlugs(next);
      })
      .catch(() => setProfileFrameSlugs({}));
    setLoadError('');
  }, [filter, me]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    load().catch((error: unknown) => {
      if (active) setLoadError(getErrorMessage(error));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    try { await load(); }
    catch (error) { setLoadError(getErrorMessage(error)); }
    finally { setRefreshing(false); }
  };

  const onLike = (post: Post) => {
    const liked = (post.likes ?? []).some((like) => like.user_id === me);
    setPosts((prev) => prev.map((item) => item.id === post.id ? toggleLikeLocally(item, me) : item));
    setLike(post.id, me, !liked).catch(() => load());
  };

  const onSave = async (post: Post) => {
    const alreadySaved = savedPostIds.has(post.id);
    setSavedPostIds((prev) => {
      const next = new Set(prev);
      if (alreadySaved) next.delete(post.id); else next.add(post.id);
      return next;
    });
    try {
      if (alreadySaved) {
        const { error } = await supabase.from('saved_post').delete().eq('post_id', post.id).eq('user_id', me);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('saved_post').insert({ post_id: post.id, user_id: me });
        if (error) throw error;
      }
    } catch (error) {
      setSavedPostIds((prev) => {
        const next = new Set(prev);
        if (alreadySaved) next.add(post.id); else next.delete(post.id);
        return next;
      });
      Alert.alert('Could not update bookmark', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const onSharePost = (post: Post) => {
    const isVideo = post.media_type === 'video' || Boolean(post.video_url);
    setForwardSource({
      type: 'post', id: post.id, senderLabel: post.profiles?.username ?? 'user',
      chatLabel: 'Lumo post', body: post.caption ?? null,
      messageType: isVideo ? 'video' : 'image', mediaPath: post.media_path ?? null,
      mediaMimeType: post.media_mime_type ?? null,
      mediaFileName: post.media_file_name ?? post.media_path?.split('/').pop() ?? null,
    });
  };

  const onDeletePost = (post: Post) => {
    Alert.alert('Delete this post?', 'This action cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        try {
          const { error } = await supabase.from('posts').delete().eq('id', post.id);
          if (error) throw error;
          setPosts((prev) => prev.filter((item) => item.id !== post.id));
        } catch (error) {
          Alert.alert('Could not delete', error instanceof Error ? error.message : 'Please try again.');
        }
      }},
    ]);
  };

  const header = (
    <View style={lumoStyles.feedHeader}>
      <StoriesBar />
      <View style={lumoStyles.filterRow}>
        <Pressable onPress={() => setFilter('for-you')} accessibilityRole="tab"
          accessibilityState={{ selected: filter === 'for-you' }}
          style={[lumoStyles.filterTab, { backgroundColor: filter === 'for-you' ? palette.surfaceRaised : palette.surface, borderColor: filter === 'for-you' ? palette.accent : palette.border }]}>
          <Ionicons name="sparkles" size={15} color={filter === 'for-you' ? palette.text : palette.muted} />
          <Text style={[lumoStyles.filterText, { color: filter === 'for-you' ? palette.text : palette.muted }]}>For you</Text>
        </Pressable>
        <Pressable onPress={() => setFilter('following')} accessibilityRole="tab"
          accessibilityState={{ selected: filter === 'following' }}
          style={[lumoStyles.filterTab, { backgroundColor: filter === 'following' ? palette.surfaceRaised : palette.surface, borderColor: filter === 'following' ? palette.accent : palette.border }]}>
          <Ionicons name="people-outline" size={16} color={filter === 'following' ? palette.text : palette.muted} />
          <Text style={[lumoStyles.filterText, { color: filter === 'following' ? palette.text : palette.muted }]}>Following</Text>
        </Pressable>
      </View>
    </View>
  );

  if (loading) return <View style={[lumoStyles.center, { backgroundColor: palette.bg }]}><ActivityIndicator color={palette.accent} size="small" /></View>;

  return (
    <>
      <FlatList
        data={posts}
        keyExtractor={(post) => post.id}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <PostCard post={item} autoPlayVideo={false} myId={me} profileFrameSlug={profileFrameSlugs[item.user_id]} sensitiveContentMode={sensitiveContentMode} onLike={onLike}
            onOpenComments={(post) => router.push('/post/' + post.id)}
            onOpenUser={(id) => router.push(id === me ? '/profile' : '/user/' + id)}
            isSaved={savedPostIds.has(item.id)} onSave={onSave} onDeletePost={onDeletePost}
            onShare={onSharePost}
            onOpenVideo={(post) => router.push(('/post-viewer/' + post.id) as any)} />
        )}
        ListEmptyComponent={
          <View style={lumoStyles.empty}>
            <Ionicons name={loadError ? 'cloud-offline-outline' : 'layers-outline'} size={28} color={palette.muted} />
            <Text style={[lumoStyles.emptyTitle, { color: palette.text }]}>{loadError ? 'Feed unavailable' : filter === 'following' ? 'No posts from your circle yet' : 'Nothing new yet'}</Text>
            <Text style={[lumoStyles.emptyText, { color: palette.muted }]}>{loadError ? loadError : filter === 'following' ? 'Follow people to see their posts here.' : 'New posts from the LUMO community will appear here.'}</Text>
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.accent} colors={[palette.accent]} />}
        style={[lumoStyles.list, { backgroundColor: palette.bg }]} contentContainerStyle={lumoStyles.listContent} showsVerticalScrollIndicator={false}
      />
      {forwardSource ? (
        <Suspense fallback={null}>
          <UniversalForwardModal
            visible
            userId={me}
            source={forwardSource}
            onClose={() => setForwardSource(null)}
            onSuccess={() => setForwardSource(null)}
          />
        </Suspense>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  list: { backgroundColor: colors.bg },
  listContent: { paddingBottom: 24, flexGrow: 1 },
  feedHeader: { paddingTop: 4, paddingBottom: 2 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, maxWidth: 960, width: '100%', alignSelf: 'center' },
  filterTab: { flex: 1, minWidth: 0, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  filterTabActive: { backgroundColor: colors.surfaceRaised, borderColor: colors.accent },
  filterText: { flexShrink: 1, color: colors.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.1 },
  filterTextActive: { color: colors.text },
  empty: { flex: 1, paddingHorizontal: 32, paddingVertical: 52, alignItems: 'center', justifyContent: 'center', gap: 10 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center' },
  emptyText: { color: colors.muted, textAlign: 'center', lineHeight: 20, maxWidth: 320 },
});
