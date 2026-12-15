import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { dayAgoIso, getStoryMediaUrl, timeAgo } from '../../lib/api';
import { usePreferences } from '../../lib/preferences';
import type { Story } from '../../lib/types';

type ArchiveStory = Story & { media_type?: 'image' | 'video' | null };

export default function StoryArchiveScreen() {
  const { session } = useAuth();
  const { palette } = usePreferences();
  const router = useRouter();
  const userId = session!.user.id;
  const [stories, setStories] = useState<ArchiveStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMessage('');
      try {
        const { data: preferences, error: preferenceError } = await (supabase as any)
          .from('story_preferences')
          .select('archive_enabled')
          .eq('user_id', userId)
          .maybeSingle();
        if (preferenceError) throw preferenceError;
        const archiveEnabled = preferences?.archive_enabled ?? true;
        if (active) setEnabled(archiveEnabled);
        if (!archiveEnabled) {
          if (active) setStories([]);
          return;
        }

        const { data, error } = await supabase
          .from('stories')
          .select('id, user_id, image_url, video_url, media_type, media_path, created_at')
          .eq('user_id', userId)
          .lt('created_at', dayAgoIso())
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) throw error;
        if (active) {
          const loadedStories = await Promise.all(((data as ArchiveStory[]) ?? []).map(async (story) => {
            if (!story.image_url && !story.video_url && story.media_path) {
              const signedUrl = await getStoryMediaUrl(story.media_path);
              return story.media_type === 'video'
                ? { ...story, video_url: signedUrl }
                : { ...story, image_url: signedUrl };
            }
            return story;
          }));
          if (active) setStories(loadedStories);
        }
      } catch (error) {
        if (active) setErrorMessage(error instanceof Error ? error.message : 'Could not load your archive.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [userId]));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.bg }]} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Story archive',
          headerStyle: { backgroundColor: palette.bg },
          headerTintColor: palette.text,
          headerTitleStyle: { color: palette.text, fontSize: 16, fontWeight: '800' },
          headerShadowVisible: false,
        }}
      />

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={palette.accent} /></View>
      ) : !enabled ? (
        <View style={styles.empty}>
          <Ionicons name="archive-outline" size={34} color={palette.muted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Story archive is turned off</Text>
          <Text style={[styles.emptyDescription, { color: palette.muted }]}>
            Turn on “Save stories to archive” in Stories & content settings to keep expired stories here.
          </Text>
        </View>
      ) : errorMessage ? (
        <View style={styles.empty}>
          <Ionicons name="cloud-offline-outline" size={34} color={palette.muted} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Archive could not load</Text>
          <Text style={[styles.emptyDescription, { color: palette.muted }]}>{errorMessage}</Text>
        </View>
      ) : (
        <FlatList
          data={stories}
          keyExtractor={(story) => story.id}
          contentContainerStyle={[styles.list, stories.length === 0 && styles.listEmpty]}
          numColumns={2}
          columnWrapperStyle={styles.columns}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="time-outline" size={34} color={palette.muted} />
              <Text style={[styles.emptyTitle, { color: palette.text }]}>No archived stories yet</Text>
              <Text style={[styles.emptyDescription, { color: palette.muted }]}>
                Your stories will appear here after they have been visible for 24 hours.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(('/story/' + userId + '?archive=1&storyId=' + item.id) as any)}
              style={[styles.storyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel={'Open archived story from ' + new Date(item.created_at).toLocaleDateString()}
            >
              {item.image_url ? (
                <Image source={{ uri: item.image_url }} style={styles.preview} contentFit="cover" />
              ) : (
                <View style={[styles.videoPreview, { backgroundColor: palette.surfaceRaised }]}>
                  <Ionicons name="play-circle" size={34} color={palette.accent} />
                </View>
              )}
              <View style={styles.storyMeta}>
                <Text style={[styles.storyDate, { color: palette.text }]}>{new Date(item.created_at).toLocaleDateString()}</Text>
                <Text style={[styles.storyTime, { color: palette.muted }]}>{timeAgo(item.created_at)} ago</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 14, gap: 12, paddingBottom: 34 },
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  columns: { gap: 12 },
  storyCard: { flex: 1, minWidth: 0, overflow: 'hidden', borderWidth: 1, borderRadius: 15 },
  preview: { width: '100%', aspectRatio: 0.78 },
  videoPreview: { width: '100%', aspectRatio: 0.78, alignItems: 'center', justifyContent: 'center' },
  storyMeta: { paddingHorizontal: 10, paddingVertical: 9, gap: 3 },
  storyDate: { fontSize: 11, fontWeight: '800' },
  storyTime: { fontSize: 9 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 9 },
  emptyTitle: { fontSize: 15, fontWeight: '900', textAlign: 'center' },
  emptyDescription: { maxWidth: 310, fontSize: 11, lineHeight: 17, textAlign: 'center' },
});
