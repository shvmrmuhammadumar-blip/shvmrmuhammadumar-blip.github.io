import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Alert } from '../../lib/alert';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer } from 'expo-video';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../../components/Avatar';
import { useAuth } from '../../lib/auth';
import { supabase } from '../../lib/supabase';
import { dayAgoIso, getStoryMediaUrl, timeAgo } from '../../lib/api';
import { trackContentOpen } from '../../lib/studio-analytics';
import type { Story } from '../../lib/types';
import { colors } from '../../lib/theme';
import { useThemedStyles, resolveThemeColor } from '../../lib/theme-styles';
import { usePreferences } from '../../lib/preferences';
import { t } from '../../lib/localization';

const SLIDE_MS = 5000;
const STORY_REACTIONS = ['❤️', '😂', '🔥', '👏', '😮', '🥰'] as const;

type InteractionPermissions = { can_reply: boolean; can_react: boolean };
type OwnerStoryReply = {
  id: string;
  body: string;
  sender_id: string;
  created_at: string;
  username: string;
};
type OwnerStoryReaction = {
  user_id: string;
  reaction: string;
  username: string;
};

type StoryPollOption = {
  id: string;
  label: string;
  votes: number;
};

type StoryPoll = {
  id: string;
  question: string;
  options: StoryPollOption[];
  my_vote_id: string | null;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.';
}

export default function StoryViewer() {
  const lumoStyles = useThemedStyles(styles);
  const { locale } = usePreferences();
  const { id, archive, storyId } = useLocalSearchParams<{ id: string; archive?: string; storyId?: string }>();
  const { session } = useAuth();
  const me = session!.user.id;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const archiveMode = archive === '1' && id === me;
  const [stories, setStories] = useState<Story[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [permissions, setPermissions] = useState<InteractionPermissions>({ can_reply: false, can_react: false });
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [myReaction, setMyReaction] = useState<string | null>(null);
  const [ownerReplies, setOwnerReplies] = useState<OwnerStoryReply[]>([]);
  const [ownerReactions, setOwnerReactions] = useState<OwnerStoryReaction[]>([]);
  const [storyPoll, setStoryPoll] = useState<StoryPoll | null>(null);
  const [pollError, setPollError] = useState('');
  const [pollEditorVisible, setPollEditorVisible] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionA, setPollOptionA] = useState('');
  const [pollOptionB, setPollOptionB] = useState('');
  const [pollOptionC, setPollOptionC] = useState('');
  const [pollOptionD, setPollOptionD] = useState('');
  const [savingPoll, setSavingPoll] = useState(false);
  const [votingPoll, setVotingPoll] = useState(false);
  const currentStory = stories[index];

  const loadStoryPoll = useCallback(async (storyId: string): Promise<StoryPoll | null> => {
    const { data, error } = await (supabase as any).rpc('get_story_poll_results', {
      p_story_id: storyId,
    });
    if (error) throw error;
    return (data as StoryPoll | null) ?? null;
  }, []);

  const storyPlayer = useVideoPlayer(null, (player) => {
    player.loop = false;
    player.muted = false;
    player.volume = 1;
  });

  const nextStory = useCallback(() => {
    if (index < stories.length - 1) setIndex(index + 1);
    else router.back();
  }, [index, stories.length, router]);

  useEffect(() => {
    let active = true;
    const loadStories = async () => {
      setLoading(true);
      try {
        if (archive === '1' && id !== me) {
          throw new Error('Only your own archived stories can be opened.');
        }
        let request = supabase
          .from('stories')
          .select('id, user_id, image_url, video_url, media_type, media_path, created_at, profiles(username, avatar_url)')
          .eq('user_id', id);
        request = archiveMode
          ? request.lt('created_at', dayAgoIso())
          : request.gte('created_at', dayAgoIso());

        const { data, error } = await request.order('created_at', { ascending: true });
        if (error) throw error;
        if (active) {
          const rawStories = (data as unknown as Story[]) ?? [];
          const loadedStories = await Promise.all(rawStories.map(async (item) => {
            if (!item.image_url && !item.video_url && item.media_path) {
              const signedUrl = await getStoryMediaUrl(item.media_path);
              return item.media_type === 'video'
                ? { ...item, video_url: signedUrl }
                : { ...item, image_url: signedUrl };
            }
            return item;
          }));
          if (!active) return;
          setStories(loadedStories);
          setLoadError('');
          const requestedIndex = storyId
            ? loadedStories.findIndex((item) => item.id === storyId)
            : 0;
          setIndex(requestedIndex >= 0 ? requestedIndex : 0);
        }
      } catch (error) {
        if (active) {
          setStories([]);
          setLoadError(errorMessage(error));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadStories();
    return () => { active = false; };
  }, [id, me, archive, storyId, archiveMode]);

  useEffect(() => {
    if (!currentStory) return;
    void trackContentOpen({
      ownerId: currentStory.user_id,
      viewerId: me,
      contentId: currentStory.id,
      contentType: 'story',
    });
  }, [stories, index, me]);

  useEffect(() => {
    let active = true;
    setPermissions({ can_reply: false, can_react: false });
    setMyReaction(null);
    if (!currentStory || currentStory.user_id === me || archiveMode) return () => { active = false; };

    void (supabase as any).rpc('get_story_interaction_permissions', {
      p_story_id: currentStory.id,
    }).then(({ data, error }: { data: InteractionPermissions | null; error: unknown }) => {
      if (error) throw error;
      if (active && data) {
        setPermissions({
          can_reply: data.can_reply === true,
          can_react: data.can_react === true,
        });
      }
    }).catch((error: unknown) => {
      if (active) setLoadError(errorMessage(error));
    });

    void (supabase as any).from('story_reactions')
      .select('reaction')
      .eq('story_id', currentStory.id)
      .eq('user_id', me)
      .maybeSingle()
      .then(({ data, error }: { data: { reaction?: string } | null; error: unknown }) => {
        if (error) throw error;
        if (active) setMyReaction(data?.reaction ?? null);
      })
      .catch(() => undefined);

    return () => { active = false; };
  }, [currentStory?.id, currentStory?.user_id, me, archiveMode]);

  useEffect(() => {
    let active = true;
    setOwnerReplies([]);
    setOwnerReactions([]);
    if (!currentStory || currentStory.user_id !== me || archiveMode) {
      return () => { active = false; };
    }

    const loadOwnerActivity = async () => {
      const [
        { data: replies, error: repliesError },
        { data: reactions, error: reactionsError },
      ] = await Promise.all([
        (supabase as any).from('story_replies')
          .select('id, sender_id, body, created_at')
          .eq('story_id', currentStory.id)
          .order('created_at', { ascending: false })
          .limit(12),
        (supabase as any).from('story_reactions')
          .select('user_id, reaction, created_at')
          .eq('story_id', currentStory.id)
          .order('created_at', { ascending: false })
          .limit(12),
      ]);
      if (repliesError) throw repliesError;
      if (reactionsError) throw reactionsError;

      const replyRows = (replies ?? []) as Omit<OwnerStoryReply, 'username'>[];
      const reactionRows = (reactions ?? []) as Omit<OwnerStoryReaction, 'username'>[];
      const personIds = [...new Set([
        ...replyRows.map((row) => row.sender_id),
        ...reactionRows.map((row) => row.user_id),
      ])];
      const profileById = new Map<string, string>();
      if (personIds.length) {
        const { data: profiles, error: profilesError } = await supabase
          .from('profiles')
          .select('id, username')
          .in('id', personIds);
        if (profilesError) throw profilesError;
        for (const profile of profiles ?? []) {
          profileById.set(profile.id, profile.username);
        }
      }

      if (!active) return;
      setOwnerReplies(replyRows.map((row) => ({
        ...row,
        username: profileById.get(row.sender_id) ?? 'user',
      })));
      setOwnerReactions(reactionRows.map((row) => ({
        ...row,
        username: profileById.get(row.user_id) ?? 'user',
      })));
    };

    void loadOwnerActivity().catch((error: unknown) => {
      if (active) setLoadError(errorMessage(error));
    });
    return () => { active = false; };
  }, [currentStory?.id, currentStory?.user_id, me, archiveMode]);

  useEffect(() => {
    let active = true;
    setStoryPoll(null);
    setPollError('');
    if (!currentStory || archiveMode) return () => { active = false; };

    void loadStoryPoll(currentStory.id)
      .then((poll) => {
        if (active) setStoryPoll(poll);
      })
      .catch((error: unknown) => {
        if (active) setPollError(errorMessage(error));
      });

    return () => { active = false; };
  }, [currentStory?.id, archiveMode, loadStoryPoll]);

  useEffect(() => {
    let active = true;
    if (currentStory?.video_url) {
      void storyPlayer.replaceAsync(currentStory.video_url)
        .then(() => { if (active) storyPlayer.play(); })
        .catch((error) => {
          if (active) setLoadError(errorMessage(error));
        });
    } else {
      storyPlayer.pause();
      void storyPlayer.replaceAsync(null);
    }
    return () => {
      active = false;
      storyPlayer.pause();
    };
  }, [storyPlayer, currentStory?.video_url]);

  useEffect(() => {
    if (!currentStory?.video_url) return;
    const subscription = storyPlayer.addListener('playToEnd', nextStory);
    return () => subscription.remove();
  }, [storyPlayer, currentStory?.video_url, nextStory]);

  useEffect(() => {
    if (loading || !currentStory || currentStory.video_url) return;
    const timer = setTimeout(nextStory, SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, currentStory?.video_url, loading, nextStory]);

  const prev = () => setIndex(Math.max(0, index - 1));

  const removeCurrent = () => {
    const current = stories[index];
    Alert.alert('Delete this story?', 'This story will be permanently removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const { error } = await supabase.from('stories').delete().eq('id', current.id);
            if (error) throw error;
            if (current.media_path) {
              const bucket = current.image_url || current.video_url ? 'images' : 'story-media';
              void supabase.storage.from(bucket).remove([current.media_path]).catch(() => undefined);
            }
            const rest = stories.filter((story) => story.id !== current.id);
            if (rest.length === 0) router.back();
            else {
              setStories(rest);
              setIndex(Math.min(index, rest.length - 1));
            }
          } catch (error) {
            Alert.alert('Could not delete story', errorMessage(error));
          }
        },
      },
    ]);
  };

  const reactToStory = async (reaction: string) => {
    if (!currentStory || !permissions.can_react) return;
    try {
      if (myReaction === reaction) {
        const { error } = await (supabase as any).from('story_reactions')
          .delete().eq('story_id', currentStory.id).eq('user_id', me);
        if (error) throw error;
        setMyReaction(null);
      } else {
        const { error } = await (supabase as any).from('story_reactions')
          .upsert(
            { story_id: currentStory.id, user_id: me, reaction },
            { onConflict: 'story_id,user_id' },
          );
        if (error) throw error;
        setMyReaction(reaction);
      }
    } catch (error) {
      Alert.alert('Could not send reaction', errorMessage(error));
    }
  };

  const openPollEditor = () => {
    setPollQuestion('');
    setPollOptionA('');
    setPollOptionB('');
    setPollOptionC('');
    setPollOptionD('');
    setPollError('');
    setPollEditorVisible(true);
  };

  const createStoryPoll = async () => {
    if (!currentStory || currentStory.user_id !== me || savingPoll) return;
    const question = pollQuestion.trim();
    const options = [pollOptionA, pollOptionB, pollOptionC, pollOptionD]
      .map((value) => value.trim())
      .filter(Boolean);

    if (!question || question.length > 120) {
      setPollError(t(locale, 'Write a question between 1 and 120 characters.'));
      return;
    }
    if (options.length < 2) {
      setPollError(t(locale, 'Add at least two poll options.'));
      return;
    }
    if (new Set(options.map((value) => value.toLocaleLowerCase())).size !== options.length) {
      setPollError(t(locale, 'Poll options must be different.'));
      return;
    }

    setSavingPoll(true);
    setPollError('');
    try {
      const { error } = await (supabase as any).rpc('create_story_poll', {
        p_story_id: currentStory.id,
        p_question: question,
        p_options: options,
      });
      if (error) throw error;

      setStoryPoll(await loadStoryPoll(currentStory.id));
      setPollEditorVisible(false);
      setPollQuestion('');
      setPollOptionA('');
      setPollOptionB('');
      setPollOptionC('');
      setPollOptionD('');
    } catch (error) {
      setPollError(errorMessage(error));
      Alert.alert(t(locale, 'Could not create poll'), errorMessage(error));
    } finally {
      setSavingPoll(false);
    }
  };

  const voteInStoryPoll = async (optionId: string) => {
    if (!currentStory || !storyPoll || storyPoll.my_vote_id || votingPoll) return;
    setVotingPoll(true);
    setPollError('');
    try {
      const { error } = await (supabase as any).rpc('cast_story_poll_vote', {
        p_poll_id: storyPoll.id,
        p_option_id: optionId,
      });
      if (error) throw error;
      setStoryPoll(await loadStoryPoll(currentStory.id));
    } catch (error) {
      setPollError(errorMessage(error));
    } finally {
      setVotingPoll(false);
    }
  };

  const sendReply = async () => {
    const body = replyText.trim();
    if (!currentStory || !permissions.can_reply || !body || sendingReply) return;
    setSendingReply(true);
    try {
      const { error } = await (supabase as any).from('story_replies').insert({
        story_id: currentStory.id,
        sender_id: me,
        body,
      });
      if (error) throw error;
      setReplyText('');
      Alert.alert('Reply sent', 'Your reply was sent to the story owner.');
    } catch (error) {
      Alert.alert('Could not send reply', errorMessage(error));
    } finally {
      setSendingReply(false);
    }
  };

  if (loading) {
    return (
      <View style={lumoStyles.black}>
        <ActivityIndicator color={resolveThemeColor(colors.mediaText, 'color')} />
      </View>
    );
  }

  if (stories.length === 0) {
    return (
      <View style={lumoStyles.black}>
        <Text style={{ color: resolveThemeColor(colors.mediaText, 'color'), fontWeight: '700' }}>
          {loadError ? 'Stories could not be loaded' : archiveMode ? 'No archived stories to show.' : 'No stories to show.'}
        </Text>
        {!!loadError && <Text style={{ color: resolveThemeColor('#9AA5B2', 'color'), textAlign: 'center', marginTop: 8, paddingHorizontal: 24 }}>{loadError}</Text>}
        <Pressable onPress={() => router.back()} style={{ marginTop: 16, padding: 12 }} accessibilityRole="button">
          <Text style={{ color: resolveThemeColor('#B9C7D6', 'color'), fontWeight: '700' }}>Close</Text>
        </Pressable>
      </View>
    );
  }

  const story = currentStory;

  return (
    <KeyboardAvoidingView
      style={lumoStyles.black}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {story.image_url ? (
        <Image source={{ uri: story.image_url }} style={StyleSheet.absoluteFill} contentFit="contain" />
      ) : story.video_url ? (
        <VideoView player={storyPlayer} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
      ) : null}

      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]} pointerEvents="box-none">
        <Pressable style={{ flex: 1 }} onPress={prev} />
        <Pressable style={{ flex: 2 }} onPress={nextStory} />
      </View>

      <SafeAreaView style={lumoStyles.top} pointerEvents="box-none">
        <View style={lumoStyles.bars}>
          {stories.map((item, i) => (
            <View key={item.id} style={[lumoStyles.bar, { width: (width - 24 - (stories.length - 1) * 4) / stories.length, opacity: i <= index ? 1 : 0.35 }]} />
          ))}
        </View>
        <View style={lumoStyles.header}>
          <Avatar uri={story.profiles?.avatar_url} name={story.profiles?.username} size={32} />
          <Text style={lumoStyles.name}>{story.profiles?.username ?? 'user'}</Text>
          <Text style={lumoStyles.time}>{timeAgo(story.created_at)}</Text>
          {archiveMode ? <Text style={lumoStyles.archiveBadge}>ARCHIVE</Text> : null}
          <View style={{ flex: 1 }} />
          {story.user_id === me && (
            <Pressable onPress={removeCurrent} hitSlop={10} accessibilityRole="button" accessibilityLabel="Delete story">
              <Ionicons name="trash-outline" size={23} color={resolveThemeColor(colors.mediaText, 'color')} />
            </Pressable>
          )}
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close story">
            <Ionicons name="close" size={30} color={resolveThemeColor(colors.mediaText, 'color')} />
          </Pressable>
        </View>
      </SafeAreaView>

      {!archiveMode && story.user_id !== me && (permissions.can_reply || permissions.can_react) ? (
        <SafeAreaView style={lumoStyles.bottom} edges={['bottom']} pointerEvents="box-none">
          {permissions.can_react ? (
            <View style={lumoStyles.reactionRow}>
              {STORY_REACTIONS.map((reaction) => (
                <Pressable
                  key={reaction}
                  onPress={() => void reactToStory(reaction)}
                  style={[lumoStyles.reactionButton, myReaction === reaction && lumoStyles.reactionButtonActive]}
                  accessibilityRole="button"
                  accessibilityLabel={'React ' + reaction}
                >
                  <Text style={lumoStyles.reactionText}>{reaction}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {permissions.can_reply ? (
            <View style={lumoStyles.replyRow}>
              <TextInput
                value={replyText}
                onChangeText={setReplyText}
                placeholder="Reply to story…"
                placeholderTextColor="#AAB3BE"
                maxLength={1000}
                returnKeyType="send"
                onSubmitEditing={() => void sendReply()}
                style={lumoStyles.replyInput}
              />
              <Pressable
                onPress={() => void sendReply()}
                disabled={!replyText.trim() || sendingReply}
                style={[lumoStyles.sendReplyButton, (!replyText.trim() || sendingReply) && { opacity: 0.5 }]}
                accessibilityRole="button"
                accessibilityLabel="Send story reply"
              >
                {sendingReply
                  ? <ActivityIndicator color="#0A0D0A" size="small" />
                  : <Ionicons name="arrow-up" size={19} color="#0A0D0A" />}
              </Pressable>
            </View>
          ) : null}
        </SafeAreaView>
      ) : null}

      {!archiveMode && story.user_id === me && (ownerReplies.length > 0 || ownerReactions.length > 0) ? (
        <SafeAreaView style={lumoStyles.ownerActivity} edges={['bottom']}>
          <View style={lumoStyles.ownerActivityHeader}>
            <Text style={lumoStyles.ownerActivityTitle}>STORY ACTIVITY</Text>
            <Text style={lumoStyles.ownerActivityCount}>{ownerReplies.length + ownerReactions.length}</Text>
          </View>
          {ownerReactions.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={lumoStyles.ownerReactionList}>
              {ownerReactions.slice(0, 8).map((item, reactionIndex) => (
                <View key={item.user_id + item.reaction + reactionIndex} style={lumoStyles.ownerReactionChip}>
                  <Text style={lumoStyles.ownerReactionEmoji}>{item.reaction}</Text>
                  <Text style={lumoStyles.ownerReactionName} numberOfLines={1}>{item.username}</Text>
                </View>
              ))}
            </ScrollView>
          ) : null}
          {ownerReplies.slice(0, 3).map((reply) => (
            <View key={reply.id} style={lumoStyles.ownerReplyRow}>
              <Text style={lumoStyles.ownerReplyName}>@{reply.username}</Text>
              <Text style={lumoStyles.ownerReplyBody} numberOfLines={2}>{reply.body}</Text>
            </View>
          ))}
        </SafeAreaView>
      ) : null}

      {!archiveMode && storyPoll ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.pollOverlay,
            {
              bottom: story.user_id === me
                ? (ownerReplies.length > 0 || ownerReactions.length > 0 ? 224 : 84)
                : (permissions.can_reply || permissions.can_react ? 145 : 84),
            },
          ]}
        >
          <View style={styles.pollCard}>
            <View style={styles.pollHeader}>
              <View style={styles.pollHeadingCopy}>
                <Text style={styles.pollEyebrow}>{t(locale, 'Story poll').toUpperCase()}</Text>
                <Text style={styles.pollQuestion}>{storyPoll.question}</Text>
              </View>
              <Text style={styles.pollTotal}>
                {storyPoll.options.reduce((sum, option) => sum + option.votes, 0).toLocaleString()} {t(locale, 'votes')}
              </Text>
            </View>
            {storyPoll.options.map((option) => {
              const totalVotes = storyPoll.options.reduce((sum, item) => sum + item.votes, 0);
              const showResults = story.user_id === me || !!storyPoll.my_vote_id;
              const percentage = totalVotes > 0 ? Math.round((option.votes / totalVotes) * 100) : 0;
              const selected = storyPoll.my_vote_id === option.id;
              return (
                <Pressable
                  key={option.id}
                  onPress={() => void voteInStoryPoll(option.id)}
                  disabled={votingPoll || !!storyPoll.my_vote_id || story.user_id === me}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: votingPoll || !!storyPoll.my_vote_id || story.user_id === me }}
                  style={[styles.pollOption, selected && styles.pollOptionSelected]}
                >
                  <View style={styles.pollOptionHeading}>
                    <Text style={styles.pollOptionLabel} numberOfLines={2}>{option.label}</Text>
                    {showResults ? (
                      <Text style={styles.pollPercent}>{percentage}%</Text>
                    ) : null}
                  </View>
                  {showResults ? (
                    <View style={styles.pollTrack}>
                      <View style={[styles.pollTrackFill, { width: String(percentage) + '%' }]} />
                    </View>
                  ) : null}
                  {showResults ? (
                    <Text style={styles.pollVotes}>{option.votes.toLocaleString()} {t(locale, 'votes')}</Text>
                  ) : null}
                </Pressable>
              );
            })}
            {pollError ? <Text style={styles.pollError}>{pollError}</Text> : null}
            <Text style={styles.pollFooter}>
              {story.user_id === me ? t(locale, 'Results · Only totals are shared') : storyPoll.my_vote_id ? t(locale, 'Your vote is recorded') : t(locale, 'Choose one option · You can vote once')}
            </Text>
          </View>
        </View>
      ) : !archiveMode && story.user_id === me ? (
        <Pressable
          onPress={openPollEditor}
          accessibilityRole="button"
          accessibilityLabel={t(locale, 'Add a poll to this story')}
          style={[
            styles.addPollButton,
            { bottom: ownerReplies.length > 0 || ownerReactions.length > 0 ? 224 : 84 },
          ]}
        >
          <Ionicons name="stats-chart-outline" size={17} color="#0A0D0A" />
          <Text style={styles.addPollButtonText}>{t(locale, 'Add a poll')}</Text>
        </Pressable>
      ) : null}

      <Modal
        visible={pollEditorVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPollEditorVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.pollModalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.pollModalCard}>
            <View style={styles.pollModalHeader}>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={styles.pollEyebrow}>{t(locale, 'Interactive story').toUpperCase()}</Text>
                <Text style={styles.pollModalTitle}>{t(locale, 'Add a poll')}</Text>
                <Text style={styles.pollModalHint}>{t(locale, 'Ask a question and add two to four choices.')}</Text>
              </View>
              <Pressable
                onPress={() => setPollEditorVisible(false)}
                style={styles.pollCloseButton}
                accessibilityRole="button"
                accessibilityLabel={t(locale, 'Close poll editor')}
              >
                <Ionicons name="close" size={20} color="#F3F5F2" />
              </Pressable>
            </View>
            <ScrollView
              style={styles.pollFormScroll}
              contentContainerStyle={styles.pollFormContent}
              keyboardShouldPersistTaps="handled"
            >
              <TextInput
                value={pollQuestion}
                onChangeText={setPollQuestion}
                placeholder={t(locale, 'Ask a question')}
                placeholderTextColor="#8F9A90"
                maxLength={120}
                style={styles.pollInput}
              />
              <TextInput
                value={pollOptionA}
                onChangeText={setPollOptionA}
                placeholder={t(locale, 'Option 1')}
                placeholderTextColor="#8F9A90"
                maxLength={60}
                style={styles.pollInput}
              />
              <TextInput
                value={pollOptionB}
                onChangeText={setPollOptionB}
                placeholder={t(locale, 'Option 2')}
                placeholderTextColor="#8F9A90"
                maxLength={60}
                style={styles.pollInput}
              />
              <TextInput
                value={pollOptionC}
                onChangeText={setPollOptionC}
                placeholder={t(locale, 'Option 3 (optional)')}
                placeholderTextColor="#8F9A90"
                maxLength={60}
                style={styles.pollInput}
              />
              <TextInput
                value={pollOptionD}
                onChangeText={setPollOptionD}
                placeholder={t(locale, 'Option 4 (optional)')}
                placeholderTextColor="#8F9A90"
                maxLength={60}
                style={styles.pollInput}
              />
              {pollError ? <Text style={styles.pollError}>{pollError}</Text> : null}
            </ScrollView>
            <Pressable
              onPress={() => void createStoryPoll()}
              disabled={savingPoll}
              style={[styles.pollSaveButton, savingPoll && { opacity: 0.6 }]}
              accessibilityRole="button"
            >
              {savingPoll
                ? <ActivityIndicator size="small" color="#0A0D0A" />
                : <Ionicons name="checkmark" size={18} color="#0A0D0A" />}
              <Text style={styles.pollSaveText}>{savingPoll ? t(locale, 'Saving…') : t(locale, 'Save poll')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: colors.mediaBg, alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 12, gap: 10 },
  bars: { flexDirection: 'row', gap: 4, marginTop: 6 },
  bar: { height: 3, borderRadius: 2, backgroundColor: colors.mediaText },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: colors.mediaText, fontWeight: '700' },
  time: { color: colors.mediaText, fontSize: 11 },
  archiveBadge: { color: '#D8FF72', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, gap: 10 },
  ownerActivity: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    maxHeight: 210,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 18,
    borderRadius: 16,
    gap: 7,
    backgroundColor: 'rgba(8,12,9,0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  ownerActivityHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ownerActivityTitle: { color: '#D8FF72', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  ownerActivityCount: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  ownerReactionList: { gap: 6 },
  ownerReactionChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.1)' },
  ownerReactionEmoji: { fontSize: 14 },
  ownerReactionName: { maxWidth: 72, color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
  ownerReplyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  ownerReplyName: { color: '#D8FF72', fontSize: 10, fontWeight: '900' },
  ownerReplyBody: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 10, lineHeight: 14 },
  reactionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  reactionButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,16,12,0.72)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.24)' },
  reactionButtonActive: { borderColor: '#D8FF72', backgroundColor: 'rgba(216,255,114,0.22)' },
  reactionText: { fontSize: 21 },
  replyRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 4, paddingLeft: 15, borderRadius: 26, backgroundColor: 'rgba(12,16,12,0.78)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)' },
  replyInput: { flex: 1, minWidth: 0, minHeight: 40, color: '#FFFFFF', fontSize: 13 },
  sendReplyButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#D8FF72' },
  pollOverlay: { position: 'absolute', left: 12, right: 12, alignItems: 'center' },
  pollCard: {
    width: '100%',
    maxWidth: 440,
    padding: 13,
    borderRadius: 18,
    gap: 8,
    backgroundColor: 'rgba(8,12,9,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  pollHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  pollHeadingCopy: { flex: 1, minWidth: 0, gap: 4 },
  pollEyebrow: { color: '#D8FF72', fontSize: 8, fontWeight: '900', letterSpacing: 1.3 },
  pollQuestion: { color: '#FFFFFF', fontSize: 14, lineHeight: 19, fontWeight: '900' },
  pollTotal: { color: '#AEB8AD', fontSize: 9, fontWeight: '700' },
  pollOption: {
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 5,
  },
  pollOptionSelected: { borderColor: '#D8FF72', backgroundColor: 'rgba(216,255,114,0.12)' },
  pollOptionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pollOptionLabel: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  pollPercent: { color: '#D8FF72', fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'] },
  pollTrack: { height: 4, overflow: 'hidden', borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)' },
  pollTrackFill: { height: 4, borderRadius: 3, backgroundColor: '#D8FF72' },
  pollVotes: { color: '#AEB8AD', fontSize: 8, fontWeight: '600' },
  pollFooter: { color: '#AEB8AD', fontSize: 9, lineHeight: 13 },
  pollError: { color: '#FF9B9B', fontSize: 10, lineHeight: 15 },
  addPollButton: {
    position: 'absolute',
    left: 24,
    right: 24,
    minHeight: 44,
    maxWidth: 440,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#D8FF72',
  },
  addPollButtonText: { color: '#0A0D0A', fontSize: 12, fontWeight: '900' },
  pollModalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  pollModalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '88%',
    padding: 17,
    borderRadius: 22,
    gap: 12,
    backgroundColor: '#101610',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  pollModalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  pollModalTitle: { color: '#F3F5F2', fontSize: 20, fontWeight: '900', letterSpacing: -0.4 },
  pollModalHint: { color: '#AEB8AD', fontSize: 11, lineHeight: 16 },
  pollCloseButton: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  pollFormScroll: { flexShrink: 1 },
  pollFormContent: { gap: 9, paddingBottom: 4 },
  pollInput: {
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    color: '#F3F5F2',
    backgroundColor: '#1A241A',
    borderWidth: 1,
    borderColor: '#354335',
    fontSize: 12,
  },
  pollSaveButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 13,
    backgroundColor: '#D8FF72',
  },
  pollSaveText: { color: '#0A0D0A', fontSize: 12, fontWeight: '900' },
});
