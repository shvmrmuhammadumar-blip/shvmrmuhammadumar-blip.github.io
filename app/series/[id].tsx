import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { LumoModulePage, LumoPanel } from '../../components/LumoModulePage';
import { usePreferences } from '../../lib/preferences';
import { t } from '../../lib/localization';
import { getUserFacingError } from '../../lib/user-facing-error';
import { supabase } from '../../lib/supabase';

type SeriesRecord = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  visibility: 'public' | 'followers' | 'close_circle' | 'private';
};
type SeriesPost = {
  id: string;
  caption: string | null;
  media_type: string;
  image_url: string | null;
  video_url: string | null;
  created_at: string;
};
type SeriesItem = {
  id: string;
  post_id: string;
  position: number;
  posts: SeriesPost | null;
};
type OwnerProfile = { username: string | null; avatar_url: string | null };

export default function LumoSeriesViewScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const seriesId = typeof params.id === 'string' ? params.id : params.id?.[0] ?? '';
  const router = useRouter();
  const { palette, locale } = usePreferences();
  const [series, setSeries] = useState<SeriesRecord | null>(null);
  const [items, setItems] = useState<SeriesItem[]>([]);
  const [owner, setOwner] = useState<OwnerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState('');

  const load = useCallback(async () => {
    if (!seriesId) {
      setSeries(null);
      setItems([]);
      setOwner(null);
      setLoading(false);
      return;
    }

    setErrorText('');
    const { data: seriesData, error: seriesError } = await (supabase as any)
      .from('content_series')
      .select('id,owner_id,title,description,visibility')
      .eq('id', seriesId)
      .maybeSingle();

    if (seriesError) throw seriesError;
    if (!seriesData) {
      setSeries(null);
      setItems([]);
      setOwner(null);
      return;
    }

    const [itemsResult, ownerResult] = await Promise.all([
      (supabase as any).from('content_series_items')
        .select('id,post_id,position,posts(id,caption,media_type,image_url,video_url,created_at)')
        .eq('series_id', seriesId)
        .order('position', { ascending: true }),
      (supabase as any).from('profiles')
        .select('username,avatar_url')
        .eq('id', seriesData.owner_id)
        .maybeSingle(),
    ]);
    if (itemsResult.error) throw itemsResult.error;
    if (ownerResult.error) throw ownerResult.error;

    setSeries(seriesData as SeriesRecord);
    setItems(((itemsResult.data ?? []) as SeriesItem[]).filter((item) => !!item.posts));
    setOwner((ownerResult.data ?? null) as OwnerProfile | null);
  }, [seriesId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    load().catch((error: unknown) => {
      if (active) {
        setErrorText(getUserFacingError(error, {
          context: 'load',
          fallback: t(locale, 'Could not load this series. Please try again.'),
          operation: 'load shared content series',
        }));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [load, locale]));

  const share = async () => {
    if (!series) return;
    const url = Linking.createURL('/series/' + series.id);
    try {
      await Share.share({ title: series.title, message: series.title + '\n' + url });
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'generic',
        fallback: t(locale, 'Could not share this series. Please try again.'),
        operation: 'share content series',
      }));
    }
  };

  const openPost = (postId: string) => router.push(('/post-viewer/' + postId) as never);

  return (
    <LumoModulePage
      eyebrow="LUMO / SERIES"
      title={series?.title ?? t(locale, 'LUMO Series')}
      description={series?.description ?? t(locale, 'A curated sequence of creator posts.')}
      iconName="albums-outline"
    >
      {loading ? (
        <LumoPanel style={styles.loadingPanel}>
          <ActivityIndicator color={palette.accentStrong} />
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'Loading series…')}</Text>
        </LumoPanel>
      ) : errorText ? (
        <LumoPanel style={[styles.errorPanel, { borderColor: palette.danger }]}>
          <Ionicons name="alert-circle-outline" size={19} color={palette.danger} />
          <Text style={[styles.errorText, { color: palette.text }]}>{errorText}</Text>
        </LumoPanel>
      ) : !series ? (
        <LumoPanel style={styles.emptyPanel}>
          <Ionicons name="albums-outline" size={28} color={palette.muted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>{t(locale, 'Series not available')}</Text>
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'This series may be private or no longer exist.')}</Text>
        </LumoPanel>
      ) : (
        <>
          <LumoPanel style={styles.heroPanel}>
            <View style={styles.heroTop}>
              <View style={[styles.brandIcon, { backgroundColor: palette.surfaceRaised }]}>
                <Ionicons name="albums-outline" size={22} color={palette.accentStrong} />
              </View>
              <View style={styles.heroCopy}>
                <Text style={[styles.sectionEyebrow, { color: palette.muted }]}>{t(locale, 'CONTENT SERIES').toUpperCase()}</Text>
                <Text style={[styles.seriesTitle, { color: palette.text }]}>{series.title}</Text>
                {owner?.username ? (
                  <Text style={[styles.ownerText, { color: palette.muted }]}>@{owner.username}</Text>
                ) : null}
              </View>
              <Pressable onPress={() => void share()} style={styles.shareButton} accessibilityRole="button" accessibilityLabel={t(locale, 'Share series')}>
                <Ionicons name="share-outline" size={18} color={palette.text} />
              </Pressable>
            </View>
            {series.description ? <Text style={[styles.description, { color: palette.muted }]}>{series.description}</Text> : null}
            <View style={styles.heroFooter}>
              <View style={styles.footerMetric}>
                <Ionicons name="albums-outline" size={14} color={palette.accentStrong} />
                <Text style={[styles.footerMetricText, { color: palette.text }]}>{items.length} {t(locale, 'episodes')}</Text>
              </View>
              <View style={styles.footerMetric}>
                <Ionicons name="list-outline" size={14} color={palette.muted} />
                <Text style={[styles.footerMetricText, { color: palette.muted }]}>{t(locale, 'In order')}</Text>
              </View>
            </View>
          </LumoPanel>

          <View style={styles.episodeHeading}>
            <Text style={[styles.episodeHeadingText, { color: palette.text }]}>{t(locale, 'EPISODES').toUpperCase()}</Text>
            <Text style={[styles.mutedText, { color: palette.muted }]}>{items.length} {t(locale, 'posts')}</Text>
          </View>

          {items.length ? items.map((item, index) => (
            <Pressable
              key={item.id}
              onPress={() => openPost(item.post_id)}
              style={[styles.episodeCard, { borderColor: palette.border, backgroundColor: palette.surface }]}
              accessibilityRole="button"
            >
              <View style={[styles.episodeNumber, { backgroundColor: palette.surfaceRaised }]}>
                <Text style={[styles.episodeNumberText, { color: palette.accentStrong }]}>{String(index + 1).padStart(2, '0')}</Text>
              </View>
              {item.posts?.image_url ? (
                <Image source={{ uri: item.posts.image_url }} style={styles.episodeImage} contentFit="cover" />
              ) : (
                <View style={[styles.episodeImage, styles.imageFallback, { backgroundColor: palette.surfaceRaised }]}>
                  <Ionicons name={item.posts?.media_type === 'video' ? 'videocam-outline' : 'image-outline'} size={20} color={palette.muted} />
                </View>
              )}
              <View style={styles.episodeCopy}>
                <Text style={[styles.episodeTitle, { color: palette.text }]} numberOfLines={2}>
                  {item.posts?.caption?.trim() || t(locale, 'Untitled post')}
                </Text>
                <Text style={[styles.episodeMeta, { color: palette.muted }]}>{t(locale, 'Open episode')}</Text>
              </View>
              <Ionicons name="play-circle-outline" size={23} color={palette.accentStrong} />
            </Pressable>
          )) : (
            <LumoPanel style={styles.emptyPanel}>
              <Ionicons name="play-circle-outline" size={25} color={palette.muted} />
              <Text style={[styles.emptyTitle, { color: palette.text }]}>{t(locale, 'No visible episodes')}</Text>
              <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'The creator has not added any episodes you can view yet.')}</Text>
            </LumoPanel>
          )}
        </>
      )}
    </LumoModulePage>
  );
}

const styles = StyleSheet.create({
  loadingPanel: { minHeight: 130, alignItems: 'center', justifyContent: 'center', gap: 10 },
  mutedText: { fontSize: 10, lineHeight: 16 },
  errorPanel: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 13 },
  errorText: { flex: 1, fontSize: 11, lineHeight: 17 },
  emptyPanel: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20 },
  emptyTitle: { fontSize: 14, fontWeight: '900' },
  heroPanel: { padding: 16, gap: 13 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  brandIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  heroCopy: { flex: 1, minWidth: 0, gap: 4 },
  sectionEyebrow: { fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
  seriesTitle: { fontSize: 22, lineHeight: 27, fontWeight: '900', letterSpacing: -0.6 },
  ownerText: { fontSize: 10, fontWeight: '700' },
  shareButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  description: { fontSize: 11, lineHeight: 17 },
  heroFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingTop: 11, borderTopWidth: 1, borderTopColor: 'rgba(128,128,128,0.25)' },
  footerMetric: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerMetricText: { fontSize: 10, fontWeight: '800' },
  episodeHeading: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  episodeHeadingText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  episodeCard: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderWidth: 1, borderRadius: 15 },
  episodeNumber: { width: 29, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  episodeNumberText: { fontSize: 9, fontWeight: '900', fontVariant: ['tabular-nums'] },
  episodeImage: { width: 56, height: 64, borderRadius: 10 },
  imageFallback: { alignItems: 'center', justifyContent: 'center' },
  episodeCopy: { flex: 1, minWidth: 0, gap: 5 },
  episodeTitle: { fontSize: 11, lineHeight: 16, fontWeight: '800' },
  episodeMeta: { fontSize: 9, fontWeight: '700' },
});
