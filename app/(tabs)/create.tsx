import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Alert } from "../../lib/alert";
import { Image } from "expo-image";
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, useSegments } from "expo-router";
import { getAppContentWidth } from "../../lib/responsive";
import { useAuth } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import {
  pickPostMedia,
  uploadPostMedia,
  type PickedPostMedia,
} from "../../lib/api";
import { colors } from "../../lib/theme";
import { useThemedStyles, resolveThemeColor } from "../../lib/theme-styles";


type PostVisibility = "public" | "followers" | "close_circle" | "private";

const VISIBILITY_OPTIONS: {
  value: PostVisibility;
  label: string;
  description: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
}[] = [
  { value: "public", label: "Everyone", description: "Anyone on LUMO can see this post.", icon: "globe-outline" },
  { value: "followers", label: "Followers", description: "Only people who follow you can see it.", icon: "people-outline" },
  { value: "close_circle", label: "Close Circle", description: "Only people in your Close Circle can see it.", icon: "heart-outline" },
  { value: "private", label: "Only me", description: "Only you can see this post.", icon: "lock-closed-outline" },
];

export default function CreatePost() {
  const lumoStyles = useThemedStyles(styles);
  const { session } = useAuth();
  const me = session!.user.id;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const segments = useSegments();
  const contentWidth = getAppContentWidth(width, segments[0] === "(tabs)");
  const previewSize = Math.max(0, Math.min(contentWidth - 32, 340));

  const [media, setMedia] = useState<PickedPostMedia | null>(null);
  const [caption, setCaption] = useState("");
  const [isSensitive, setIsSensitive] = useState(false);
  const [visibility, setVisibility] = useState<PostVisibility>("public");
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    try {
      const picked = await pickPostMedia();
      if (picked) setMedia(picked);
    } catch (error) {
      Alert.alert(
        "Media library unavailable",
        error instanceof Error ? error.message : "Please try again.",
      );
    }
  };

  const share = async () => {
    if (!media || busy) return;

    setBusy(true);

    try {
      const uploaded = await uploadPostMedia(media, me);
      const isVideo = media.type === "video";

      const { error } = await supabase.from("posts").insert({
        user_id: me,
        image_url: isVideo ? null : uploaded.publicUrl,
        video_url: isVideo ? uploaded.publicUrl : null,
        media_type: media.type,
        media_path: uploaded.path,
        media_mime_type: media.mimeType,
        media_file_name: media.fileName,
        caption: caption.trim() || null,
        is_sensitive: isSensitive,
        visibility,
      });

      if (error) {
        await supabase.storage.from("images").remove([uploaded.path]);
        throw error;
      }

      setMedia(null);
      setCaption("");
      setIsSensitive(false);
      setVisibility("public");
      router.navigate("/(tabs)");
    } catch (error) {
      Alert.alert(
        "Could not share",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView keyboardShouldPersistTaps="handled" style={lumoStyles.screen}>
        <View style={lumoStyles.header}>
          <Text style={lumoStyles.title}>New post</Text>
          <Text style={lumoStyles.subtitle}>
            Share a photo or a video with your community.
          </Text>
        </View>

        <Pressable
          onPress={choose}
          style={[
            lumoStyles.photoPicker,
            { width: previewSize, height: previewSize },
          ]}
        >
          {media?.type === "image" ? (
            <Image
              source={{ uri: media.uri }}
              style={lumoStyles.photoPreview}
              contentFit="cover"
            />
          ) : media?.type === "video" ? (
            <View style={lumoStyles.videoPreview}>
              <View style={lumoStyles.videoPreviewIcon}>
                <Ionicons name="play" size={30} color={colors.lime} />
              </View>
              <Text style={lumoStyles.videoPreviewTitle}>Video selected</Text>
              <Text style={lumoStyles.videoPreviewName} numberOfLines={2}>
                {media.fileName ?? "Selected video"}
              </Text>
              <Text style={lumoStyles.videoPreviewHint}>READY TO PUBLISH</Text>
            </View>
          ) : (
            <View style={lumoStyles.photoPrompt}>
              <View style={lumoStyles.photoIcon}>
                <Ionicons name="images-outline" size={30} color={colors.lime} />
              </View>
              <Text style={lumoStyles.photoPromptTitle}>Choose photo or video</Text>
              <Text style={lumoStyles.photoPromptHint}>
                Browse your media library
              </Text>
            </View>
          )}
        </Pressable>

        <View style={lumoStyles.form}>
          <Text style={lumoStyles.mediaHint}>
            Photos and videos · Maximum 50 MB · Videos up to 3 minutes
          </Text>

          <TextInput
            style={lumoStyles.caption}
            placeholder="Write a caption…"
            placeholderTextColor={colors.muted}
            multiline
            maxLength={2200}
            value={caption}
            onChangeText={setCaption}
          />

          <View style={lumoStyles.sensitiveRow}>
            <View style={lumoStyles.sensitiveCopy}>
              <Text style={lumoStyles.sensitiveTitle}>Contains sensitive content</Text>
              <Text style={lumoStyles.sensitiveHint}>Viewers can hide or reveal this post in their feed settings.</Text>
            </View>
            <Switch
              value={isSensitive}
              onValueChange={setIsSensitive}
              trackColor={{ false: colors.border, true: colors.lime }}
              thumbColor={isSensitive ? colors.bg : colors.muted}
              ios_backgroundColor={colors.border}
              accessibilityLabel="Mark post as sensitive"
            />
          </View>

          <View style={lumoStyles.visibilityCard}>
            <View style={lumoStyles.visibilityHeading}>
              <View style={lumoStyles.visibilityHeadingCopy}>
                <Text style={lumoStyles.visibilityTitle}>Who can see this post?</Text>
                <Text style={lumoStyles.visibilityHint}>Choose the audience before publishing.</Text>
              </View>
              <Ionicons name="shield-checkmark-outline" size={19} color={colors.accent} />
            </View>
            <View style={lumoStyles.visibilityOptions}>
              {VISIBILITY_OPTIONS.map((option) => {
                const selected = visibility === option.value;
                return (
                  <Pressable
                    key={option.value}
                    onPress={() => setVisibility(option.value)}
                    disabled={busy}
                    style={[
                      lumoStyles.visibilityOption,
                      selected && lumoStyles.visibilityOptionSelected,
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: busy }}
                  >
                    <View style={[lumoStyles.visibilityIcon, selected && lumoStyles.visibilityIconSelected]}>
                      <Ionicons name={option.icon} size={16} color={selected ? colors.inverseText : colors.muted} />
                    </View>
                    <View style={lumoStyles.visibilityOptionCopy}>
                      <Text style={[lumoStyles.visibilityOptionTitle, selected && lumoStyles.visibilityOptionTitleSelected]}>
                        {option.label}
                      </Text>
                      <Text style={lumoStyles.visibilityOptionDescription}>{option.description}</Text>
                    </View>
                    <Ionicons
                      name={selected ? "radio-button-on" : "radio-button-off"}
                      size={18}
                      color={selected ? colors.accent : colors.muted}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable
            style={[lumoStyles.button, (!media || busy) && { opacity: 0.5 }]}
            onPress={share}
            disabled={!media || busy}
          >
            {busy ? (
              <ActivityIndicator color={resolveThemeColor("#090C12", "color")} />
            ) : (
              <Text style={lumoStyles.buttonText}>
                {media?.type === "video" ? "Publish video" : "Share post"}
              </Text>
            )}
          </Pressable>

          {!!media && (
            <Pressable onPress={choose} disabled={busy}>
              <Text style={lumoStyles.change}>Choose different media</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 16 },
  title: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: -0.7,
    marginTop: 4,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 7,
  },
  photoPicker: {
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  photoPreview: { width: "100%", height: "100%" },
  photoPrompt: { alignItems: "center", paddingHorizontal: 16 },
  photoIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
  },
  photoPromptTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  photoPromptHint: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 5,
  },
  videoPreview: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#0D110C",
  },
  videoPreviewIcon: {
    width: 66,
    height: 66,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#202A18",
    borderWidth: 1,
    borderColor: "#3B4A2B",
    marginBottom: 17,
  },
  videoPreviewTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "900",
  },
  videoPreviewName: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: 8,
  },
  videoPreviewHint: {
    color: colors.lime,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.5,
    marginTop: 15,
  },
  form: { padding: 16, paddingTop: 18, gap: 12 },
  sensitiveRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sensitiveCopy: { flex: 1, minWidth: 0, gap: 4 },
  visibilityCard: {
    padding: 13,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 12,
  },
  visibilityHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
  visibilityHeadingCopy: { flex: 1, minWidth: 0, gap: 4 },
  visibilityTitle: { color: colors.text, fontSize: 13, fontWeight: "800" },
  visibilityHint: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  visibilityOptions: { gap: 6 },
  visibilityOption: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  visibilityOptionSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.surfaceSoft,
  },
  visibilityIcon: {
    width: 34, height: 34, borderRadius: 11,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surface,
  },
  visibilityIconSelected: { backgroundColor: colors.accent },
  visibilityOptionCopy: { flex: 1, minWidth: 0, gap: 3 },
  visibilityOptionTitle: { color: colors.text, fontSize: 11, fontWeight: "800" },
  visibilityOptionTitleSelected: { color: colors.accent },
  visibilityOptionDescription: { color: colors.muted, fontSize: 9, lineHeight: 13 },
  sensitiveTitle: { color: colors.text, fontSize: 12, fontWeight: "800" },
  sensitiveHint: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  mediaHint: {
    color: colors.muted,
    fontSize: 10,
    textAlign: "center",
  },
  caption: {
    minHeight: 70,
    fontSize: 16,
    color: colors.text,
    textAlignVertical: "top",
    backgroundColor: colors.surfaceRaised,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  button: {
    backgroundColor: colors.accentStrong,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: {
    color: "#090C12",
    fontWeight: "900",
    fontSize: 16,
  },
  change: {
    textAlign: "center",
    color: colors.lime,
    fontWeight: "600",
  },
});