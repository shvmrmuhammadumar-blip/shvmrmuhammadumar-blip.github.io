import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from "expo-router";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { usePreferences } from "../lib/preferences";
import { getUserFacingError } from "../lib/user-facing-error";
import {
  DEFAULT_PROFILE_STUDIO_SETTINGS,
  PROFILE_STUDIO_ACCENTS,
  PROFILE_STUDIO_COVERS,
  PROFILE_STUDIO_RINGS,
  PROFILE_STUDIO_THEMES,
  saveProfileStudioSettings,
  getProfileStudioSettings,
  type ProfileStudioSettings,
  type ProfileStudioThemeId,
  type ProfileStudioAccentId,
  type ProfileStudioCoverId,
  type ProfileStudioRingId,
} from "../lib/profile-studio";

type StudioPost = {
  id: string;
  image_url: string | null;
  video_url: string | null;
  caption: string | null;
  media_type: string | null;
};

type StudioProfile = {
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

function CoverArtwork({
  settings,
  compact = false,
}: {
  settings: ProfileStudioSettings;
  compact?: boolean;
}) {
  const theme = PROFILE_STUDIO_THEMES[settings.theme];
  const initial = settings.theme === "sandstone" ? "S" : settings.theme === "forest" ? "L" : "L";

  if (settings.cover === "none") return null;

  return (
    <View
      style={{
        height: compact ? 76 : 112,
        borderRadius: compact ? 15 : 20,
        overflow: "hidden",
        justifyContent: "flex-end",
        padding: compact ? 13 : 18,
        backgroundColor: theme.cover,
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.10)",
      }}
    >
      {settings.cover === "horizon" ? (
        <>
          <View style={{ position: "absolute", right: -16, top: -38, width: compact ? 142 : 205, height: compact ? 142 : 205, borderRadius: 999, backgroundColor: theme.coverAccent, opacity: 0.86 }} />
          <View style={{ position: "absolute", right: compact ? 33 : 50, bottom: compact ? -67 : -92, width: compact ? 165 : 235, height: compact ? 92 : 122, borderRadius: 999, backgroundColor: settings.accent === "champagne" ? "#8A7051" : "#526274", opacity: 0.55, transform: [{ rotate: "-16deg" }] }} />
        </>
      ) : null}
      {settings.cover === "grid" ? (
        <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row", opacity: 0.32 }}>
          {Array.from({ length: 7 }, (_, index) => (
            <View key={index} style={{ flex: 1, borderRightWidth: 1, borderColor: theme.coverMuted }} />
          ))}
        </View>
      ) : null}
      {settings.cover === "monogram" ? (
        <Text style={{ position: "absolute", right: compact ? 13 : 20, top: compact ? -18 : -28, fontSize: compact ? 94 : 132, fontWeight: "900", color: theme.coverAccent, opacity: 0.9 }}>
          {initial}
        </Text>
      ) : null}
      <Text style={{ color: theme.coverMuted, fontSize: compact ? 8 : 9, fontWeight: "800", letterSpacing: 1.7 }}>
        LUMO / PROFILE
      </Text>
      <Text style={{ color: theme.coverText, fontSize: compact ? 14 : 17, fontWeight: "800", marginTop: 4 }}>
        YOUR SPACE
      </Text>
    </View>
  );
}

export default function ProfileStudioScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { palette } = usePreferences();
  const { width } = useWindowDimensions();
  const userId = session?.user.id ?? "";
  const [settings, setSettings] = useState<ProfileStudioSettings>(DEFAULT_PROFILE_STUDIO_SETTINGS);
  const [savedSnapshot, setSavedSnapshot] = useState(JSON.stringify(DEFAULT_PROFILE_STUDIO_SETTINGS));
  const [profile, setProfile] = useState<StudioProfile | null>(null);
  const [posts, setPosts] = useState<StudioPost[]>([]);
  const [followers, setFollowers] = useState(0);
  const [following, setFollowing] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const theme = PROFILE_STUDIO_THEMES[settings.theme];
  const accent = PROFILE_STUDIO_ACCENTS[settings.accent].color;
  const hasChanges = JSON.stringify(settings) !== savedSnapshot;
  const wideLayout = width >= 980;

  const load = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorText("");
    try {
      const [stored, profileResult, postsResult, followersResult, followingResult] = await Promise.all([
        getProfileStudioSettings(userId),
        supabase.from("profiles").select("username, full_name, avatar_url").eq("id", userId).maybeSingle(),
        supabase.from("posts").select("id, image_url, video_url, caption, media_type").eq("user_id", userId).order("created_at", { ascending: false }).limit(30),
        supabase.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", userId),
        supabase.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", userId),
      ]);

      if (profileResult.error) throw profileResult.error;
      if (postsResult.error) throw postsResult.error;
      setSettings(stored);
      setSavedSnapshot(JSON.stringify(stored));
      setProfile(profileResult.data);
      setPosts(postsResult.data ?? []);
      setFollowers(followersResult.count ?? 0);
      setFollowing(followingResult.count ?? 0);
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: "generic", operation: "load profile studio" }));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = useCallback((patch: Partial<ProfileStudioSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  const togglePinned = useCallback((postId: string) => {
    setSettings((current) => {
      const exists = current.pinnedPostIds.includes(postId);
      if (exists) {
        return { ...current, pinnedPostIds: current.pinnedPostIds.filter((id) => id !== postId) };
      }
      if (current.pinnedPostIds.length >= 3) return current;
      return { ...current, pinnedPostIds: [...current.pinnedPostIds, postId] };
    });
  }, []);

  const save = useCallback(async () => {
    if (!userId || saving) return;
    setSaving(true);
    setErrorText("");
    try {
      await saveProfileStudioSettings(userId, settings);
      setSavedSnapshot(JSON.stringify(settings));
    } catch (error) {
      setErrorText(getUserFacingError(error, { context: "generic", operation: "save profile studio" }));
    } finally {
      setSaving(false);
    }
  }, [saving, settings, userId]);

  const pinnedCount = settings.pinnedPostIds.length;
  const selectedThemeLabel = theme.label;
  const profileName = profile?.full_name?.trim() || profile?.username || "Lumo member";
  const profileHandle = profile?.username ? "@" + profile.username : "@member";

  const colors = useMemo(() => ({
    page: palette.bg,
    card: palette.surface,
    raised: palette.surfaceRaised,
    text: palette.text,
    muted: palette.muted,
    border: palette.border,
  }), [palette]);

  const sectionTitle = (eyebrow: string, heading: string, description?: string) => (
    <View style={{ gap: 4, marginBottom: 14 }}>
      <Text style={{ color: accent, fontSize: 9, fontWeight: "900", letterSpacing: 1.6 }}>{eyebrow}</Text>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>{heading}</Text>
      {description ? <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{description}</Text> : null}
    </View>
  );

  const panelStyle = {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  } as const;

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/profile" as never);
  };

  if (!userId) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>Sign in to customize your profile.</Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView contentContainerStyle={{ width: "100%", maxWidth: 1160, alignSelf: "center", paddingHorizontal: width < 600 ? 16 : 28, paddingTop: 18, paddingBottom: 36, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back to profile" style={{ width: 42, height: 42, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="arrow-back" size={19} color={colors.text} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: colors.text, fontSize: width < 600 ? 22 : 27, fontWeight: "900", letterSpacing: -0.7 }}>Profile Studio</Text>
            <Text style={{ color: colors.muted, fontSize: 12, marginTop: 3 }}>Shape the visual identity of your LUMO profile.</Text>
          </View>
          <Pressable onPress={() => setSettings(DEFAULT_PROFILE_STUDIO_SETTINGS)} disabled={!hasChanges || saving} style={{ paddingHorizontal: 13, height: 40, borderRadius: 12, borderWidth: 1, borderColor: colors.border, justifyContent: "center", opacity: hasChanges && !saving ? 1 : 0.45 }}>
            <Text style={{ color: colors.text, fontSize: 11, fontWeight: "800" }}>Reset</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={{ minHeight: 280, alignItems: "center", justifyContent: "center", gap: 12 }}>
            <ActivityIndicator color={accent} />
            <Text style={{ color: colors.muted, fontSize: 12 }}>Preparing your profile studio…</Text>
          </View>
        ) : (
          <View style={{ flexDirection: wideLayout ? "row" : "column", alignItems: "flex-start", gap: 18 }}>
            <View style={{ width: wideLayout ? 360 : "100%", gap: 14 }}>
              <View style={{ ...panelStyle, padding: 18 }}>
                {sectionTitle("LIVE PREVIEW", "Your profile", "Changes appear here before you save them.")}
                <View style={{ borderRadius: 18, overflow: "hidden", backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border }}>
                  <CoverArtwork settings={settings} compact />
                  <View style={{ padding: 15, gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={{ width: 66, height: 66, borderRadius: 33, padding: settings.avatarRing === "none" ? 0 : settings.avatarRing === "double" ? 5 : 3, borderWidth: settings.avatarRing === "none" ? 0 : 1, borderColor: accent, backgroundColor: settings.avatarRing === "double" ? accent : "transparent" }}>
                        {profile?.avatar_url ? (
                          <Image source={{ uri: profile.avatar_url }} style={{ width: "100%", height: "100%", borderRadius: 99 }} contentFit="cover" />
                        ) : (
                          <View style={{ flex: 1, borderRadius: 99, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
                            <Ionicons name="person" size={25} color={colors.muted} />
                          </View>
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: "800" }}>{profileName}</Text>
                        <Text style={{ color: colors.muted, fontSize: 11 }}>{profileHandle}</Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderColor: colors.border, paddingTop: 12 }}>
                      {[["POSTS", String(posts.length)], ["FOLLOWERS", followers.toLocaleString()], ["FOLLOWING", following.toLocaleString()]].map(([label, value]) => (
                        <View key={label} style={{ alignItems: "center", gap: 3 }}>
                          <Text style={{ color: colors.text, fontSize: 14, fontWeight: "900" }}>{value}</Text>
                          <Text style={{ color: colors.muted, fontSize: 8, fontWeight: "800", letterSpacing: 0.8 }}>{label}</Text>
                        </View>
                      ))}
                    </View>
                    <View style={{ height: 3, borderRadius: 3, backgroundColor: colors.border, overflow: "hidden" }}>
                      <View style={{ width: "56%", height: 3, borderRadius: 3, backgroundColor: accent }} />
                    </View>
                  </View>
                </View>
                <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: accent }} />
                  <Text style={{ color: colors.muted, fontSize: 10, fontWeight: "700" }}>{selectedThemeLabel} theme · {pinnedCount}/3 pinned</Text>
                </View>
              </View>

              <View style={panelStyle}>
                {sectionTitle("PROFILE HIGHLIGHTS", "Pinned content", "Choose up to three posts to keep at the top of your profile.")}
                {posts.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {posts.slice(0, 6).map((post) => {
                      const selected = settings.pinnedPostIds.includes(post.id);
                      return (
                        <Pressable key={post.id} onPress={() => togglePinned(post.id)} accessibilityRole="button" accessibilityState={{ selected }} style={{ width: "31.5%", aspectRatio: 1, borderRadius: 12, overflow: "hidden", borderWidth: selected ? 2 : 1, borderColor: selected ? accent : colors.border, backgroundColor: colors.raised }}>
                          {post.image_url ? <Image source={{ uri: post.image_url }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Ionicons name="play-circle-outline" size={24} color={colors.muted} /></View>}
                          {selected ? <View style={{ position: "absolute", top: 6, right: 6, width: 23, height: 23, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: accent }}><Ionicons name="checkmark" size={14} color="#10161C" /></View> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={{ color: colors.muted, fontSize: 12 }}>Your published posts will appear here when available.</Text>
                )}
                <Text style={{ color: colors.muted, fontSize: 10, marginTop: 10 }}>{pinnedCount === 3 ? "Maximum reached. Remove a post to choose another." : "Select " + (3 - pinnedCount) + " more to fill the pinned row."}</Text>
              </View>
            </View>

            <View style={{ flex: 1, width: wideLayout ? undefined : "100%", gap: 14 }}>
              <View style={panelStyle}>
                {sectionTitle("01 / PROFILE THEME", "Choose a visual direction", "These presets affect your profile cover and identity treatment, not the app-wide theme.")}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {(Object.keys(PROFILE_STUDIO_THEMES) as ProfileStudioThemeId[]).map((id) => {
                    const option = PROFILE_STUDIO_THEMES[id];
                    const selected = settings.theme === id;
                    return (
                      <Pressable key={id} onPress={() => update({ theme: id })} accessibilityRole="button" accessibilityState={{ selected }} style={{ flexGrow: 1, flexBasis: width < 600 ? "30%" : 140, minWidth: 104, padding: 11, borderRadius: 13, backgroundColor: selected ? colors.raised : colors.card, borderWidth: selected ? 2 : 1, borderColor: selected ? accent : colors.border, gap: 8 }}>
                        <View style={{ height: 42, borderRadius: 8, overflow: "hidden", backgroundColor: option.cover }}>
                          <View style={{ position: "absolute", right: -8, top: -16, width: 70, height: 70, borderRadius: 50, backgroundColor: option.coverAccent }} />
                        </View>
                        <Text style={{ color: colors.text, fontSize: 11, fontWeight: "800" }}>{option.label}</Text>
                        {selected ? <Text style={{ color: accent, fontSize: 8, fontWeight: "900", letterSpacing: 0.8 }}>SELECTED</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={panelStyle}>
                {sectionTitle("02 / ACCENT COLOR", "Set your signature color", "Used for selected details, buttons and avatar treatment.")}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 13 }}>
                  {(Object.keys(PROFILE_STUDIO_ACCENTS) as ProfileStudioAccentId[]).map((id) => {
                    const option = PROFILE_STUDIO_ACCENTS[id];
                    const selected = settings.accent === id;
                    return (
                      <Pressable key={id} onPress={() => update({ accent: id })} accessibilityRole="button" accessibilityLabel={option.label + " accent"} accessibilityState={{ selected }} style={{ alignItems: "center", gap: 7, minWidth: 58 }}>
                        <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: option.color, borderWidth: selected ? 3 : 1, borderColor: selected ? colors.text : colors.border }}>
                          {selected ? <Ionicons name="checkmark" size={16} color="#10161C" /> : null}
                        </View>
                        <Text style={{ color: selected ? colors.text : colors.muted, fontSize: 9, fontWeight: selected ? "800" : "600" }}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={panelStyle}>
                {sectionTitle("03 / COVER DESIGN", "Choose your cover", "A restrained graphic layer at the top of your profile.")}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
                  {PROFILE_STUDIO_COVERS.map((option) => {
                    const selected = settings.cover === option.id;
                    return (
                      <Pressable key={option.id} onPress={() => update({ cover: option.id as ProfileStudioCoverId })} accessibilityRole="button" accessibilityState={{ selected }} style={{ flexGrow: 1, flexBasis: width < 600 ? "44%" : 150, minWidth: 125, borderRadius: 12, padding: 11, borderWidth: selected ? 2 : 1, borderColor: selected ? accent : colors.border, backgroundColor: selected ? colors.raised : colors.card, gap: 4 }}>
                        <Text style={{ color: colors.text, fontSize: 11, fontWeight: "800" }}>{option.label}</Text>
                        <Text style={{ color: colors.muted, fontSize: 9, lineHeight: 14 }}>{option.description}</Text>
                        {selected ? <Text style={{ color: accent, fontSize: 8, fontWeight: "900", marginTop: 3 }}>SELECTED</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={panelStyle}>
                {sectionTitle("04 / AVATAR EFFECT", "Avatar frame", "Add a subtle frame without changing your photo.")}
                <View style={{ flexDirection: "row", gap: 9 }}>
                  {PROFILE_STUDIO_RINGS.map((option) => {
                    const selected = settings.avatarRing === option.id;
                    return (
                      <Pressable key={option.id} onPress={() => update({ avatarRing: option.id as ProfileStudioRingId })} accessibilityRole="button" accessibilityState={{ selected }} style={{ flex: 1, minHeight: 42, borderRadius: 11, alignItems: "center", justifyContent: "center", borderWidth: selected ? 2 : 1, borderColor: selected ? accent : colors.border, backgroundColor: selected ? colors.raised : colors.card }}>
                        <Text style={{ color: selected ? colors.text : colors.muted, fontSize: 10, fontWeight: "800" }}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {errorText ? <Text style={{ color: palette.danger, fontSize: 11 }}>{errorText}</Text> : null}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 4 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.muted, fontSize: 10 }}>Saved on this device</Text>
                  <Text style={{ color: colors.muted, fontSize: 9, marginTop: 2 }}>Cloud profile sync is not enabled yet.</Text>
                </View>
                <Pressable onPress={() => void save()} disabled={!hasChanges || saving} style={{ minWidth: 142, height: 46, borderRadius: 13, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: accent, opacity: hasChanges && !saving ? 1 : 0.48 }}>
                  {saving ? <ActivityIndicator size="small" color="#10161C" /> : <Ionicons name="checkmark" size={17} color="#10161C" />}
                  <Text style={{ color: "#10161C", fontSize: 11, fontWeight: "900" }}>{saving ? "SAVING" : "SAVE CHANGES"}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
        {!loading && errorText ? <Text style={{ color: palette.danger, fontSize: 11 }}>{errorText}</Text> : null}
      </ScrollView>
    </View>
  );
}
