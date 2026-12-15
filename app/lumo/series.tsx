import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { LumoModulePage, LumoPanel } from '../../components/LumoModulePage';
import { Alert } from '../../lib/alert';
import { useAuth } from '../../lib/auth';
import { usePreferences } from '../../lib/preferences';
import { t } from '../../lib/localization';
import { getUserFacingError } from '../../lib/user-facing-error';
import { supabase } from '../../lib/supabase';

type SeriesVisibility = 'public' | 'followers' | 'close_circle' | 'private';
type SeriesRecord = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  visibility: SeriesVisibility;
  created_at: string;
  updated_at: string;
};
type SeriesPost = {
  id: string;
  caption: string | null;
  media_type: string;
  image_url: string | null;
  video_url: string | null;
  created_at: string;
  visibility: SeriesVisibility;
};
type SeriesItem = {
  id: string;
  series_id: string;
  post_id: string;
  position: number;
  created_at: string;
  posts: SeriesPost | null;
};
type OwnPost = SeriesPost;

const VISIBILITY: { key: SeriesVisibility; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'public', label: 'Series public', icon: 'globe-outline' },
  { key: 'followers', label: 'Series followers', icon: 'people-outline' },
  { key: 'close_circle', label: 'Series close circle', icon: 'heart-outline' },
  { key: 'private', label: 'Series private', icon: 'lock-closed-outline' },
];

export default function LumoSeriesManagerScreen() {
  const { session } = useAuth();
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const userId = session?.user?.id ?? '';
  const [series, setSeries] = useState<SeriesRecord[]>([]);
  const [items, setItems] = useState<SeriesItem[]>([]);
  const [ownPosts, setOwnPosts] = useState<OwnPost[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState('');
  const [createVisible, setCreateVisible] = useState(false);
  const [addVisible, setAddVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<SeriesVisibility>('public');

  const selectedSeries = useMemo(
    () => series.find((item) => item.id === selectedId) ?? null,
    [series, selectedId],
  );
  const selectedItems = useMemo(
    () => items.filter((item) => item.series_id === selectedId).sort((a, b) => a.position - b.position),
    [items, selectedId],
  );
  const selectedPostIds = useMemo(
    () => new Set(selectedItems.map((item) => item.post_id)),
    [selectedItems],
  );
  const availablePosts = useMemo(
    () => ownPosts.filter((post) => !selectedPostIds.has(post.id)),
    [ownPosts, selectedPostIds],
  );

  const load = useCallback(async () => {
    if (!userId) {
      setSeries([]);
      setItems([]);
      setOwnPosts([]);
      setSelectedId(null);
      setLoading(false);
      return;
    }

    setErrorText('');
    const [seriesResult, postsResult] = await Promise.all([
      (supabase as any).from('content_series')
        .select('id,owner_id,title,description,visibility,created_at,updated_at')
        .eq('owner_id', userId)
        .order('updated_at', { ascending: false }),
      (supabase as any).from('posts')
        .select('id,caption,media_type,image_url,video_url,created_at,visibility')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(120),
    ]);
    if (seriesResult.error) throw seriesResult.error;
    if (postsResult.error) throw postsResult.error;

    const nextSeries = (seriesResult.data ?? []) as SeriesRecord[];
    const nextPosts = (postsResult.data ?? []) as OwnPost[];
    const seriesIds = nextSeries.map((item) => item.id);
    let nextItems: SeriesItem[] = [];

    if (seriesIds.length) {
      const { data, error } = await (supabase as any).from('content_series_items')
        .select('id,series_id,post_id,position,created_at,posts(id,caption,media_type,image_url,video_url,created_at,visibility)')
        .in('series_id', seriesIds)
        .order('position', { ascending: true });
      if (error) throw error;
      nextItems = (data ?? []) as SeriesItem[];
    }

    setSeries(nextSeries);
    setItems(nextItems);
    setOwnPosts(nextPosts);
    setSelectedId((current) =>
      current && seriesIds.includes(current) ? current : (nextSeries[0]?.id ?? null),
    );
  }, [userId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    load().catch((error: unknown) => {
      if (active) {
        setErrorText(getUserFacingError(error, {
          context: 'load',
          fallback: t(locale, 'Could not load your series. Please try again.'),
          operation: 'load content series',
        }));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load, locale]));

  const createSeries = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || saving || !userId) return;
    if (cleanTitle.length > 70 || description.trim().length > 240) {
      setErrorText(t(locale, 'Keep the title under 70 characters and description under 240.'));
      return;
    }

    setSaving(true);
    setErrorText('');
    try {
      const { data, error } = await (supabase as any).from('content_series')
        .insert({
          owner_id: userId,
          title: cleanTitle,
          description: description.trim() || null,
          visibility,
        })
        .select('id')
        .single();
      if (error) throw error;

      setTitle('');
      setDescription('');
      setVisibility('public');
      setCreateVisible(false);
      await load();
      setSelectedId(data.id);
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'save',
        fallback: t(locale, 'Could not create this series. Please try again.'),
        operation: 'create content series',
      }));
    } finally {
      setSaving(false);
    }
  };

  const addEpisode = async (post: OwnPost) => {
    if (!selectedSeries || saving || selectedPostIds.has(post.id)) return;
    setSaving(true);
    setErrorText('');
    try {
      const nextPosition = selectedItems.length
        ? Math.max(...selectedItems.map((item) => item.position)) + 1
        : 0;
      const { error } = await (supabase as any).from('content_series_items').insert({
        series_id: selectedSeries.id,
        post_id: post.id,
        position: nextPosition,
      });
      if (error) throw error;
      setAddVisible(false);
      await load();
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'save',
        fallback: t(locale, 'Could not add this episode. Please try again.'),
        operation: 'add content series episode',
      }));
    } finally {
      setSaving(false);
    }
  };

  const moveEpisode = async (item: SeriesItem, direction: 'up' | 'down') => {
    if (busyItemId) return;
    setBusyItemId(item.id);
    setErrorText('');
    try {
      const { error } = await (supabase as any).rpc('move_content_series_item', {
        p_item_id: item.id,
        p_direction: direction,
      });
      if (error) throw error;
      await load();
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'save',
        fallback: t(locale, 'Could not reorder episodes. Please try again.'),
        operation: 'reorder content series episodes',
      }));
    } finally {
      setBusyItemId(null);
    }
  };

  const removeEpisode = async (item: SeriesItem) => {
    if (busyItemId) return;
    setBusyItemId(item.id);
    setErrorText('');
    try {
      const { error } = await (supabase as any).from('content_series_items')
        .delete()
        .eq('id', item.id);
      if (error) throw error;
      await load();
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'delete',
        fallback: t(locale, 'Could not remove this episode. Please try again.'),
        operation: 'remove content series episode',
      }));
    } finally {
      setBusyItemId(null);
    }
  };

  const deleteSeries = () => {
    if (!selectedSeries || saving) return;
    Alert.alert(
      t(locale, 'Delete this series?'),
      t(locale, 'This removes the series and its episode links, not the original posts.'),
      [
        { text: t(locale, 'Cancel'), style: 'cancel' },
        {
          text: t(locale, 'Delete'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setSaving(true);
              setErrorText('');
              try {
                const { error } = await (supabase as any).from('content_series')
                  .delete()
                  .eq('id', selectedSeries.id)
                  .eq('owner_id', userId);
                if (error) throw error;
                setSelectedId(null);
                await load();
              } catch (error) {
                setErrorText(getUserFacingError(error, {
                  context: 'delete',
                  fallback: t(locale, 'Could not delete this series. Please try again.'),
                  operation: 'delete content series',
                }));
              } finally {
                setSaving(false);
              }
            })();
          },
        },
      ],
    );
  };

  const shareSeries = async () => {
    if (!selectedSeries) return;
    const url = Linking.createURL('/series/' + selectedSeries.id);
    try {
      await Share.share({
        title: selectedSeries.title,
        message: selectedSeries.title + '\n' + url,
      });
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'generic',
        fallback: t(locale, 'Could not share this series. Please try again.'),
        operation: 'share content series',
      }));
    }
  };

  const openPost = (postId: string) => router.push(('/post-viewer/' + postId) as never);

  const visibilityLabel = (value: SeriesVisibility) =>
    t(locale, VISIBILITY.find((item) => item.key === value)?.label ?? 'Only me');

  return (
    <LumoModulePage
      eyebrow="LUMO / CREATOR"
      title={t(locale, 'LUMO Series')}
      description={t(locale, 'Organize your posts into ordered episodes.')}
      iconName="albums-outline"
    >
      <View style={styles.topRow}>
        <View style={styles.topCopy}>
          <Text style={[styles.sectionEyebrow, { color: palette.muted }]}>{t(locale, 'YOUR SERIES').toUpperCase()}</Text>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>{series.length} {t(locale, 'series')}</Text>
        </View>
        <Pressable
          onPress={() => setCreateVisible(true)}
          accessibilityRole="button"
          style={[styles.primaryButton, { backgroundColor: palette.accentStrong }]}
        >
          <Ionicons name="add" size={18} color={palette.inverseText} />
          <Text style={[styles.primaryButtonText, { color: palette.inverseText }]}>{t(locale, 'Create series')}</Text>
        </Pressable>
      </View>

      {errorText ? (
        <LumoPanel style={[styles.errorPanel, { borderColor: palette.danger }]}>
          <Ionicons name="alert-circle-outline" size={18} color={palette.danger} />
          <Text style={[styles.errorText, { color: palette.text }]}>{errorText}</Text>
        </LumoPanel>
      ) : null}

      {loading ? (
        <LumoPanel style={styles.loadingPanel}>
          <ActivityIndicator color={palette.accentStrong} />
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'Loading your series…')}</Text>
        </LumoPanel>
      ) : null}

      {!loading && !series.length ? (
        <LumoPanel style={styles.emptyPanel}>
          <View style={[styles.emptyIcon, { backgroundColor: palette.surfaceRaised }]}>
            <Ionicons name="albums-outline" size={26} color={palette.accentStrong} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>{t(locale, 'Create your first series')}</Text>
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'Build a sequence from posts you already published.')}</Text>
          <Pressable onPress={() => setCreateVisible(true)} style={[styles.primaryButton, { backgroundColor: palette.accentStrong }]}>
            <Ionicons name="add" size={17} color={palette.inverseText} />
            <Text style={[styles.primaryButtonText, { color: palette.inverseText }]}>{t(locale, 'Create series')}</Text>
          </Pressable>
        </LumoPanel>
      ) : null}

      {!loading && series.length ? (
        <>
          <View style={styles.seriesList}>
            {series.map((item) => {
              const active = item.id === selectedId;
              const count = items.filter((episode) => episode.series_id === item.id).length;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedId(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.seriesRow,
                    {
                      borderColor: active ? palette.accentStrong : palette.border,
                      backgroundColor: active ? palette.surfaceRaised : palette.surface,
                    },
                  ]}
                >
                  <View style={[styles.seriesIcon, { backgroundColor: palette.surfaceRaised }]}>
                    <Ionicons name="albums-outline" size={19} color={palette.accentStrong} />
                  </View>
                  <View style={styles.seriesCopy}>
                    <Text style={[styles.seriesTitle, { color: palette.text }]} numberOfLines={1}>{item.title}</Text>
                    <Text style={[styles.mutedText, { color: palette.muted }]}>{count} {t(locale, 'episodes')} · {visibilityLabel(item.visibility)}</Text>
                  </View>
                  <Ionicons name={active ? 'chevron-down' : 'chevron-forward'} size={17} color={palette.muted} />
                </Pressable>
              );
            })}
          </View>

          {selectedSeries ? (
            <LumoPanel style={styles.detailPanel}>
              <View style={styles.detailHeader}>
                <View style={styles.detailCopy}>
                  <Text style={[styles.sectionEyebrow, { color: palette.muted }]}>{t(locale, 'SERIES DETAILS')}</Text>
                  <Text style={[styles.detailTitle, { color: palette.text }]}>{selectedSeries.title}</Text>
                  {selectedSeries.description ? (
                    <Text style={[styles.mutedText, { color: palette.muted }]}>{selectedSeries.description}</Text>
                  ) : null}
                  <Text style={[styles.visibilityText, { color: palette.accentStrong }]}>
                    {visibilityLabel(selectedSeries.visibility)} · {selectedItems.length} {t(locale, 'episodes')}
                  </Text>
                </View>
                <Pressable onPress={deleteSeries} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Delete series')}>
                  <Ionicons name="trash-outline" size={17} color={palette.danger} />
                </Pressable>
              </View>

              <View style={styles.detailActions}>
                <Pressable onPress={shareSeries} style={[styles.secondaryButton, { borderColor: palette.border }]} accessibilityRole="button">
                  <Ionicons name="share-outline" size={16} color={palette.text} />
                  <Text style={[styles.secondaryButtonText, { color: palette.text }]}>{t(locale, 'Share series')}</Text>
                </Pressable>
                <Pressable onPress={() => router.push(('/series/' + selectedSeries.id) as never)} style={[styles.secondaryButton, { borderColor: palette.border }]} accessibilityRole="button">
                  <Ionicons name="open-outline" size={16} color={palette.text} />
                  <Text style={[styles.secondaryButtonText, { color: palette.text }]}>{t(locale, 'Preview')}</Text>
                </Pressable>
              </View>

              <View style={styles.episodeHeader}>
                <Text style={[styles.episodeHeaderText, { color: palette.text }]}>{t(locale, 'EPISODES').toUpperCase()}</Text>
                <Pressable
                  onPress={() => setAddVisible(true)}
                  accessibilityRole="button"
                  style={[styles.addEpisodeButton, { backgroundColor: palette.accentStrong }]}
                >
                  <Ionicons name="add" size={16} color={palette.inverseText} />
                  <Text style={[styles.addEpisodeText, { color: palette.inverseText }]}>{t(locale, 'Add episode')}</Text>
                </Pressable>
              </View>

              {selectedItems.length ? selectedItems.map((item, index) => (
                <View key={item.id} style={[styles.episodeRow, { borderTopColor: palette.border }]}>
                  <View style={[styles.episodeNumber, { backgroundColor: palette.surfaceRaised }]}>
                    <Text style={[styles.episodeNumberText, { color: palette.accentStrong }]}>{String(index + 1).padStart(2, '0')}</Text>
                  </View>
                  {item.posts?.image_url ? (
                    <Image source={{ uri: item.posts.image_url }} style={styles.episodeImage} contentFit="cover" />
                  ) : (
                    <View style={[styles.episodeImage, styles.episodeImageFallback, { backgroundColor: palette.surfaceRaised }]}>
                      <Ionicons name={item.posts?.media_type === 'video' ? 'videocam-outline' : 'image-outline'} size={19} color={palette.muted} />
                    </View>
                  )}
                  <Pressable onPress={() => openPost(item.post_id)} style={styles.episodeCopy}>
                    <Text style={[styles.episodeTitle, { color: palette.text }]} numberOfLines={2}>
                      {item.posts?.caption?.trim() || t(locale, 'Untitled post')}
                    </Text>
                    <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'Open original post')}</Text>
                  </Pressable>
                  <View style={styles.episodeControls}>
                    <Pressable onPress={() => void moveEpisode(item, 'up')} disabled={index === 0 || !!busyItemId} style={styles.controlButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Move up')}>
                      {busyItemId === item.id ? <ActivityIndicator size="small" color={palette.accentStrong} /> : <Ionicons name="chevron-up" size={17} color={index === 0 ? palette.dim : palette.text} />}
                    </Pressable>
                    <Pressable onPress={() => void moveEpisode(item, 'down')} disabled={index === selectedItems.length - 1 || !!busyItemId} style={styles.controlButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Move down')}>
                      <Ionicons name="chevron-down" size={17} color={index === selectedItems.length - 1 ? palette.dim : palette.text} />
                    </Pressable>
                    <Pressable onPress={() => void removeEpisode(item)} disabled={!!busyItemId} style={styles.controlButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Remove episode')}>
                      <Ionicons name="close" size={17} color={palette.danger} />
                    </Pressable>
                  </View>
                </View>
              )) : (
                <View style={styles.noEpisodes}>
                  <Ionicons name="play-circle-outline" size={25} color={palette.muted} />
                  <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'No episodes yet')}</Text>
                </View>
              )}
            </LumoPanel>
          ) : null}
        </>
      ) : null}

      <Modal visible={createVisible} transparent animationType="fade" onRequestClose={() => setCreateVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalCopy}>
                <Text style={[styles.sectionEyebrow, { color: palette.muted }]}>{t(locale, 'NEW SERIES')}</Text>
                <Text style={[styles.modalTitle, { color: palette.text }]}>{t(locale, 'Create series')}</Text>
              </View>
              <Pressable onPress={() => setCreateVisible(false)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Close')}>
                <Ionicons name="close" size={20} color={palette.text} />
              </Pressable>
            </View>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={t(locale, 'Series title')}
              placeholderTextColor={palette.dim}
              maxLength={70}
              style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}
            />
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder={t(locale, 'Description (optional)')}
              placeholderTextColor={palette.dim}
              maxLength={240}
              multiline
              style={[styles.input, styles.descriptionInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}
            />
            <Text style={[styles.visibilityHeading, { color: palette.muted }]}>{t(locale, 'SERIES VISIBILITY').toUpperCase()}</Text>
            <View style={styles.visibilityOptions}>
              {VISIBILITY.map((option) => {
                const active = visibility === option.key;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setVisibility(option.key)}
                    style={[
                      styles.visibilityOption,
                      { borderColor: active ? palette.accentStrong : palette.border, backgroundColor: active ? palette.surfaceRaised : 'transparent' },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Ionicons name={option.icon} size={15} color={active ? palette.accentStrong : palette.muted} />
                    <Text style={[styles.visibilityOptionText, { color: active ? palette.text : palette.muted }]}>{t(locale, option.label)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={() => void createSeries()}
              disabled={saving || !title.trim()}
              style={[styles.saveButton, { backgroundColor: palette.accentStrong, opacity: saving || !title.trim() ? 0.55 : 1 }]}
              accessibilityRole="button"
            >
              {saving ? <ActivityIndicator color={palette.inverseText} /> : <Ionicons name="checkmark" size={17} color={palette.inverseText} />}
              <Text style={[styles.primaryButtonText, { color: palette.inverseText }]}>{t(locale, 'Create series')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={addVisible} transparent animationType="slide" onRequestClose={() => setAddVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, styles.addModalCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalCopy}>
                <Text style={[styles.sectionEyebrow, { color: palette.muted }]}>{t(locale, 'EPISODES')}</Text>
                <Text style={[styles.modalTitle, { color: palette.text }]}>{t(locale, 'Add an existing post')}</Text>
              </View>
              <Pressable onPress={() => setAddVisible(false)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Close')}>
                <Ionicons name="close" size={20} color={palette.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.postsScroll} contentContainerStyle={styles.postsList} keyboardShouldPersistTaps="handled">
              {availablePosts.map((post) => (
                <Pressable
                  key={post.id}
                  onPress={() => void addEpisode(post)}
                  disabled={saving}
                  style={[styles.postChoice, { borderColor: palette.border }]}
                >
                  {post.image_url ? (
                    <Image source={{ uri: post.image_url }} style={styles.choiceImage} contentFit="cover" />
                  ) : (
                    <View style={[styles.choiceImage, styles.episodeImageFallback, { backgroundColor: palette.surfaceRaised }]}>
                      <Ionicons name={post.media_type === 'video' ? 'videocam-outline' : 'image-outline'} size={18} color={palette.muted} />
                    </View>
                  )}
                  <View style={styles.postChoiceCopy}>
                    <Text style={[styles.episodeTitle, { color: palette.text }]} numberOfLines={2}>{post.caption?.trim() || t(locale, 'Untitled post')}</Text>
                    <Text style={[styles.mutedText, { color: palette.muted }]}>{visibilityLabel(post.visibility)}</Text>
                  </View>
                  <Ionicons name="add-circle-outline" size={20} color={palette.accentStrong} />
                </Pressable>
              ))}
              {!availablePosts.length ? (
                <View style={styles.noEpisodes}>
                  <Ionicons name="checkmark-circle-outline" size={25} color={palette.muted} />
                  <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'All your available posts are already in this series.')}</Text>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </LumoModulePage>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 },
  topCopy: { flex: 1, minWidth: 130, gap: 4 },
  sectionEyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  sectionTitle: { fontSize: 16, fontWeight: '900' },
  primaryButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 13, borderRadius: 12 },
  primaryButtonText: { fontSize: 11, fontWeight: '900' },
  errorPanel: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  errorText: { flex: 1, fontSize: 11, lineHeight: 16 },
  loadingPanel: { minHeight: 116, alignItems: 'center', justifyContent: 'center', gap: 9 },
  mutedText: { fontSize: 10, lineHeight: 15 },
  emptyPanel: { minHeight: 210, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 },
  emptyIcon: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 15, fontWeight: '900' },
  seriesList: { gap: 8 },
  seriesRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11, borderWidth: 1, borderRadius: 15 },
  seriesIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  seriesCopy: { flex: 1, minWidth: 0, gap: 4 },
  seriesTitle: { fontSize: 12, fontWeight: '900' },
  detailPanel: { gap: 15 },
  detailHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  detailCopy: { flex: 1, minWidth: 0, gap: 6 },
  detailTitle: { fontSize: 20, lineHeight: 25, fontWeight: '900', letterSpacing: -0.5 },
  visibilityText: { fontSize: 10, fontWeight: '800' },
  iconButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  detailActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  secondaryButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, borderWidth: 1, borderRadius: 11 },
  secondaryButtonText: { fontSize: 10, fontWeight: '800' },
  episodeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 4 },
  episodeHeaderText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.3 },
  addEpisodeButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 10 },
  addEpisodeText: { fontSize: 10, fontWeight: '900' },
  episodeRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: 1 },
  episodeNumber: { width: 27, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  episodeNumberText: { fontSize: 9, fontWeight: '900', fontVariant: ['tabular-nums'] },
  episodeImage: { width: 48, height: 54, borderRadius: 9 },
  episodeImageFallback: { alignItems: 'center', justifyContent: 'center' },
  episodeCopy: { flex: 1, minWidth: 0, gap: 4 },
  episodeTitle: { fontSize: 10, lineHeight: 15, fontWeight: '800' },
  episodeControls: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  controlButton: { width: 27, height: 34, alignItems: 'center', justifyContent: 'center' },
  noEpisodes: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 12 },
  modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: 'rgba(0,0,0,0.74)' },
  modalCard: { width: '100%', maxWidth: 480, padding: 16, gap: 12, borderWidth: 1, borderRadius: 21 },
  addModalCard: { maxHeight: '84%' },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  modalCopy: { flex: 1, minWidth: 0, gap: 4 },
  modalTitle: { fontSize: 18, fontWeight: '900', letterSpacing: -0.4 },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 12, fontSize: 12 },
  descriptionInput: { minHeight: 76, textAlignVertical: 'top' },
  visibilityHeading: { fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  visibilityOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  visibilityOption: { minHeight: 35, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, borderWidth: 1, borderRadius: 10 },
  visibilityOptionText: { fontSize: 9, fontWeight: '800' },
  saveButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12 },
  postsScroll: { flexShrink: 1 },
  postsList: { gap: 8, paddingBottom: 3 },
  postChoice: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderWidth: 1, borderRadius: 13 },
  choiceImage: { width: 46, height: 52, borderRadius: 9 },
  postChoiceCopy: { flex: 1, minWidth: 0, gap: 4 },
});
