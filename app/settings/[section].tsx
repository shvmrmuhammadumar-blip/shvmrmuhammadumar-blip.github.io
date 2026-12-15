import React, { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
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
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Alert } from '../../lib/alert';
import { useAuth } from '../../lib/auth';
import { colors, themeOptions, themePalettes } from '../../lib/theme';
import { usePreferences } from '../../lib/preferences';
import type { Locale } from '../../lib/preferences';
import { t } from '../../lib/localization';
import { settingsSections } from '../../lib/settingsCatalog';
import { supabase } from '../../lib/supabase';
import { assertPasswordNotLeaked, PasswordSecurityError } from '../../lib/password-security';
import { useThemedStyles } from "../../lib/theme-styles";
import StoryContentSettings from "../../components/StoryContentSettings";
import HelpLegalSettings from "../../components/HelpLegalSettings";
import DataStorageSettings from "../../components/DataStorageSettings";

type NotificationPreferenceKey =
  | 'in_app_alerts_enabled'
  | 'likes_enabled'
  | 'comments_enabled'
  | 'follows_enabled';

type NotificationPreferences = Record<NotificationPreferenceKey, boolean>;

const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  in_app_alerts_enabled: true,
  likes_enabled: true,
  comments_enabled: true,
  follows_enabled: true,
};

type MessagingPreferences = {
  who_can_message_me: 'everyone' | 'followers' | 'following' | 'mutuals' | 'nobody';
  typing_indicators_enabled: boolean;
  read_receipts_enabled: boolean;
  media_download_policy: 'always' | 'wifi_only' | 'manual';
  link_previews_enabled: boolean;
};

type MessagingPreferenceKey = keyof MessagingPreferences;

const DEFAULT_MESSAGING_PREFERENCES: MessagingPreferences = {
  who_can_message_me: 'everyone',
  typing_indicators_enabled: true,
  read_receipts_enabled: true,
  media_download_policy: 'always',
  link_previews_enabled: true,
};

const MESSAGE_ACCESS_OPTIONS = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'followers', label: 'Followers' },
  { value: 'following', label: 'Following' },
  { value: 'mutuals', label: 'Mutuals' },
  { value: 'nobody', label: 'No one' },
] as const;

const MEDIA_DOWNLOAD_OPTIONS = [
  { value: 'always', label: 'Always' },
  { value: 'wifi_only', label: 'Wi-Fi only' },
  { value: 'manual', label: 'Manual' },
] as const;

function getErrorMessage(error: unknown) {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }
  return 'Please try again.';
}

export default function SettingsSectionScreen() {
  const lumoStyles = useThemedStyles(styles);
  const params = useLocalSearchParams<{ section: string }>();
  const sectionId = Array.isArray(params.section)
    ? params.section[0]
    : params.section;
  const section = settingsSections.find((item) => item.id === sectionId);
  const { session } = useAuth();
  const { theme, locale, palette, setTheme, setLocale } = usePreferences();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notificationPreferences, setNotificationPreferences] =
    useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [notificationPreferencesLoading, setNotificationPreferencesLoading] =
    useState(false);
  const [savingNotificationPreference, setSavingNotificationPreference] =
    useState<NotificationPreferenceKey | null>(null);
  const [messagingPreferences, setMessagingPreferences] =
    useState<MessagingPreferences>(DEFAULT_MESSAGING_PREFERENCES);
  const [messagingPreferencesLoading, setMessagingPreferencesLoading] =
    useState(false);
  const [savingMessagingPreference, setSavingMessagingPreference] =
    useState<MessagingPreferenceKey | null>(null);

  useEffect(() => {
    if (sectionId !== 'notifications' || !session?.user.id) return;

    let active = true;
    setNotificationPreferencesLoading(true);

    void (async () => {
      const { data, error } = await (supabase as any)
        .from('notification_preferences')
        .select('in_app_alerts_enabled, likes_enabled, comments_enabled, follows_enabled')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (error) throw error;
      if (!active) return;

      setNotificationPreferences({
        in_app_alerts_enabled: data?.in_app_alerts_enabled ?? true,
        likes_enabled: data?.likes_enabled ?? true,
        comments_enabled: data?.comments_enabled ?? true,
        follows_enabled: data?.follows_enabled ?? true,
      });
    })()
      .catch((error) => {
        if (active) {
          Alert.alert(
            'Could not load notification settings',
            getErrorMessage(error),
          );
        }
      })
      .finally(() => {
        if (active) setNotificationPreferencesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sectionId, session?.user.id]);

  const saveNotificationPreference = async (
    key: NotificationPreferenceKey,
    value: boolean,
  ) => {
    if (!session?.user.id || savingNotificationPreference) return;

    const previous = notificationPreferences;
    const next = { ...previous, [key]: value };
    setNotificationPreferences(next);
    setSavingNotificationPreference(key);

    try {
      const { error } = await (supabase as any)
        .from('notification_preferences')
        .upsert(
          { user_id: session.user.id, ...next },
          { onConflict: 'user_id' },
        );

      if (error) throw error;
    } catch (error) {
      setNotificationPreferences(previous);
      Alert.alert('Could not save notification settings', getErrorMessage(error));
    } finally {
      setSavingNotificationPreference(null);
    }
  };

  useEffect(() => {
    if (sectionId !== 'messaging' || !session?.user.id) return;

    let active = true;
    setMessagingPreferencesLoading(true);

    void (async () => {
      const { data, error } = await (supabase as any)
        .from('messaging_preferences')
        .select('who_can_message_me, typing_indicators_enabled, read_receipts_enabled, media_download_policy, link_previews_enabled')
        .eq('user_id', session.user.id)
        .maybeSingle();

      if (error) throw error;
      if (!active) return;

      setMessagingPreferences({
        who_can_message_me: data?.who_can_message_me ?? 'everyone',
        typing_indicators_enabled: data?.typing_indicators_enabled ?? true,
        read_receipts_enabled: data?.read_receipts_enabled ?? true,
        media_download_policy: data?.media_download_policy ?? 'always',
        link_previews_enabled: data?.link_previews_enabled ?? true,
      });
    })()
      .catch((error) => {
        if (active) {
          Alert.alert('Could not load messaging settings', getErrorMessage(error));
        }
      })
      .finally(() => {
        if (active) setMessagingPreferencesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sectionId, session?.user.id]);

  const saveMessagingPreference = async (
    key: MessagingPreferenceKey,
    value: MessagingPreferences[MessagingPreferenceKey],
  ) => {
    if (!session?.user.id || savingMessagingPreference) return;

    const previous = messagingPreferences;
    const next = { ...previous, [key]: value } as MessagingPreferences;
    setMessagingPreferences(next);
    setSavingMessagingPreference(key);

    try {
      const { error } = await (supabase as any)
        .from('messaging_preferences')
        .upsert(
          { user_id: session.user.id, ...next, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' },
        );

      if (error) throw error;
    } catch (error) {
      setMessagingPreferences(previous);
      Alert.alert('Could not save messaging settings', getErrorMessage(error));
    } finally {
      setSavingMessagingPreference(null);
    }
  };

  const changeEmail = async () => {
    const nextEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      Alert.alert('Check your email', 'Enter a valid email address.');
      return;
    }
    if (nextEmail === session?.user.email?.toLowerCase()) {
      Alert.alert('Email unchanged', 'Enter a different email address.');
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ email: nextEmail });
      if (error) throw error;
      setEmail('');
      Alert.alert(
        'Check your inbox',
        'Supabase will send the required confirmation message before the email change is completed.',
      );
    } catch (error) {
      Alert.alert('Could not change email', getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (password.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Check both password fields.');
      return;
    }

    setBusy(true);
    try {
      await assertPasswordNotLeaked(password);
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword('');
      setConfirmPassword('');
      Alert.alert('Password updated', 'Your new password is now active.');
    } catch (error) {
      const message = error instanceof PasswordSecurityError ? error.message : getErrorMessage(error);
      Alert.alert('Could not update password', message);
    } finally {
      setBusy(false);
    }
  };

  if (!section) {
    return (
      <View style={[lumoStyles.center, { backgroundColor: palette.bg }]}>
        <Stack.Screen options={{ title: t(locale, 'Settings'), headerStyle: { backgroundColor: palette.bg }, headerTintColor: palette.text, headerTitleStyle: { color: palette.text } }} />
        <Text style={lumoStyles.title}>Settings not found</Text>
        <Pressable onPress={() => router.back()} style={lumoStyles.buttonSecondary}>
          <Text style={lumoStyles.buttonSecondaryText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const verified = !!session?.user.email_confirmed_at;

  return (
    <KeyboardAvoidingView
      style={[lumoStyles.screen, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen
        options={{
          title: t(locale, section.title),
          headerStyle: { backgroundColor: palette.bg },
          headerTintColor: palette.text,
          headerTitleStyle: { color: palette.text, fontSize: 16, fontWeight: '800' },
          headerShadowVisible: false,
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/settings');
                }
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t(locale, 'Go back')}
              style={{
                width: 40,
                height: 40,
                marginLeft: 4,
                marginRight: 12,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: palette.border,
                backgroundColor: palette.surfaceRaised,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="chevron-back" size={23} color={palette.text} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={lumoStyles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {section.id === 'appearance' ? (
          <View style={lumoStyles.preferenceSection}>
            <Text style={[lumoStyles.preferenceHeading, { color: palette.text }]}>{t(locale, 'Choose a color theme')}</Text>
            <Text style={[lumoStyles.preferenceHint, { color: palette.muted }]}>{t(locale, 'Changes are saved on this device')}</Text>
            {themeOptions.map((option) => {
              const optionPalette = themePalettes[option.id];
              const selected = theme === option.id;
              return (
                <Pressable
                  key={option.id}
                  onPress={() => {
                    void setTheme(option.id).catch((error) =>
                      Alert.alert('Could not save theme', getErrorMessage(error)),
                    );
                  }}
                  style={[
                    lumoStyles.themeChoice,
                    {
                      backgroundColor: palette.surface,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t(locale, option.label)}
                  accessibilityState={{ selected }}
                >
                  <View style={[lumoStyles.themePreview, { backgroundColor: optionPalette.bg, borderColor: optionPalette.border }]}>
                    <View style={[lumoStyles.themePreviewSurface, { backgroundColor: optionPalette.surface }]} />
                    <View style={[lumoStyles.themePreviewAccent, { backgroundColor: optionPalette.accent }]} />
                  </View>
                  <View style={lumoStyles.themeChoiceCopy}>
                    <Text style={[lumoStyles.themeChoiceTitle, { color: palette.text }]}>{t(locale, option.label)}</Text>
                    <Text style={[lumoStyles.themeChoiceDescription, { color: palette.muted }]} numberOfLines={1}>{t(locale, option.description)}</Text>
                  </View>
                  <View style={[lumoStyles.choiceIndicator, { borderColor: selected ? palette.accent : palette.muted }]}>
                    {selected ? <View style={[lumoStyles.choiceIndicatorInner, { backgroundColor: palette.accent }]} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : section.id === 'language' ? (
          <View style={lumoStyles.preferenceSection}>
            <Text style={[lumoStyles.preferenceHeading, { color: palette.text }]}>{t(locale, 'Choose a language')}</Text>
            <Text style={[lumoStyles.preferenceHint, { color: palette.muted }]}>{t(locale, 'Changes are saved on this device')}</Text>
            {([
              { id: 'uz', label: 'O‘zbekcha', code: 'UZ' },
              { id: 'en', label: 'English', code: 'EN' },
              { id: 'ru', label: 'Русский', code: 'RU' },
            ] as { id: Locale; label: string; code: string }[]).map((option) => {
              const selected = locale === option.id;
              return (
                <Pressable
                  key={option.id}
                  onPress={() => {
                    void setLocale(option.id).catch((error) =>
                      Alert.alert('Could not save language', getErrorMessage(error)),
                    );
                  }}
                  style={[
                    lumoStyles.languageChoice,
                    {
                      backgroundColor: palette.surface,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected }}
                >
                  <View style={[lumoStyles.languageCode, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
                    <Text style={[lumoStyles.languageCodeText, { color: palette.accent }]}>{option.code}</Text>
                  </View>
                  <Text style={[lumoStyles.languageChoiceTitle, { color: palette.text }]}>{option.label}</Text>
                  <View style={[lumoStyles.choiceIndicator, { borderColor: selected ? palette.accent : palette.muted }]}>
                    {selected ? <View style={[lumoStyles.choiceIndicatorInner, { backgroundColor: palette.accent }]} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : section.id === 'notifications' ? (
          <View style={lumoStyles.formCard}>
            <Text style={lumoStyles.formTitle}>{t(locale, 'In-app notifications')}</Text>

            {notificationPreferencesLoading ? (
              <View style={lumoStyles.preferenceLoading}>
                <ActivityIndicator color={palette.accent} />
              </View>
            ) : (
              <>
                <NotificationToggle
                  title={t(locale, 'Instant activity banners')}
                  description={t(locale, 'Show a banner when new activity arrives while LUMO is open.')}
                  value={notificationPreferences.in_app_alerts_enabled}
                  disabled={savingNotificationPreference !== null}
                  onValueChange={(value) =>
                    void saveNotificationPreference('in_app_alerts_enabled', value)
                  }
                />

                <Text style={lumoStyles.notificationGroupTitle}>
                  {t(locale, 'Activity types')}
                </Text>

                <NotificationToggle
                  title={t(locale, 'Likes')}
                  description={t(locale, 'When someone likes one of your posts.')}
                  value={notificationPreferences.likes_enabled}
                  disabled={savingNotificationPreference !== null}
                  onValueChange={(value) =>
                    void saveNotificationPreference('likes_enabled', value)
                  }
                />

                <NotificationToggle
                  title={t(locale, 'Comments')}
                  description={t(locale, 'When someone comments on one of your posts.')}
                  value={notificationPreferences.comments_enabled}
                  disabled={savingNotificationPreference !== null}
                  onValueChange={(value) =>
                    void saveNotificationPreference('comments_enabled', value)
                  }
                />

                <NotificationToggle
                  title={t(locale, 'New followers')}
                  description={t(locale, 'When someone follows your account.')}
                  value={notificationPreferences.follows_enabled}
                  disabled={savingNotificationPreference !== null}
                  onValueChange={(value) =>
                    void saveNotificationPreference('follows_enabled', value)
                  }
                />

                {savingNotificationPreference ? (
                  <View style={lumoStyles.preferenceSaving}>
                    <ActivityIndicator size="small" color={palette.accent} />
                    <Text style={lumoStyles.preferenceHint}>{t(locale, 'Saving')}</Text>
                  </View>
                ) : null}
              </>
            )}
          </View>
        ) : section.id === 'messaging' ? (
          <View style={lumoStyles.messagingScreen}>
            {messagingPreferencesLoading ? (
              <View style={[lumoStyles.messagingPanel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <ActivityIndicator color={palette.accent} />
              </View>
            ) : (
              <>
                <View style={[lumoStyles.messagingPanel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <View style={lumoStyles.messagingPanelHeader}>
                    <View style={[lumoStyles.messagingPanelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
                      <Ionicons name="shield-checkmark-outline" size={19} color={palette.accent} />
                    </View>
                    <Text style={[lumoStyles.messagingPanelTitle, { color: palette.text }]}>{t(locale, 'Privacy')}</Text>
                  </View>

                  <MessagingChoice
                    title={t(locale, 'Who can message me')}
                    description={t(locale, 'New conversations from people outside this group arrive as message requests.')}
                    value={messagingPreferences.who_can_message_me}
                    options={MESSAGE_ACCESS_OPTIONS.map((option) => ({
                      value: option.value,
                      label: t(locale, option.label),
                    }))}
                    disabled={savingMessagingPreference !== null}
                    onValueChange={(value) =>
                      void saveMessagingPreference('who_can_message_me', value as MessagingPreferences['who_can_message_me'])
                    }
                  />

                  <NotificationToggle
                    title={t(locale, 'Typing indicators')}
                    description={t(locale, 'Let people in a chat see when you are typing.')}
                    value={messagingPreferences.typing_indicators_enabled}
                    disabled={savingMessagingPreference !== null}
                    onValueChange={(value) =>
                      void saveMessagingPreference('typing_indicators_enabled', value)
                    }
                  />

                  <NotificationToggle
                    title={t(locale, 'Read receipts')}
                    description={t(locale, 'Share when you have read a message.')}
                    value={messagingPreferences.read_receipts_enabled}
                    disabled={savingMessagingPreference !== null}
                    onValueChange={(value) =>
                      void saveMessagingPreference('read_receipts_enabled', value)
                    }
                  />
                </View>

                <View style={[lumoStyles.messagingPanel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <View style={lumoStyles.messagingPanelHeader}>
                    <View style={[lumoStyles.messagingPanelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
                      <Ionicons name="cloud-download-outline" size={19} color={palette.accent} />
                    </View>
                    <Text style={[lumoStyles.messagingPanelTitle, { color: palette.text }]}>{t(locale, 'Media and links')}</Text>
                  </View>

                  <MessagingChoice
                    title={t(locale, 'Automatic media downloads')}
                    description={t(locale, 'Choose when photos, videos, and audio attachments are loaded.')}
                    value={messagingPreferences.media_download_policy}
                    options={MEDIA_DOWNLOAD_OPTIONS.map((option) => ({
                      value: option.value,
                      label: t(locale, option.label),
                    }))}
                    disabled={savingMessagingPreference !== null}
                    onValueChange={(value) =>
                      void saveMessagingPreference('media_download_policy', value as MessagingPreferences['media_download_policy'])
                    }
                  />

                  <NotificationToggle
                    title={t(locale, 'Link previews')}
                    description={t(locale, 'Show a compact preview for links shared in chat.')}
                    value={messagingPreferences.link_previews_enabled}
                    disabled={savingMessagingPreference !== null}
                    onValueChange={(value) =>
                      void saveMessagingPreference('link_previews_enabled', value)
                    }
                  />
                </View>
              </>
            )}

            {savingMessagingPreference ? (
              <View style={lumoStyles.preferenceSaving}>
                <ActivityIndicator size="small" color={palette.accent} />
                <Text style={lumoStyles.preferenceHint}>{t(locale, 'Saving')}</Text>
              </View>
            ) : null}
          </View>
        ) : section.id === 'account' ? (
          <>
            <View style={lumoStyles.infoCard}>
              <InfoRow label="EMAIL" value={session?.user.email ?? 'Unavailable'} />
              <InfoRow
                label="VERIFICATION"
                value={verified ? 'Verified' : 'Not verified'}
                accent={verified}
              />
              <InfoRow
                label="ACCOUNT CREATED"
                value={
                  session?.user.created_at
                    ? new Date(session.user.created_at).toLocaleDateString()
                    : 'Not provided by the authentication service'
                }
              />
            </View>
            <Pressable
              onPress={() => router.push('/edit-profile')}
              style={lumoStyles.buttonPrimary}
              accessibilityRole="button"
            >
              <Text style={lumoStyles.buttonPrimaryText}>Edit profile</Text>
            </Pressable>
          </>
        ) : section.id === 'security' ? (
          <>
            <View style={lumoStyles.infoCard}>
              <InfoRow label="CURRENT EMAIL" value={session?.user.email ?? 'Unavailable'} />
              <InfoRow
                label="EMAIL STATUS"
                value={verified ? 'Verified' : 'Not verified'}
                accent={verified}
              />
            </View>

            <View style={lumoStyles.formCard}>
              <Text style={lumoStyles.formTitle}>Change email</Text>
              <Text style={lumoStyles.formDescription}>
                Supabase requires email confirmation. Your address changes only
                after the confirmation flow succeeds.
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="New email address"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                style={lumoStyles.input}
                accessibilityLabel="New email address"
              />
              <ActionButton
                label="Request email change"
                busy={busy}
                onPress={() => void changeEmail()}
              />
            </View>

            <View style={lumoStyles.formCard}>
              <Text style={lumoStyles.formTitle}>Change password</Text>
              <Text style={lumoStyles.formDescription}>
                Passwords are sent only to Supabase Auth and are never displayed
                or saved in app preferences.
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="New password (8+ characters)"
                placeholderTextColor={colors.muted}
                secureTextEntry
                autoCapitalize="none"
                style={lumoStyles.input}
                accessibilityLabel="New password"
              />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm new password"
                placeholderTextColor={colors.muted}
                secureTextEntry
                autoCapitalize="none"
                style={lumoStyles.input}
                accessibilityLabel="Confirm new password"
              />
              <ActionButton
                label="Update password"
                busy={busy}
                onPress={() => void changePassword()}
              />
            </View>
          </>
        ) : section.id === 'stories' ? (
          <StoryContentSettings
            userId={session!.user.id}
            onOpenArchive={() => router.push('/story/archive' as any)}
          />
        ) : section.id === 'help' ? (
          <HelpLegalSettings userId={session?.user.id ?? ''} />
        ) : section.id === 'data' ? (
          <DataStorageSettings userId={session?.user.id ?? ''} />
        ) : (
          <View style={lumoStyles.unavailableNotice}>
            <Text style={lumoStyles.noticeHeading}>Not available yet</Text>
            <Text style={lumoStyles.noticeBody}>
              These options are not active controls. The app does not have the
              backend or platform integration needed to save and enforce them.
            </Text>
          </View>
        )}

        {section.id !== 'appearance' && section.id !== 'language' && section.id !== 'notifications' && section.id !== 'messaging' && section.id !== 'stories' && section.id !== 'help' && section.id !== 'data' ? (
          <>
            <Text style={lumoStyles.listHeading}>
              {section.id === 'account' || section.id === 'security'
                ? 'CAPABILITIES'
                : section.id === 'stories'
                  ? 'STORY CONTROLS'
                  : 'OPTIONS'}
            </Text>
            <View style={[lumoStyles.itemListCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              {section.items.map((item, index) => (
                <View
                  key={item.title}
                  style={[
                    lumoStyles.itemRow,
                    index === section.items.length - 1 && lumoStyles.itemRowLast,
                  ]}
                >
                  <View style={[lumoStyles.itemIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
                    <Ionicons
                      name="options-outline"
                      size={17}
                      color={palette.accent}
                    />
                  </View>
                  <View style={lumoStyles.itemCopy}>
                    <Text style={[lumoStyles.itemTitle, { color: palette.text }]}>{item.title}</Text>
                    <Text style={[lumoStyles.itemDescription, { color: palette.muted }]}>{item.description}</Text>
                  </View>
                  <View
                    style={[
                      lumoStyles.availabilityPill,
                      {
                        backgroundColor: palette.surfaceRaised,
                        borderColor: item.available ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.available ? 'checkmark-circle-outline' : 'lock-closed-outline'}
                      size={11}
                      color={item.available ? palette.accent : palette.muted}
                    />
                    <Text style={[lumoStyles.availability, { color: item.available ? palette.accent : palette.muted }]}>
                      {item.available ? 'READY' : 'UNAVAILABLE'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function InfoRow({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  const lumoStyles = useThemedStyles(styles);
  return (
    <View style={lumoStyles.infoRow}>
      <Text style={lumoStyles.infoLabel}>{label}</Text>
      <Text
        style={[lumoStyles.infoValue, accent && lumoStyles.accentText]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

function ActionButton({
  label,
  busy,
  onPress,
}: {
  label: string;
  busy: boolean;
  onPress: () => void;
}) {
  const lumoStyles = useThemedStyles(styles);
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={[lumoStyles.buttonPrimary, busy && lumoStyles.disabled]}
      accessibilityRole="button"
    >
      {busy ? (
        <ActivityIndicator color={colors.bg} size="small" />
      ) : (
        <Text style={lumoStyles.buttonPrimaryText}>{label}</Text>
      )}
    </Pressable>
  );
}

function NotificationToggle({
  title,
  description,
  value,
  disabled,
  onValueChange,
}: {
  title: string;
  description: string;
  value: boolean;
  disabled: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const lumoStyles = useThemedStyles(styles);

  return (
    <View style={lumoStyles.notificationToggleRow}>
      <View style={lumoStyles.notificationToggleCopy}>
        <Text style={lumoStyles.notificationToggleTitle}>{title}</Text>
        <Text style={lumoStyles.notificationToggleDescription}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: colors.border, true: colors.lime }}
        thumbColor={value ? colors.bg : colors.muted}
        ios_backgroundColor={colors.border}
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityState={{ checked: value, disabled }}
      />
    </View>
  );
}

function MessagingChoice({
  title,
  description,
  value,
  options,
  disabled,
  onValueChange,
}: {
  title: string;
  description: string;
  value: string;
  options: readonly { value: string; label: string }[];
  disabled: boolean;
  onValueChange: (value: string) => void;
}) {
  const lumoStyles = useThemedStyles(styles);

  return (
    <View style={lumoStyles.messagingChoiceGroup}>
      <Text style={lumoStyles.messagingChoiceTitle}>{title}</Text>
      <Text style={lumoStyles.notificationToggleDescription}>{description}</Text>
      <View style={lumoStyles.messagingChoiceOptions}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onValueChange(option.value)}
              disabled={disabled || selected}
              style={[
                lumoStyles.messagingChoiceButton,
                selected && lumoStyles.messagingChoiceButtonActive,
                disabled && lumoStyles.disabled,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
            >
              <Text
                style={[
                  lumoStyles.messagingChoiceButtonText,
                  selected && lumoStyles.messagingChoiceButtonTextActive,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  messagingScreen: {
    width: '100%',
    maxWidth: 820,
    minWidth: 0,
    alignSelf: 'center',
    paddingTop: 2,
  },
  messagingPanel: {
    width: '100%',
    alignSelf: 'stretch',
    minWidth: 0,
    paddingHorizontal: 15,
    paddingTop: 14,
    paddingBottom: 5,
    marginBottom: 12,
    borderRadius: 19,
    borderWidth: 1,
    overflow: 'hidden',
  },
  messagingPanelHeader: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingBottom: 12,
    marginBottom: 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  messagingPanelIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  messagingPanelTitle: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.1,
  },
  storyStatusCard: {
    width: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 14,
    marginBottom: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  storyStatusIcon: {
    width: 38,
    height: 38,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
  },
  storyStatusCopy: { flex: 1, minWidth: 0, gap: 4 },
  storyStatusTitle: { fontSize: 12, fontWeight: '900' },
  storyStatusBody: { fontSize: 10, lineHeight: 15 },
  storyLifetimeBadge: {
    minWidth: 38,
    height: 30,
    paddingHorizontal: 8,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    borderWidth: 1,
  },
  storyLifetimeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  messagingChoiceGroup: { gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  messagingChoiceTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  messagingChoiceOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 3 },
  messagingChoiceButton: { minHeight: 33, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  messagingChoiceButtonActive: { borderColor: colors.lime, backgroundColor: colors.lime },
  messagingChoiceButtonText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  messagingChoiceButtonTextActive: { color: colors.bg, fontWeight: '900' },
  preferenceSection: { gap: 8, marginTop: 2 },
  preferenceHeading: { fontSize: 14, fontWeight: '800', marginBottom: 2 },
  preferenceHint: { fontSize: 10, lineHeight: 14, marginBottom: 4 },
  themeChoice: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 13, borderWidth: 1 },
  themePreview: { width: 42, height: 36, borderRadius: 9, borderWidth: 1, padding: 5, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  themePreviewSurface: { width: 17, height: 23, borderRadius: 4 },
  themePreviewAccent: { width: 9, height: 12, borderRadius: 3 },
  themeChoiceCopy: { flex: 1, minWidth: 0, gap: 3 },
  themeChoiceTitle: { fontSize: 12, fontWeight: '800' },
  themeChoiceDescription: { fontSize: 10 },
  choiceIndicator: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  choiceIndicatorInner: { width: 9, height: 9, borderRadius: 5 },
  languageChoice: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 13, borderWidth: 1 },
  languageCode: { width: 35, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  languageCodeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  languageChoiceTitle: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: '800' },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 920,
    minWidth: 0,
    alignSelf: 'center',
    alignItems: 'stretch',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 32,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: colors.bg,
    padding: 24,
  },
  kicker: {
    color: colors.lime,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '900',
    marginTop: 6,
  },
  description: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 10,
  },
  infoCard: {
    paddingHorizontal: 14,
    paddingVertical: 2,
    marginBottom: 12,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  infoRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 8,
    letterSpacing: 1,
    fontWeight: '800',
  },
  infoValue: {
    flex: 1,
    color: colors.text,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '700',
  },
  accentText: { color: colors.lime },
  buttonPrimary: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.lime,
    marginTop: 8,
  },
  buttonPrimaryText: { color: colors.bg, fontSize: 12, fontWeight: '900' },
  buttonSecondary: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  buttonSecondaryText: { color: colors.text, fontWeight: '800' },
  formCard: {
    padding: 14,
    marginBottom: 12,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  formTitle: { color: colors.text, fontSize: 15, fontWeight: '900' },
  formDescription: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 6,
    marginBottom: 10,
  },
  preferenceLoading: { minHeight: 150, alignItems: 'center', justifyContent: 'center' },
  preferenceSaving: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 12 },
  notificationGroupTitle: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 1.1, marginTop: 14, marginBottom: 2 },
  notificationToggleRow: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  notificationToggleCopy: { flex: 1, minWidth: 0, gap: 4 },
  notificationToggleTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  notificationToggleDescription: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  input: {
    minHeight: 46,
    paddingHorizontal: 12,
    marginTop: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    color: colors.text,
    fontSize: 13,
  },
  disabled: { opacity: 0.65 },
  unavailableNotice: {
    padding: 15,
    marginBottom: 18,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  noticeHeading: { color: colors.lime, fontSize: 13, fontWeight: '900' },
  noticeBody: { color: colors.muted, fontSize: 11, lineHeight: 17, marginTop: 6 },
  listHeading: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginTop: 16,
    marginBottom: 7,
  },
  itemListCard: {
    width: '100%',
    minWidth: 0,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
  },
  itemRow: {
    width: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemRowLast: { borderBottomWidth: 0 },
  itemIcon: {
    width: 36,
    height: 36,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    borderWidth: 1,
  },
  itemCopy: { flex: 1, minWidth: 0, gap: 4 },
  itemTitle: { minWidth: 0, flexShrink: 1, color: colors.text, fontSize: 12, fontWeight: '800' },
  itemDescription: { minWidth: 0, flexShrink: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },
  availabilityPill: {
    minHeight: 25,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  availability: {
    color: colors.muted,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.35,
  },
});
