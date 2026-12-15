import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { LumoModulePage, LumoPanel } from '../components/LumoModulePage';
import { Alert } from '../lib/alert';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { t } from '../lib/localization';
import { usePreferences } from '../lib/preferences';
import { getUserFacingError } from '../lib/user-facing-error';

type TabKey = 'collections' | 'notes' | 'moments';
type Audience = 'public' | 'followers' | 'close_circle' | 'private';
type FormKind = 'collection' | 'note' | 'moment' | null;

type SpacePost = {
  id: string;
  user_id: string;
  image_url: string | null;
  video_url?: string | null;
  media_type?: string | null;
  caption?: string | null;
  created_at?: string;
};

type Collection = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  created_at: string;
};

type CollectionItem = {
  id: string;
  collection_id: string;
  post_id: string;
  position: number;
  posts: SpacePost | null;
};

type Note = {
  id: string;
  user_id: string;
  body: string;
  audience: Audience;
  created_at: string;
  expires_at: string;
};

type Moment = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  audience: Audience;
  created_at: string;
  updated_at: string;
};

type MomentItem = {
  id: string;
  moment_id: string;
  post_id: string;
  position: number;
  posts: SpacePost | null;
};

type ProfileMini = {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

const AUDIENCES: { key: Audience; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'public', label: 'Everyone', icon: 'globe-outline' },
  { key: 'followers', label: 'Followers', icon: 'people-outline' },
  { key: 'close_circle', label: 'Close Circle', icon: 'heart-outline' },
  { key: 'private', label: 'Only me', icon: 'lock-closed-outline' },
];
const NOTE_AUDIENCES = AUDIENCES.filter((item) => item.key !== 'public');

function audienceLabel(value: Audience, locale: Parameters<typeof t>[0]) {
  const label = AUDIENCES.find((item) => item.key === value)?.label ?? 'Only me';
  return t(locale, label);
}

function getImage(post: SpacePost | null | undefined) {
  return post?.image_url || null;
}

export default function YourSpaceScreen() {
  const { session } = useAuth();
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const me = session?.user?.id ?? '';
  const [tab, setTab] = useState<TabKey>('collections');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [collections, setCollections] = useState<Collection[]>([]);
  const [collectionItems, setCollectionItems] = useState<CollectionItem[]>([]);
  const [savedPosts, setSavedPosts] = useState<SpacePost[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [moments, setMoments] = useState<Moment[]>([]);
  const [momentItems, setMomentItems] = useState<MomentItem[]>([]);
  const [ownPosts, setOwnPosts] = useState<SpacePost[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileMini>>({});
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [selectedMomentId, setSelectedMomentId] = useState<string | null>(null);

  const [formKind, setFormKind] = useState<FormKind>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formAudience, setFormAudience] = useState<Audience>('followers');

  const loadSpace = useCallback(async () => {
    if (!me) {
      setCollections([]);
      setCollectionItems([]);
      setSavedPosts([]);
      setNotes([]);
      setMoments([]);
      setMomentItems([]);
      setOwnPosts([]);
      setProfiles({});
      setLoading(false);
      return;
    }

    const now = new Date().toISOString();
    const [collectionResult, savedResult, postResult, noteResult, momentResult] = await Promise.all([
      (supabase as any).from('saved_collections')
        .select('id,user_id,name,description,created_at')
        .eq('user_id', me)
        .order('created_at', { ascending: false }),
      (supabase as any).from('saved_post')
        .select('post_id,posts(id,user_id,image_url,video_url,media_type,caption,created_at)')
        .eq('user_id', me)
        .order('created_at', { ascending: false }),
      (supabase as any).from('posts')
        .select('id,user_id,image_url,video_url,media_type,caption,created_at')
        .eq('user_id', me)
        .order('created_at', { ascending: false })
        .limit(80),
      (supabase as any).from('user_notes')
        .select('id,user_id,body,audience,created_at,expires_at')
        .gt('expires_at', now)
        .order('created_at', { ascending: false })
        .limit(80),
      (supabase as any).from('moments')
        .select('id,user_id,title,description,audience,created_at,updated_at')
        .order('updated_at', { ascending: false })
        .limit(60),
    ]);

    const firstError = collectionResult.error || savedResult.error || postResult.error || noteResult.error || momentResult.error;
    if (firstError) throw firstError;

    const nextCollections = (collectionResult.data ?? []) as Collection[];
    const nextSavedPosts = ((savedResult.data ?? []) as { posts: SpacePost | null }[])
      .map((row) => row.posts)
      .filter((post): post is SpacePost => !!post?.id);
    const nextNotes = (noteResult.data ?? []) as Note[];
    const nextMoments = (momentResult.data ?? []) as Moment[];
    const nextOwnPosts = (postResult.data ?? []) as SpacePost[];

    const collectionIds = nextCollections.map((item) => item.id);
    const momentIds = nextMoments.map((item) => item.id);
    const [collectionItemsResult, momentItemsResult] = await Promise.all([
      collectionIds.length
        ? (supabase as any).from('saved_collection_items')
            .select('id,collection_id,post_id,position,posts(id,user_id,image_url,video_url,media_type,caption,created_at)')
            .in('collection_id', collectionIds)
            .order('position', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      momentIds.length
        ? (supabase as any).from('moment_items')
            .select('id,moment_id,post_id,position,posts(id,user_id,image_url,video_url,media_type,caption,created_at)')
            .in('moment_id', momentIds)
            .order('position', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (collectionItemsResult.error) throw collectionItemsResult.error;
    if (momentItemsResult.error) throw momentItemsResult.error;

    const nextCollectionItems = (collectionItemsResult.data ?? []) as CollectionItem[];
    const nextMomentItems = (momentItemsResult.data ?? []) as MomentItem[];
    const authorIds = [...new Set([
      ...nextNotes.map((item) => item.user_id),
      ...nextMoments.map((item) => item.user_id),
    ])];
    let profileMap: Record<string, ProfileMini> = {};
    if (authorIds.length) {
      const { data: authorRows, error: authorError } = await (supabase as any)
        .from('profiles')
        .select('id,username,full_name,avatar_url')
        .in('id', authorIds);
      if (authorError) throw authorError;
      profileMap = Object.fromEntries(((authorRows ?? []) as ProfileMini[]).map((item) => [item.id, item]));
    }

    setCollections(nextCollections);
    setCollectionItems(nextCollectionItems);
    setSavedPosts(nextSavedPosts);
    setNotes(nextNotes);
    setMoments(nextMoments);
    setMomentItems(nextMomentItems);
    setOwnPosts(nextOwnPosts);
    setProfiles(profileMap);
    setErrorText('');
  }, [me]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    loadSpace().catch((error: unknown) => {
      if (active) setErrorText(getUserFacingError(error, { context: 'load', operation: 'load your space' }));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [loadSpace]));

  const selectedCollection = useMemo(
    () => collections.find((item) => item.id === selectedCollectionId) ?? null,
    [collections, selectedCollectionId],
  );
  const selectedMoment = useMemo(
    () => moments.find((item) => item.id === selectedMomentId) ?? null,
    [moments, selectedMomentId],
  );
  const selectedCollectionItems = useMemo(
    () => collectionItems.filter((item) => item.collection_id === selectedCollectionId),
    [collectionItems, selectedCollectionId],
  );
  const selectedMomentItems = useMemo(
    () => momentItems.filter((item) => item.moment_id === selectedMomentId),
    [momentItems, selectedMomentId],
  );
  const savedPostIdsInCollection = useMemo(
    () => new Set(selectedCollectionItems.map((item) => item.post_id)),
    [selectedCollectionItems],
  );
  const momentPostIds = useMemo(
    () => new Set(selectedMomentItems.map((item) => item.post_id)),
    [selectedMomentItems],
  );

  const closeForm = () => {
    setFormKind(null);
    setFormTitle('');
    setFormDescription('');
    setFormBody('');
    setFormAudience('followers');
  };

  const openForm = (kind: Exclude<FormKind, null>) => {
    setFormKind(kind);
    setFormTitle('');
    setFormDescription('');
    setFormBody('');
    setFormAudience(kind === 'moment' ? 'public' : 'followers');
  };

  const submitForm = async () => {
    if (!me || saving || !formKind) return;
    const title = formTitle.trim();
    const description = formDescription.trim();
    const body = formBody.trim();

    if (formKind === 'collection' && !title) {
      setErrorText('Add a name for this collection.');
      return;
    }
    if (formKind === 'note' && (!body || body.length > 80)) {
      setErrorText(t(locale, 'A note must contain between 1 and 80 characters.'));
      return;
    }
    if (formKind === 'moment' && !title) {
      setErrorText(t(locale, 'Add a title for this moment.'));
      return;
    }

    setSaving(true);
    try {
      if (formKind === 'collection') {
        const { error } = await (supabase as any).from('saved_collections').insert({
          user_id: me,
          name: title.slice(0, 48),
          description: description ? description.slice(0, 140) : null,
        });
        if (error) throw error;
      } else if (formKind === 'note') {
        const { error } = await (supabase as any).from('user_notes').insert({
          user_id: me,
          body,
          audience: formAudience,
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        });
        if (error) throw error;
      } else {
        const { data, error } = await (supabase as any).from('moments').insert({
          user_id: me,
          title: title.slice(0, 48),
          description: description ? description.slice(0, 160) : null,
          audience: formAudience,
        }).select('id').single();
        if (error) throw error;
        setSelectedMomentId(data?.id ?? null);
      }
      closeForm();
      await loadSpace();
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: 'save', operation: 'save your space item' }));
    } finally {
      setSaving(false);
    }
  };

  const addSavedPostToCollection = async (post: SpacePost) => {
    if (!selectedCollection || saving || savedPostIdsInCollection.has(post.id)) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any).from('saved_collection_items').insert({
        collection_id: selectedCollection.id,
        post_id: post.id,
        position: selectedCollectionItems.length,
      });
      if (error) throw error;
      await loadSpace();
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: 'save', operation: 'add post to collection' }));
    } finally {
      setSaving(false);
    }
  };

  const removeCollectionItem = async (item: CollectionItem) => {
    if (saving) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any).from('saved_collection_items').delete().eq('id', item.id);
      if (error) throw error;
      await loadSpace();
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: 'save', operation: 'remove post from collection' }));
    } finally {
      setSaving(false);
    }
  };

  const addPostToMoment = async (post: SpacePost) => {
    if (!selectedMoment || selectedMoment.user_id !== me || saving || momentPostIds.has(post.id)) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any).from('moment_items').insert({
        moment_id: selectedMoment.id,
        post_id: post.id,
        position: selectedMomentItems.length,
      });
      if (error) throw error;
      await loadSpace();
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: 'save', operation: 'add post to moment' }));
    } finally {
      setSaving(false);
    }
  };

  const removeMomentItem = async (item: MomentItem) => {
    if (saving || !selectedMoment || selectedMoment.user_id !== me) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any).from('moment_items').delete().eq('id', item.id);
      if (error) throw error;
      await loadSpace();
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: 'save', operation: 'remove post from moment' }));
    } finally {
      setSaving(false);
    }
  };

  const deleteNote = (note: Note) => {
    if (note.user_id !== me) return;
    Alert.alert(t(locale, 'Delete note?'), t(locale, 'This note will disappear from your space.'), [
      { text: t(locale, 'Cancel'), style: 'cancel' },
      {
        text: t(locale, 'Delete'),
        style: 'destructive',
        onPress: async () => {
          const { error } = await (supabase as any).from('user_notes').delete().eq('id', note.id).eq('user_id', me);
          if (error) setErrorText(getUserFacingError(error, { context: 'save', operation: 'delete note' }));
          else await loadSpace();
        },
      },
    ]);
  };

  const deleteMoment = () => {
    if (!selectedMoment || selectedMoment.user_id !== me || saving) return;
    Alert.alert(t(locale, 'Delete moment?'), t(locale, 'The moment and its post references will be removed. Original posts stay untouched.'), [
      { text: t(locale, 'Cancel'), style: 'cancel' },
      {
        text: t(locale, 'Delete'),
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            const { error: itemsError } = await (supabase as any).from('moment_items').delete().eq('moment_id', selectedMoment.id);
            if (itemsError) throw itemsError;
            const { error } = await (supabase as any).from('moments').delete().eq('id', selectedMoment.id).eq('user_id', me);
            if (error) throw error;
            setSelectedMomentId(null);
            await loadSpace();
          } catch (error) {
            setErrorText(getUserFacingError(error, { context: 'save', operation: 'delete moment' }));
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const deleteCollection = () => {
    if (!selectedCollection || saving) return;
    Alert.alert(t(locale, 'Delete collection?'), t(locale, 'The collection and its saved-post links will be removed. Saved posts stay in your library.'), [
      { text: t(locale, 'Cancel'), style: 'cancel' },
      {
        text: t(locale, 'Delete'),
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            const { error: itemsError } = await (supabase as any).from('saved_collection_items').delete().eq('collection_id', selectedCollection.id);
            if (itemsError) throw itemsError;
            const { error } = await (supabase as any).from('saved_collections').delete().eq('id', selectedCollection.id).eq('user_id', me);
            if (error) throw error;
            setSelectedCollectionId(null);
            await loadSpace();
          } catch (error) {
            setErrorText(getUserFacingError(error, { context: 'save', operation: 'delete collection' }));
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  };

  const tabItems: { key: TabKey; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
    { key: 'collections', label: 'Collections', icon: 'bookmark-outline' },
    { key: 'notes', label: 'Notes', icon: 'chatbubble-ellipses-outline' },
    { key: 'moments', label: 'Moments', icon: 'albums-outline' },
  ];

  const muted = palette.muted;
  const text = palette.text;
  const accent = palette.accentStrong;
  const border = palette.border;

  return (
    <LumoModulePage
      eyebrow={t(locale, 'Lumo / Personal')}
      title={t(locale, 'Your Space')}
      description={t(locale, 'Curate what matters, share a quick note, and bring your posts together into moments.')}
      iconName="layers-outline"
    >
      <Pressable
        onPress={() => router.push('/lumo/id')}
        accessibilityRole="button"
        accessibilityLabel={t(locale, 'LUMO ID')}
        style={({ pressed }) => [
          {
            minHeight: 66,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 13,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.surface,
          },
          pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View style={{
          width: 40,
          height: 40,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: palette.surfaceRaised,
        }}>
          <Ionicons name="person-circle-outline" size={20} color={palette.accentStrong} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: palette.text, fontSize: 13, fontWeight: '900' }}>
            {t(locale, 'LUMO ID')}
          </Text>
          <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 16 }}>
            {t(locale, 'One stable identity for your profile.')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={palette.muted} />
      </Pressable>
      <Pressable
        onPress={() => router.push('/lumo/recap')}
        accessibilityRole="button"
        accessibilityLabel={t(locale, 'LUMO Recap')}
        style={({ pressed }) => [
          {
            minHeight: 66,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 13,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.surface,
          },
          pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View style={{
          width: 40,
          height: 40,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: palette.surfaceRaised,
        }}>
          <Ionicons name="pulse-outline" size={20} color={palette.accentStrong} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: palette.text, fontSize: 13, fontWeight: '900' }}>
            {t(locale, 'LUMO Recap')}
          </Text>
          <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 16 }}>
            {t(locale, 'Your weekly activity at a glance.')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={palette.muted} />
      </Pressable>
      <Pressable
        onPress={() => router.push('/lumo/series')}
        accessibilityRole="button"
        accessibilityLabel={t(locale, 'LUMO Series')}
        style={({ pressed }) => [
          {
            minHeight: 66,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 13,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: palette.border,
            backgroundColor: palette.surface,
          },
          pressed && { opacity: 0.78, transform: [{ scale: 0.99 }] },
        ]}
      >
        <View style={{
          width: 40,
          height: 40,
          borderRadius: 13,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: palette.surfaceRaised,
        }}>
          <Ionicons name="albums-outline" size={20} color={palette.accentStrong} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ color: palette.text, fontSize: 13, fontWeight: '900' }}>
            {t(locale, 'LUMO Series')}
          </Text>
          <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 16 }}>
            {t(locale, 'Organize your posts into ordered episodes.')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={palette.muted} />
      </Pressable>
      <View style={[styles.tabBar, { backgroundColor: palette.surface, borderColor: border }]}>
        {tabItems.map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.tabButton, active && { backgroundColor: palette.surfaceRaised, borderColor: border }]}
              onPress={() => {
                setTab(item.key);
                setSelectedCollectionId(null);
                setSelectedMomentId(null);
                setErrorText('');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={item.icon} size={17} color={active ? accent : muted} />
              <Text style={[styles.tabText, { color: active ? text : muted }]}>{t(locale, item.label)}</Text>
            </Pressable>
          );
        })}
      </View>

      {errorText ? <Text style={[styles.errorText, { color: palette.danger }]}>{errorText}</Text> : null}
      {loading ? (
        <LumoPanel style={styles.loadingPanel}>
          <ActivityIndicator color={accent} />
          <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Loading your space…')}</Text>
        </LumoPanel>
      ) : null}

      {!loading && tab === 'collections' ? (
        selectedCollection ? (
          <View style={styles.sectionStack}>
            <View style={styles.detailHeader}>
              <View style={styles.detailCopy}>
                <Text style={[styles.sectionEyebrow, { color: muted }]}>{t(locale, 'COLLECTION')}</Text>
                <Text style={[styles.detailTitle, { color: text }]}>{selectedCollection.name}</Text>
                {selectedCollection.description ? <Text style={[styles.mutedText, { color: muted }]}>{selectedCollection.description}</Text> : null}
                <Text style={[styles.mutedText, { color: muted }]}>{selectedCollectionItems.length} {t(locale, 'saved posts')}</Text>
              </View>
              <Pressable onPress={() => setSelectedCollectionId(null)} style={[styles.iconButton, { borderColor: border }]} accessibilityRole="button" accessibilityLabel={t(locale, 'Back to collections')}>
                <Ionicons name="arrow-back" size={18} color={text} />
              </Pressable>
            </View>
            {selectedCollectionItems.length ? selectedCollectionItems.map((item) => (
              <PostLinkRow
                key={item.id}
                post={item.posts}
                palette={palette}
                locale={locale}
                trailing={
                  <Pressable onPress={() => void removeCollectionItem(item)} style={styles.smallIconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Remove from collection')}>
                    <Ionicons name="close" size={18} color={muted} />
                  </Pressable>
                }
                onPress={() => item.posts?.id && router.push(`/post-viewer/${item.posts.id}`)}
              />
            )) : (
              <LumoPanel style={styles.emptyPanel}>
                <Ionicons name="bookmark-outline" size={25} color={muted} />
                <Text style={[styles.emptyTitle, { color: text }]}>{t(locale, 'A clean slate')}</Text>
                <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Add any post you have already saved to start this collection.')}</Text>
              </LumoPanel>
            )}
            <Text style={[styles.sectionLabel, { color: muted }]}>{t(locale, 'ADD FROM YOUR SAVED POSTS')}</Text>
            {savedPosts.filter((post) => !savedPostIdsInCollection.has(post.id)).map((post) => (
              <PostLinkRow
                key={post.id}
                post={post}
                palette={palette}
                locale={locale}
                trailing={
                  <Pressable onPress={() => void addSavedPostToCollection(post)} disabled={saving} style={[styles.addButton, { backgroundColor: palette.accent }]} accessibilityRole="button">
                    <Ionicons name="add" size={16} color={palette.bg} />
                    <Text style={[styles.addButtonText, { color: palette.bg }]}>{t(locale, 'Add')}</Text>
                  </Pressable>
                }
                onPress={() => router.push(`/post-viewer/${post.id}`)}
              />
            ))}
            {!savedPosts.length ? <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Save a post from the feed or profile before adding it here.')}</Text> : null}
            <Pressable style={[styles.destructiveButton, { borderColor: palette.danger }]} onPress={deleteCollection}>
              <Ionicons name="trash-outline" size={16} color={palette.danger} />
              <Text style={[styles.destructiveText, { color: palette.danger }]}>{t(locale, 'Delete collection')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.sectionStack}>
            <View style={styles.sectionHeadingRow}>
              <View style={styles.detailCopy}>
                <Text style={[styles.sectionEyebrow, { color: muted }]}>{t(locale, 'CURATED LIBRARY')}</Text>
                <Text style={[styles.sectionTitle, { color: text }]}>{t(locale, 'Saved with intention')}</Text>
                <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Your collections point to saved posts. Media is never duplicated.')}</Text>
              </View>
              <Pressable onPress={() => openForm('collection')} style={[styles.primaryButton, { backgroundColor: palette.accent }]}>
                <Ionicons name="add" size={17} color={palette.bg} />
                <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, 'New')}</Text>
              </Pressable>
            </View>
            {collections.length ? collections.map((collection) => {
              const items = collectionItems.filter((item) => item.collection_id === collection.id);
              const preview = items.find((item) => item.posts?.image_url)?.posts;
              return (
                <Pressable key={collection.id} onPress={() => setSelectedCollectionId(collection.id)} style={[styles.collectionCard, { backgroundColor: palette.surface, borderColor: border }]}>
                  <View style={[styles.collectionPreview, { backgroundColor: palette.surfaceRaised }]}>
                    {getImage(preview) ? <Image source={{ uri: getImage(preview)! }} style={styles.collectionPreviewImage} /> : <Ionicons name="bookmark-outline" size={26} color={muted} />}
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={[styles.rowTitle, { color: text }]} numberOfLines={1}>{collection.name}</Text>
                    <Text style={[styles.mutedText, { color: muted }]} numberOfLines={2}>{collection.description || t(locale, 'A private collection of saved posts')}</Text>
                    <Text style={[styles.countText, { color: accent }]}>{items.length} {t(locale, 'POSTS')}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={muted} />
                </Pressable>
              );
            }) : (
              <LumoPanel style={styles.emptyPanel}>
                <Ionicons name="bookmark-outline" size={28} color={muted} />
                <Text style={[styles.emptyTitle, { color: text }]}>{t(locale, 'No collections yet')}</Text>
                <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Create a collection, then add posts from your saved library.')}</Text>
                <Pressable onPress={() => openForm('collection')} style={[styles.primaryButton, { backgroundColor: palette.accent }]}>
                  <Ionicons name="add" size={17} color={palette.bg} />
                  <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, 'Create collection')}</Text>
                </Pressable>
              </LumoPanel>
            )}
          </View>
        )
      ) : null}

      {!loading && tab === 'notes' ? (
        <View style={styles.sectionStack}>
          <View style={styles.sectionHeadingRow}>
            <View style={styles.detailCopy}>
              <Text style={[styles.sectionEyebrow, { color: muted }]}>{t(locale, 'QUICK THOUGHTS')}</Text>
              <Text style={[styles.sectionTitle, { color: text }]}>{t(locale, 'Notes that fade')}</Text>
              <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Short updates, visible to the audience you choose, and automatically expire after 24 hours.')}</Text>
            </View>
            <Pressable onPress={() => openForm('note')} style={[styles.primaryButton, { backgroundColor: palette.accent }]}>
              <Ionicons name="add" size={17} color={palette.bg} />
              <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, 'Write')}</Text>
            </Pressable>
          </View>
          {notes.length ? notes.map((note) => {
            const author = profiles[note.user_id];
            const hours = Math.max(0, Math.ceil((new Date(note.expires_at).getTime() - Date.now()) / 3_600_000));
            const mine = note.user_id === me;
            return (
              <LumoPanel key={note.id} style={styles.noteCard}>
                <View style={styles.noteMeta}>
                  <View style={styles.noteAvatar}>
                    <Text style={[styles.noteAvatarText, { color: accent }]}>{(author?.username || author?.full_name || 'L').slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={[styles.rowTitle, { color: text }]}>{mine ? t(locale, 'Your note') : `@${author?.username ?? 'member'}`}</Text>
                    <Text style={[styles.mutedText, { color: muted }]}>{audienceLabel(note.audience, locale)} · {t(locale, '{hours}h left').replace('{hours}', String(hours))}</Text>
                  </View>
                  {mine ? (
                    <Pressable onPress={() => deleteNote(note)} style={styles.smallIconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Delete note')}>
                      <Ionicons name="trash-outline" size={17} color={muted} />
                    </Pressable>
                  ) : null}
                </View>
                <Text style={[styles.noteBody, { color: text }]}>{note.body}</Text>
              </LumoPanel>
            );
          }) : (
            <LumoPanel style={styles.emptyPanel}>
              <Ionicons name="chatbubble-ellipses-outline" size={28} color={muted} />
              <Text style={[styles.emptyTitle, { color: text }]}>{t(locale, 'Nothing here right now')}</Text>
              <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Add an 80-character note. It disappears automatically after a day.')}</Text>
              <Pressable onPress={() => openForm('note')} style={[styles.primaryButton, { backgroundColor: palette.accent }]}>
                <Ionicons name="add" size={17} color={palette.bg} />
                <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, 'Write a note')}</Text>
              </Pressable>
            </LumoPanel>
          )}
        </View>
      ) : null}

      {!loading && tab === 'moments' ? (
        selectedMoment ? (
          <View style={styles.sectionStack}>
            <View style={styles.detailHeader}>
              <View style={styles.detailCopy}>
                <Text style={[styles.sectionEyebrow, { color: muted }]}>{t(locale, 'MOMENT')}</Text>
                <Text style={[styles.detailTitle, { color: text }]}>{selectedMoment.title}</Text>
                {selectedMoment.description ? <Text style={[styles.mutedText, { color: muted }]}>{selectedMoment.description}</Text> : null}
                <Text style={[styles.mutedText, { color: muted }]}>{audienceLabel(selectedMoment.audience, locale)} · {selectedMomentItems.length} {t(locale, 'posts')}</Text>
              </View>
              <Pressable onPress={() => setSelectedMomentId(null)} style={[styles.iconButton, { borderColor: border }]} accessibilityRole="button" accessibilityLabel={t(locale, 'Back to moments')}>
                <Ionicons name="arrow-back" size={18} color={text} />
              </Pressable>
            </View>
            {selectedMomentItems.length ? selectedMomentItems.map((item) => (
              <PostLinkRow
                key={item.id}
                post={item.posts}
                palette={palette}
                locale={locale}
                trailing={selectedMoment.user_id === me ? (
                  <Pressable onPress={() => void removeMomentItem(item)} style={styles.smallIconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Remove from moment')}>
                    <Ionicons name="close" size={18} color={muted} />
                  </Pressable>
                ) : null}
                onPress={() => item.posts?.id && router.push(`/post-viewer/${item.posts.id}`)}
              />
            )) : (
              <LumoPanel style={styles.emptyPanel}>
                <Ionicons name="albums-outline" size={27} color={muted} />
                <Text style={[styles.emptyTitle, { color: text }]}>{t(locale, 'This moment is waiting')}</Text>
                <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Bring together posts that belong to this story.')}</Text>
              </LumoPanel>
            )}
            {selectedMoment.user_id === me ? (
              <>
                <Text style={[styles.sectionLabel, { color: muted }]}>{t(locale, 'ADD ONE OF YOUR POSTS')}</Text>
                {ownPosts.filter((post) => !momentPostIds.has(post.id)).map((post) => (
                  <PostLinkRow
                    key={post.id}
                    post={post}
                    palette={palette}
                    locale={locale}
                    trailing={
                      <Pressable onPress={() => void addPostToMoment(post)} disabled={saving} style={[styles.addButton, { backgroundColor: palette.accent }]} accessibilityRole="button">
                        <Ionicons name="add" size={16} color={palette.bg} />
                        <Text style={[styles.addButtonText, { color: palette.bg }]}>{t(locale, 'Add')}</Text>
                      </Pressable>
                    }
                    onPress={() => router.push(`/post-viewer/${post.id}`)}
                  />
                ))}
                <Pressable style={[styles.destructiveButton, { borderColor: palette.danger }]} onPress={deleteMoment}>
                  <Ionicons name="trash-outline" size={16} color={palette.danger} />
                  <Text style={[styles.destructiveText, { color: palette.danger }]}>{t(locale, 'Delete moment')}</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        ) : (
          <View style={styles.sectionStack}>
            <View style={styles.sectionHeadingRow}>
              <View style={styles.detailCopy}>
                <Text style={[styles.sectionEyebrow, { color: muted }]}>{t(locale, 'STORY COLLECTIONS')}</Text>
                <Text style={[styles.sectionTitle, { color: text }]}>{t(locale, 'Moments')}</Text>
                <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Group existing posts into a lasting story. Audience settings apply to the moment and its items.')}</Text>
              </View>
              <Pressable onPress={() => openForm('moment')} style={[styles.primaryButton, { backgroundColor: palette.accent }]}>
                <Ionicons name="add" size={17} color={palette.bg} />
                <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, 'New')}</Text>
              </Pressable>
            </View>
            {moments.length ? moments.map((moment) => {
              const items = momentItems.filter((item) => item.moment_id === moment.id);
              const preview = items.find((item) => item.posts?.image_url)?.posts;
              const author = profiles[moment.user_id];
              return (
                <Pressable key={moment.id} onPress={() => setSelectedMomentId(moment.id)} style={[styles.collectionCard, { backgroundColor: palette.surface, borderColor: border }]}>
                  <View style={[styles.collectionPreview, { backgroundColor: palette.surfaceRaised }]}>
                    {getImage(preview) ? <Image source={{ uri: getImage(preview)! }} style={styles.collectionPreviewImage} /> : <Ionicons name="albums-outline" size={26} color={muted} />}
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={[styles.rowTitle, { color: text }]} numberOfLines={1}>{moment.title}</Text>
                    <Text style={[styles.mutedText, { color: muted }]} numberOfLines={1}>{moment.user_id === me ? t(locale, 'Your moment') : `@${author?.username ?? 'member'}`} · {audienceLabel(moment.audience, locale)}</Text>
                    <Text style={[styles.countText, { color: accent }]}>{items.length} {t(locale, 'POSTS')}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={muted} />
                </Pressable>
              );
            }) : (
              <LumoPanel style={styles.emptyPanel}>
                <Ionicons name="albums-outline" size={28} color={muted} />
                <Text style={[styles.emptyTitle, { color: text }]}>{t(locale, 'No moments yet')}</Text>
                <Text style={[styles.mutedText, { color: muted }]}>{t(locale, 'Create a moment and add posts without uploading another copy of the media.')}</Text>
                <Pressable onPress={() => openForm('moment')} style={[styles.primaryButton, { backgroundColor: palette.accent }]}>
                  <Ionicons name="add" size={17} color={palette.bg} />
                  <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, 'Create moment')}</Text>
                </Pressable>
              </LumoPanel>
            )}
          </View>
        )
      ) : null}

      <Modal visible={formKind !== null} transparent animationType="fade" onRequestClose={closeForm}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: border }]}>
            <View style={styles.modalHeader}>
              <View style={styles.detailCopy}>
                <Text style={[styles.sectionEyebrow, { color: muted }]}>{t(locale, 'YOUR SPACE')}</Text>
                <Text style={[styles.modalTitle, { color: text }]}>
                  {t(locale, formKind === 'collection' ? 'New collection' : formKind === 'note' ? 'Write a note' : 'Create a moment')}
                </Text>
              </View>
              <Pressable onPress={closeForm} style={styles.smallIconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Close')}>
                <Ionicons name="close" size={21} color={muted} />
              </Pressable>
            </View>

            {formKind === 'note' ? (
              <>
                <TextInput
                  value={formBody}
                  onChangeText={setFormBody}
                  placeholder={t(locale, 'What’s on your mind?')}
                  placeholderTextColor={muted}
                  maxLength={80}
                  multiline
                  style={[styles.noteInput, { color: text, borderColor: border, backgroundColor: palette.surfaceRaised }]}
                  textAlignVertical="top"
                  accessibilityLabel={t(locale, 'Note text')}
                />
                <Text style={[styles.inputHint, { color: muted }]}>{formBody.length}/80 · {t(locale, 'expires in 24 hours')}</Text>
              </>
            ) : (
              <>
                <TextInput
                  value={formTitle}
                  onChangeText={setFormTitle}
                  placeholder={t(locale, formKind === 'collection' ? 'Collection name' : 'Moment title')}
                  placeholderTextColor={muted}
                  maxLength={48}
                  style={[styles.textInput, { color: text, borderColor: border, backgroundColor: palette.surfaceRaised }]}
                  accessibilityLabel={t(locale, 'Title')}
                />
                <TextInput
                  value={formDescription}
                  onChangeText={setFormDescription}
                  placeholder={t(locale, 'Add a short description (optional)')}
                  placeholderTextColor={muted}
                  maxLength={formKind === 'collection' ? 140 : 160}
                  multiline
                  style={[styles.noteInput, { color: text, borderColor: border, backgroundColor: palette.surfaceRaised }]}
                  textAlignVertical="top"
                  accessibilityLabel={t(locale, 'Description')}
                />
              </>
            )}

            {formKind !== 'collection' ? (
              <>
                <Text style={[styles.sectionLabel, { color: muted }]}>{t(locale, 'WHO CAN SEE IT?')}</Text>
                <View style={styles.audienceGrid}>
                  {(formKind === 'note' ? NOTE_AUDIENCES : AUDIENCES).map((item) => {
                    const active = formAudience === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => setFormAudience(item.key)}
                        style={[styles.audienceOption, { borderColor: active ? accent : border, backgroundColor: active ? palette.surfaceRaised : palette.surface }]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                      >
                        <Ionicons name={item.icon} size={15} color={active ? accent : muted} />
                        <Text style={[styles.audienceText, { color: active ? text : muted }]}>{t(locale, item.label)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable onPress={closeForm} style={[styles.cancelButton, { borderColor: border }]}>
                <Text style={[styles.cancelText, { color: muted }]}>{t(locale, 'Cancel')}</Text>
              </Pressable>
              <Pressable onPress={() => void submitForm()} disabled={saving} style={[styles.primaryButton, { backgroundColor: palette.accent, opacity: saving ? 0.6 : 1 }]}>
                {saving ? <ActivityIndicator size="small" color={palette.bg} /> : <Ionicons name="checkmark" size={17} color={palette.bg} />}
                <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{t(locale, saving ? 'Saving…' : 'Save')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </LumoModulePage>
  );
}

function PostLinkRow({
  post,
  palette,
  locale,
  trailing,
  onPress,
}: {
  post: SpacePost | null | undefined;
  palette: ReturnType<typeof usePreferences>['palette'];
  locale: ReturnType<typeof usePreferences>['locale'];
  trailing?: React.ReactNode;
  onPress: () => void;
}) {
  if (!post) return null;
  const image = post.image_url || null;
  return (
    <View style={[styles.postRow, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Pressable onPress={onPress} style={styles.postRowMain} accessibilityRole="button">
        <View style={[styles.postThumb, { backgroundColor: palette.surfaceRaised }]}>
          {image ? <Image source={{ uri: image }} style={styles.postThumbImage} /> : <Ionicons name="play-circle-outline" size={22} color={palette.muted} />}
        </View>
        <View style={styles.rowCopy}>
          <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>{post.caption?.trim() || t(locale, post.media_type === 'video' ? 'Video post' : 'Saved post')}</Text>
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, post.media_type === 'video' ? 'Video' : 'Photo')} · {t(locale, 'Open post')}</Text>
        </View>
      </Pressable>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 7, borderWidth: 1, borderRadius: 16 },
  tabButton: { flex: 1, minWidth: 100, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10, borderWidth: 1, borderColor: 'transparent', borderRadius: 11 },
  tabText: { fontSize: 12, fontWeight: '800' },
  sectionStack: { gap: 13 },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  detailHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  detailCopy: { flex: 1, minWidth: 0, gap: 5 },
  sectionEyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  sectionTitle: { fontSize: 21, fontWeight: '900', letterSpacing: -0.5 },
  detailTitle: { fontSize: 25, fontWeight: '900', letterSpacing: -0.7 },
  sectionLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginTop: 8 },
  mutedText: { fontSize: 12, lineHeight: 18 },
  errorText: { fontSize: 12, lineHeight: 18 },
  loadingPanel: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 10 },
  emptyPanel: { minHeight: 185, alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  primaryButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 12 },
  primaryButtonText: { fontSize: 12, fontWeight: '900' },
  collectionCard: { minHeight: 94, flexDirection: 'row', alignItems: 'center', gap: 13, padding: 12, borderWidth: 1, borderRadius: 16 },
  collectionPreview: { width: 68, height: 68, borderRadius: 13, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  collectionPreviewImage: { width: '100%', height: '100%' },
  rowCopy: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  countText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  postRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9, borderRadius: 14, borderWidth: 1 },
  postRowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 11 },
  postThumb: { width: 50, height: 50, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  postThumbImage: { width: '100%', height: '100%' },
  smallIconButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  addButton: { minHeight: 35, minWidth: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 10, paddingHorizontal: 9 },
  addButtonText: { fontSize: 11, fontWeight: '900' },
  iconButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 13, borderWidth: 1 },
  destructiveButton: { minHeight: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 12, marginTop: 5 },
  destructiveText: { fontSize: 12, fontWeight: '800' },
  noteCard: { gap: 13 },
  noteMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteAvatar: { width: 35, height: 35, borderRadius: 12, backgroundColor: 'rgba(145,190,120,0.12)', alignItems: 'center', justifyContent: 'center' },
  noteAvatarText: { fontSize: 14, fontWeight: '900' },
  noteBody: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  modalBackdrop: { flex: 1, padding: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.68)' },
  modalCard: { width: '100%', maxWidth: 520, maxHeight: '92%', padding: 18, borderRadius: 20, borderWidth: 1, gap: 14 },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalTitle: { fontSize: 22, fontWeight: '900' },
  textInput: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 14 },
  noteInput: { minHeight: 84, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 12, fontSize: 14 },
  inputHint: { fontSize: 10, marginTop: -9, textAlign: 'right' },
  audienceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  audienceOption: { minHeight: 38, flexGrow: 1, flexBasis: '44%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1 },
  audienceText: { fontSize: 11, fontWeight: '800' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 9, marginTop: 2 },
  cancelButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1 },
  cancelText: { fontSize: 12, fontWeight: '800' },
});
