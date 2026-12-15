import '../global.css';
import '../lib/location-sharing-task';
import '../lib/livekit-register';
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { useFonts } from 'expo-font';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '../lib/auth';
import { PreferencesProvider, usePreferences } from '../lib/preferences';
import LumoAlertHost from '../components/LumoAlertHost';
import UserActivityTracker from '../components/UserActivityTracker';
import { resolveThemeColor } from "../lib/theme-styles";
import { enforceLumoMediaCacheExpiry } from '../lib/media-cache';
import { DirectCallsProvider } from '../lib/direct-calls';
import { registerPushForUser, subscribeToPushResponses, unregisterPushForUser } from '../lib/push-notifications';

function Gate() {
  const { session, loading } = useAuth();
  const { palette } = usePreferences();

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: palette.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={palette.accent} />
      </View>
    );
  }

  const signedIn = !!session;

  return (
    <Stack
      screenOptions={{
        headerTintColor: palette.text,
        headerStyle: { backgroundColor: palette.bg },
        headerTitleStyle: { color: palette.text, fontWeight: '700' },
        headerShadowVisible: false,
      }}
    >
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="live" options={{ headerShown: false }} />
        <Stack.Screen name="lumo/recap" options={{ headerShown: false }} />
        <Stack.Screen name="lumo/id" options={{ headerShown: false }} />
        <Stack.Screen name="scan-qr" options={{ headerShown: false }} />
        <Stack.Screen name="lumo/series" options={{ headerShown: false }} />
        <Stack.Screen name="series/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="settings/activity" options={{ title: 'Your activity' }} />
        <Stack.Screen name="creator-studio" options={{ headerShown: false, animation: 'fade', presentation: 'fullScreenModal' }} />
        <Stack.Screen name="post/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="post-viewer/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="user/[id]" options={{ title: 'Profile' }} />
        <Stack.Screen name="chat/[id]" options={{ title: 'Chat' }} />
        <Stack.Screen name="edit-profile" options={{ title: 'Change Profile' }} />
        <Stack.Screen name="profile-studio" options={{ headerShown: false }} />
        <Stack.Screen name="switch-profile" options={{ title: 'Switch Profile' }} />
        <Stack.Screen name="market/create" options={{ headerShown: false }} />
        <Stack.Screen name="market/originals/manage" options={{ headerShown: false }} />
        <Stack.Screen name="market/originals/[slug]" options={{ headerShown: false }} />
        <Stack.Screen name="market/store/create" options={{ headerShown: false }} />
        <Stack.Screen name="market/store/[slug]" options={{ headerShown: false }} />
        <Stack.Screen name="gifts/index" options={{ headerShown: false }} />
        <Stack.Screen name="gifts/manage" options={{ headerShown: false }} />
        <Stack.Screen name="premium/index" options={{ headerShown: false }} />
        <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
        <Stack.Screen name="settings/[section]" options={{ title: 'Settings' }} />
        <Stack.Screen
          name="story/[id]"
          options={{
            headerShown: false,
            presentation: 'fullScreenModal',
          }}
        />
        <Stack.Screen
          name="media-viewer"
          options={{
            headerShown: false,
            presentation: 'fullScreenModal',
            animation: 'fade',
            contentStyle: { backgroundColor: resolveThemeColor("#050507", "backgroundColor") },
            gestureEnabled: true,
          }}
        />
      </Stack.Protected>

      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="lumo/index" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

function AppRoot() {
  const { theme, locale } = usePreferences();

  useEffect(() => {
    const checkMediaCache = () => {
      void enforceLumoMediaCacheExpiry().catch((error) => {
        console.warn('[LUMO cache] Automatic cache cleanup failed.', error);
      });
    };

    checkMediaCache();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkMediaCache();
    });

    return () => subscription.remove();
  }, []);
  const { session } = useAuth();
  const router = useRouter();
  const pushUserId = session?.user.id ?? null;
  const previousPushUserId = useRef<string | null>(null);
  const handledPushIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    const previousUserId = previousPushUserId.current;
    previousPushUserId.current = pushUserId;

    const syncPushRegistration = async () => {
      if (previousUserId && previousUserId !== pushUserId) {
        await unregisterPushForUser(previousUserId);
      }
      if (pushUserId && active) {
        await registerPushForUser(pushUserId, locale, () => active);
      }
    };

    void syncPushRegistration().catch((error) => {
      console.warn('[LUMO push] Could not sync device registration.', error);
    });

    return () => {
      active = false;
    };
  }, [pushUserId, locale]);

  useEffect(() => {
    return subscribeToPushResponses((data) => {
      const notificationId =
        typeof data.notificationId === 'string' ? data.notificationId : null;

      if (notificationId) {
        if (handledPushIds.current.has(notificationId)) return;
        handledPushIds.current.add(notificationId);
      }

      const target =
        typeof data.route === 'string'
          ? data.route
          : typeof data.url === 'string'
            ? data.url
            : null;
      if (target && target.startsWith('/') && !target.startsWith('//')) {
        router.push(target as never);
        return;
      }

      if (typeof data.postId === 'string') {
        router.push(`/post/${data.postId}` as never);
        return;
      }

      if (typeof data.actorId === 'string') {
        router.push(
          data.actorId === pushUserId ? '/profile' : `/user/${data.actorId}`,
        );
        return;
      }

      if (data.type === 'message') {
        router.push('/(tabs)/messages');
      } else {
        router.push('/(tabs)');
      }
    });
  }, [router, pushUserId]);

  return (
    <>
      <StatusBar style={theme === 'light' ? 'dark' : 'light'} animated />
      <UserActivityTracker />
      <Gate />
      <LumoAlertHost />
    </>
  );
}

export default function RootLayout() {
  // Preload Ionicons at the root so Expo Router can emit a web font preload
  // before individual icon components mount.
  useFonts(Ionicons.font);

  return (
    <AuthProvider>
      <PreferencesProvider>
        <DirectCallsProvider>
          <AppRoot />
        </DirectCallsProvider>
      </PreferencesProvider>
    </AuthProvider>
  );
}
