import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { useSegments } from 'expo-router';
import { getAppContentWidth } from '../lib/responsive';
import Ionicons from '@expo/vector-icons/Ionicons';
import Avatar from './Avatar';
import type { ProfileFrameSlug } from './ProfileCosmeticFrame';
import LumoLikeIcon from './LumoLikeIcon';
import LumoVideoPlayer from './LumoVideoPlayer';
import { colors } from '../lib/theme';
import { timeAgo } from '../lib/api';
import { supabase } from '../lib/supabase';
import type { Post } from '../lib/types';
import { useThemedStyles } from "../lib/theme-styles";
import { usePreferences } from "../lib/preferences";

type Props = {
  post: Post;
  myId: string;
  profileFrameSlug?: ProfileFrameSlug | null;
  onLike: (post: Post) => void;
  onOpenComments: (post: Post) => void;
  onOpenUser: (userId: string) => void;
  onSave?: (post: Post) => void;
  isSaved?: boolean;
  onDeletePost?: (post: Post) => void;
  onShare: (post: Post) => void;
  onOpenVideo?: (post: Post) => void;
  autoPlayVideo?: boolean;
  sensitiveContentMode?: 'show' | 'blur' | 'hide';
};

function formatCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return count.toString();
}

export default function PostCard({
  post,
  myId,
  profileFrameSlug,
  onLike,
  onOpenComments,
  onOpenUser,
  onSave,
  isSaved = false,
  onDeletePost,
  onShare,
  onOpenVideo,
  autoPlayVideo = false,
  sensitiveContentMode,
}: Props) {
  const lumoStyles = useThemedStyles(styles);
  const { palette } = usePreferences();
  const [menuVisible, setMenuVisible] = useState(false);
  const [sensitiveRevealed, setSensitiveRevealed] = useState(false);
  const [viewerSensitiveMode, setViewerSensitiveMode] = useState<'show' | 'blur' | 'hide'>('blur');

  useEffect(() => {
    if (sensitiveContentMode) return;
    let active = true;
    void (supabase as any).from('content_preferences')
      .select('sensitive_content_mode')
      .eq('user_id', myId)
      .maybeSingle()
      .then(({ data, error }: { data: { sensitive_content_mode?: 'show' | 'blur' | 'hide' } | null; error: unknown }) => {
        if (error) throw error;
        if (active) setViewerSensitiveMode(data?.sensitive_content_mode ?? 'blur');
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [myId, sensitiveContentMode]);

  useEffect(() => {
    setSensitiveRevealed(false);
  }, [post.id, post.is_sensitive]);

  const effectiveSensitiveMode = sensitiveContentMode ?? viewerSensitiveMode;
  const isSensitiveMasked = Boolean(
    post.is_sensitive && effectiveSensitiveMode === 'blur' && !sensitiveRevealed,
  );
  const lastMediaTapRef = useRef(0);
  const heartScale = useRef(new Animated.Value(0.3)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const segments = useSegments();
  const availableWidth = getAppContentWidth(viewportWidth, segments[0] === '(tabs)');
  const isWideLayout = availableWidth >= 900;
  const cardWidth = isWideLayout
    ? Math.min(availableWidth - 80, 720)
    : availableWidth - 24;
  const mediaHeight = isWideLayout
    ? Math.min(560, cardWidth * 0.72)
    : Math.min(560, Math.max(280, cardWidth * 1.05));
  const videoHeight = Math.min(720, Math.max(420, viewportHeight * 0.72));
  const isVideoPost =
    post.media_type === "video" || Boolean(post.video_url);
  const likes = post.likes ?? [];
  const comments = post.comments ?? [];
  const liked = likes.some((l) => l.user_id === myId);
  const likeCount = likes.length;
  const commentCount = comments[0]?.count ?? 0;
  const username = post.profiles?.username ?? 'user';
  const isMine = post.user_id === myId;

  const handleShare = () => onShare(post);

  const burstLike = () => {
    heartScale.stopAnimation();
    heartOpacity.stopAnimation();
    heartScale.setValue(0.3);
    heartOpacity.setValue(1);
    Animated.parallel([
      Animated.spring(heartScale, {
        toValue: 1.12,
        useNativeDriver: true,
        speed: 15,
        bounciness: 9,
      }),
      Animated.sequence([
        Animated.delay(220),
        Animated.timing(heartOpacity, {
          toValue: 0,
          duration: 460,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  };

  const handleMediaPress = () => {
    const now = Date.now();
    if (now - lastMediaTapRef.current < 280) {
      lastMediaTapRef.current = 0;
      burstLike();
      if (!liked) onLike(post);
      return;
    }
    lastMediaTapRef.current = now;
  };

  if (post.is_sensitive && effectiveSensitiveMode === 'hide') return null;

  return (
    <View style={[lumoStyles.card, { width: cardWidth }]}>
      {/* Header */}
      <View style={lumoStyles.header}>
        <Pressable
          style={lumoStyles.authorRow}
          onPress={() => onOpenUser(post.user_id)}
          accessibilityRole="button"
          accessibilityLabel={`Open profile of ${username}`}
        >
          <Avatar uri={post.profiles?.avatar_url} name={username} size={38} hasStory={false} frameSlug={profileFrameSlug} />
          <View style={lumoStyles.authorMeta}>
            <View style={lumoStyles.nameRow}>
              <Text style={lumoStyles.username}>{username}</Text>
              <Ionicons name="checkmark-circle" size={14} color={colors.verified} style={lumoStyles.verifiedIcon} />
            </View>
            <Text style={lumoStyles.timeMeta}>{timeAgo(post.created_at)} ago</Text>
          </View>
        </Pressable>

        <Pressable
          onPress={() => setMenuVisible(true)}
          hitSlop={10}
          style={lumoStyles.menuTrigger}
          accessibilityRole="button"
          accessibilityLabel="Post options"
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
        </Pressable>
      </View>

      {/* Media */}
      {isVideoPost ? (
        post.video_url ? (
          <View style={[lumoStyles.mediaContainer, { height: videoHeight }]}>
            <LumoVideoPlayer
              uri={post.video_url}
              analytics={{ ownerId: post.user_id, contentId: post.id, contentType: 'post' }}
              style={lumoStyles.videoPlayer}
              bottomInset={8}
              autoPlay={autoPlayVideo && !isSensitiveMasked}
              compact
              onOpenClip={() => onOpenVideo?.(post)}
            />
            {isSensitiveMasked ? (
              <Pressable
                style={lumoStyles.sensitiveOverlay}
                onPress={() => setSensitiveRevealed(true)}
                accessibilityRole="button"
                accessibilityLabel="Reveal sensitive content"
              >
                <Ionicons name="eye-off-outline" size={30} color="#FFFFFF" />
                <Text style={lumoStyles.sensitiveOverlayTitle}>Sensitive content</Text>
                <Text style={lumoStyles.sensitiveOverlayHint}>Tap to reveal</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={[lumoStyles.mediaUnavailable, { height: mediaHeight }]}>
            <Ionicons name="videocam-off-outline" size={34} color={colors.muted} />
            <Text style={lumoStyles.mediaUnavailableText}>Video unavailable</Text>
          </View>
        )
      ) : post.image_url ? (
        <View style={[lumoStyles.mediaContainer, { height: mediaHeight }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleMediaPress}
            accessibilityRole="button"
            accessibilityLabel="Double tap to like post"
          >
            <Image
              source={{ uri: post.image_url }}
              style={lumoStyles.image}
              contentFit="contain"
              transition={250}
            />
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                alignItems: "center",
                justifyContent: "center",
                opacity: heartOpacity,
                transform: [{ scale: heartScale }, { rotate: "-10deg" }],
              }}
            >
              <LumoLikeIcon size={104} active color={palette.like} />
            </Animated.View>
          </Pressable>
          {isSensitiveMasked ? (
            <Pressable
              style={lumoStyles.sensitiveOverlay}
              onPress={() => setSensitiveRevealed(true)}
              accessibilityRole="button"
              accessibilityLabel="Reveal sensitive content"
            >
              <Ionicons name="eye-off-outline" size={30} color="#FFFFFF" />
              <Text style={lumoStyles.sensitiveOverlayTitle}>Sensitive content</Text>
              <Text style={lumoStyles.sensitiveOverlayHint}>Tap to reveal</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Action Bar */}
      <View style={lumoStyles.actionBar}>
        <View style={lumoStyles.leftActions}>
          <Pressable
            onPress={() => onLike(post)}
            hitSlop={8}
            style={lumoStyles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={liked ? 'Unlike post' : 'Like post'}
          >
            <LumoLikeIcon size={26} active={liked} color={liked ? palette.like : palette.text} />
            {likeCount > 0 && (
              <Text style={[lumoStyles.actionCount, liked && { color: palette.like }]}>
                {formatCount(likeCount)}
              </Text>
            )}
          </Pressable>

          <Pressable
            onPress={() => onOpenComments(post)}
            hitSlop={8}
            style={lumoStyles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel="View comments"
          >
            <Ionicons name="chatbubble-outline" size={24} color={colors.text} />
            {commentCount > 0 && (
              <Text style={lumoStyles.actionCount}>{formatCount(commentCount)}</Text>
            )}
          </Pressable>

          <Pressable
            onPress={handleShare}
            hitSlop={8}
            style={lumoStyles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel="Forward post"
          >
            <Ionicons name="arrow-redo-outline" size={22} color={colors.lime} />
          </Pressable>
        </View>

        {onSave && (
          <Pressable
            onPress={() => onSave(post)}
            hitSlop={8}
            style={lumoStyles.saveBtn}
            accessibilityRole="button"
            accessibilityLabel={isSaved ? 'Remove from saved' : 'Save post'}
          >
            <Ionicons
              name={isSaved ? 'bookmark' : 'bookmark-outline'}
              size={25}
              color={isSaved ? colors.lime : colors.text}
            />
          </Pressable>
        )}
      </View>

      {/* Body & Caption */}
      <View style={lumoStyles.body}>
        {likeCount > 0 && (
          <Text style={lumoStyles.likesSnippet}>
            Liked by <Text style={lumoStyles.boldText}>{formatCount(likeCount)}</Text>{' '}
            {likeCount === 1 ? 'person' : 'people'}
          </Text>
        )}

        {!!post.caption && (
          <Text style={lumoStyles.caption}>
            <Text style={lumoStyles.captionUsername}>{username} </Text>
            {post.caption}
          </Text>
        )}

        {commentCount > 0 && (
          <Pressable onPress={() => onOpenComments(post)} hitSlop={6}>
            <Text style={lumoStyles.viewComments}>
              View all {commentCount} {commentCount === 1 ? 'comment' : 'comments'}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Options Menu Modal */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable style={lumoStyles.modalOverlay} onPress={() => setMenuVisible(false)}>
          <View style={lumoStyles.modalSheet}>
            <View style={lumoStyles.modalHandle} />
            <Pressable
              style={lumoStyles.modalItem}
              onPress={() => {
                setMenuVisible(false);
                void handleShare();
              }}
            >
              <Ionicons name="share-outline" size={22} color={colors.text} />
              <Text style={lumoStyles.modalItemText}>Forward to...</Text>
            </Pressable>

            {onSave && (
              <Pressable
                style={lumoStyles.modalItem}
                onPress={() => {
                  setMenuVisible(false);
                  onSave(post);
                }}
              >
                <Ionicons
                  name={isSaved ? 'bookmark' : 'bookmark-outline'}
                  size={22}
                  color={isSaved ? colors.lime : colors.text}
                />
                <Text style={lumoStyles.modalItemText}>
                  {isSaved ? 'Remove from Saved' : 'Save Post'}
                </Text>
              </Pressable>
            )}

            {isMine && onDeletePost && (
              <Pressable
                style={lumoStyles.modalItem}
                onPress={() => {
                  setMenuVisible(false);
                  onDeletePost(post);
                }}
              >
                <Ionicons name="trash-outline" size={22} color={colors.danger} />
                <Text style={[lumoStyles.modalItemText, { color: colors.danger }]}>
                  Delete Post
                </Text>
              </Pressable>
            )}

            <Pressable
              style={[lumoStyles.modalItem, lumoStyles.modalCancelItem]}
              onPress={() => setMenuVisible(false)}
            >
              <Text style={lumoStyles.modalCancelText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    marginBottom: 26,
    marginHorizontal: 0,
    backgroundColor: "#12161C",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#252D23",
    overflow: "hidden",
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  authorMeta: {
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  username: {
    fontWeight: '800',
    fontSize: 15,
    color: colors.text,
    letterSpacing: -0.2,
  },
  verifiedIcon: {
    marginTop: 1,
  },
  timeMeta: {
    color: colors.muted,
    fontSize: 12,
  },
  menuTrigger: {
    padding: 6,
  },
  mediaContainer: {
    width: "100%",
    backgroundColor: "#090C12",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  videoPlayer: {
    width: "100%",
    height: "100%",
  },
  sensitiveOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 20,
    backgroundColor: "rgba(5,8,7,0.9)",
  },
  sensitiveOverlayTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 0.1,
  },
  sensitiveOverlayHint: {
    color: "#D6DFD6",
    fontSize: 11,
    fontWeight: "700",
  },
  mediaUnavailable: {
    width: "100%",
    backgroundColor: "#12161C",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  mediaUnavailableText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionCount: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    padding: 2,
  },
  body: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 5,
  },
  likesSnippet: {
    color: colors.muted,
    fontSize: 13,
  },
  boldText: {
    color: colors.text,
    fontWeight: '700',
  },
  caption: {
    color: colors.text,
    lineHeight: 20,
    fontSize: 14,
  },
  captionUsername: {
    fontWeight: '800',
    color: colors.text,
  },
  viewComments: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surfaceRaised,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 6,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  modalHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  modalItemText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  modalCancelItem: {
    borderBottomWidth: 0,
    justifyContent: 'center',
    marginTop: 6,
  },
  modalCancelText: {
    color: colors.muted,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
