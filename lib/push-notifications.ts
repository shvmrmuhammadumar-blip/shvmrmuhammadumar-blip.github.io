import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import type { Locale } from './preferences';

const PUSH_TOKEN_STORAGE_PREFIX = '@lumo/push-token/v1/';
const PUSH_CHANNEL_ID = 'default';

const projectId =
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
  Constants.expoConfig?.extra?.eas?.projectId ||
  Constants.easConfig?.projectId ||
  null;

// While LUMO is open, its own realtime activity toast is used instead of
// showing a duplicate operating-system banner. Background pushes stay visible.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: false,
      shouldShowList: false,
    }),
  });
}

export type LumoPushData = {
  notificationId?: unknown;
  type?: unknown;
  actorId?: unknown;
  postId?: unknown;
  commentId?: unknown;
  route?: unknown;
  url?: unknown;
};

export function subscribeToPushResponses(
  onResponse: (data: LumoPushData) => void,
): () => void {
  if (Platform.OS === 'web') return () => undefined;

  const dispatch = (response: Notifications.NotificationResponse | null) => {
    if (!response) return;
    const data = response.notification.request.content.data;
    onResponse(data && typeof data === 'object' ? (data as LumoPushData) : {});
  };

  dispatch(Notifications.getLastNotificationResponse());

  const subscription = Notifications.addNotificationResponseReceivedListener(
    (response) => dispatch(response),
  );

  return () => subscription.remove();
}

export async function registerPushForUser(
  userId: string,
  locale: Locale,
  isCurrent: () => boolean = () => true,
): Promise<string | null> {
  if (
    (Platform.OS !== 'android' && Platform.OS !== 'ios') ||
    !projectId ||
    !userId
  ) {
    return null;
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
        name: 'LUMO activity',
        description: 'Likes, comments, follows and other LUMO activity',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 180, 100, 180],
        lightColor: '#D8FF72',
        sound: 'default',
      });
    }

    const currentPermission = await Notifications.getPermissionsAsync();
    let finalStatus = currentPermission.status;

    if (finalStatus !== 'granted' && currentPermission.canAskAgain) {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') return null;

    const token = (
      await Notifications.getExpoPushTokenAsync({ projectId })
    ).data;

    // Do not attach a token to an account that signed out while permission
    // or token registration was in progress.
    if (!isCurrent()) return null;

    const { error } = await supabase.rpc('register_lumo_push_token', {
      p_token: token,
      p_platform: Platform.OS,
      p_locale: locale,
    });

    if (error) throw error;

    await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_PREFIX + userId, token);
    return token;
  } catch (error) {
    // Push registration is optional and must never block sign-in or app startup.
    console.warn('[LUMO push] Device registration failed.', error);
    return null;
  }
}

export async function unregisterPushForUser(userId: string): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !userId) return;

  try {
    const storageKey = PUSH_TOKEN_STORAGE_PREFIX + userId;
    const token = await AsyncStorage.getItem(storageKey);

    if (token) {
      const { error } = await supabase
        .from('user_push_tokens')
        .delete()
        .eq('user_id', userId)
        .eq('expo_push_token', token);

      if (error) throw error;
    }

    await AsyncStorage.removeItem(storageKey);
    await Notifications.setBadgeCountAsync(0);
  } catch (error) {
    console.warn('[LUMO push] Device unregistration failed.', error);
  }
}

export async function setAppBadgeCount(count: number): Promise<void> {
  if (Platform.OS === 'web') return;

  try {
    await Notifications.setBadgeCountAsync(Math.max(0, Math.floor(count)));
  } catch (error) {
    console.warn('[LUMO push] Could not update the app badge.', error);
  }
}
