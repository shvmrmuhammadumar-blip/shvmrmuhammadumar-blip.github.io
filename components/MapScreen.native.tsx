import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { colors, radii, type AppColors, type ThemeId } from '../lib/theme';
import {
  disableLocationSharing,
  enableLocationSharing,
  getLocationSharingState,
} from '../lib/location-sharing';
import { useThemedStyles } from "../lib/theme-styles";
import { usePreferences } from '../lib/preferences';
import { getUserFacingError } from '../lib/user-facing-error';

type Coordinate = {
  latitude: number;
  longitude: number;
};

type FriendLocation = Coordinate & {
  id: string;
  username: string;
  avatar_url: string | null;
  updated_at: string;
};

const CARTO_API_KEY = process.env.EXPO_PUBLIC_CARTO_API_KEY?.trim() ?? '';

function buildNativeMapHtml(theme: ThemeId, palette: AppColors) {
  const tileStyle = theme === 'light' ? 'light_all' : 'dark_all';
  const tileUrl = CARTO_API_KEY
    ? `https://{s}.basemaps.cartocdn.com/${tileStyle}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(CARTO_API_KEY)}`
    : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const fallbackUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const usesCarto = Boolean(CARTO_API_KEY);

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <style>
    html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; background: ${palette.bg}; }
    .leaflet-container { background: ${palette.bg}; font-family: Arial, sans-serif; }
    .leaflet-control-attribution { display: none !important; }
    .leaflet-div-icon.lumo-friend-icon, .leaflet-div-icon.lumo-me-icon { background: transparent; border: 0; }
    .lumo-friend-marker {
      position: relative; width: 42px; height: 42px; box-sizing: border-box; border-radius: 50%;
      overflow: visible; background: ${palette.surface}; border: 2px solid ${palette.success};
      box-shadow: 0 4px 16px ${palette.overlay}; display: flex; align-items: center; justify-content: center;
    }
    .lumo-friend-marker img, .lumo-friend-fallback {
      width: 38px; height: 38px; border-radius: 50%; object-fit: cover;
    }
    .lumo-friend-fallback {
      display: flex; align-items: center; justify-content: center;
      color: ${palette.text}; background: ${palette.surface}; font-weight: 800; font-size: 14px;
    }
    .lumo-friend-dot {
      position: absolute; width: 9px; height: 9px; right: -2px; bottom: -1px;
      border-radius: 50%; background: ${palette.success}; border: 1.5px solid ${palette.bg};
    }
    .lumo-me-marker {
      width: 23px; height: 23px; box-sizing: border-box; border-radius: 50%;
      background: rgba(224,232,240,.22); border: 1px solid #E0E8F0;
      display: flex; align-items: center; justify-content: center;
    }
    .lumo-me-marker span { width: 9px; height: 9px; border-radius: 50%; background: #E0E8F0; }
    .leaflet-popup-content-wrapper, .leaflet-popup-tip {
      color: ${palette.text}; background: ${palette.surface}; border: 1px solid ${palette.border};
    }
    .leaflet-popup-content { margin: 10px 12px; font-size: 12px; line-height: 1.45; }
    .lumo-popup-title { font-weight: 800; }
    .lumo-popup-subtitle { color: ${palette.muted}; margin-top: 3px; font-size: 10px; }
  </style>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
</head>
<body>
  <div id="map"></div>
  <script>
    (function () {
      const primaryUrl = ${JSON.stringify(tileUrl)};
      const fallbackUrl = ${JSON.stringify(fallbackUrl)};
      const usesCarto = ${usesCarto ? 'true' : 'false'};
      const map = L.map('map', {
        zoomControl: false,
        attributionControl: false,
        minZoom: 2,
        maxZoom: 19,
        worldCopyJump: true,
        preferCanvas: true
      }).setView([24, 8], 2);

      const primaryLayer = L.tileLayer(primaryUrl, {
        maxZoom: 19,
        subdomains: 'abcd',
        updateWhenIdle: true,
        keepBuffer: 2
      }).addTo(map);

      if (usesCarto) {
        let fallbackStarted = false;
        primaryLayer.on('tileerror', function () {
          if (fallbackStarted) return;
          fallbackStarted = true;
          if (map.hasLayer(primaryLayer)) map.removeLayer(primaryLayer);
          L.tileLayer(fallbackUrl, { maxZoom: 19, updateWhenIdle: true, keepBuffer: 2 }).addTo(map);
        });
      }

      const markerLayer = L.layerGroup().addTo(map);
      const escapeHtml = function (value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
        });
      };

      window.updateLumoMap = function (data) {
        markerLayer.clearLayers();
        if (data && data.myCoordinate) {
          const ownIcon = L.divIcon({
            className: 'lumo-me-icon',
            html: '<div class="lumo-me-marker"><span></span></div>',
            iconSize: [23, 23],
            iconAnchor: [11, 11]
          });
          L.marker([data.myCoordinate.latitude, data.myCoordinate.longitude], {
            icon: ownIcon,
            zIndexOffset: 1000
          }).addTo(markerLayer).bindPopup(
            '<div class="lumo-popup-title">You</div><div class="lumo-popup-subtitle">' +
            (data.sharingEnabled ? 'Sharing your live location' : 'Only visible to you') +
            '</div>'
          );
        }

        const friends = data && Array.isArray(data.friends) ? data.friends : [];
        friends.forEach(function (friend) {
          const username = escapeHtml(friend.username || 'user');
          const avatarUrl = typeof friend.avatar_url === 'string' && /^https?:\/\//i.test(friend.avatar_url)
            ? friend.avatar_url
            : '';
          const avatar = avatarUrl
            ? '<img src="' + escapeHtml(avatarUrl) + '" alt="" />'
            : '<span class="lumo-friend-fallback">' + escapeHtml((friend.username || 'U').slice(0, 1).toUpperCase()) + '</span>';
          const icon = L.divIcon({
            className: 'lumo-friend-icon',
            html: '<div class="lumo-friend-marker">' + avatar + '<i class="lumo-friend-dot"></i></div>',
            iconSize: [42, 42],
            iconAnchor: [21, 21]
          });
          L.marker([friend.latitude, friend.longitude], { icon: icon })
            .addTo(markerLayer)
            .bindPopup(
              '<div class="lumo-popup-title">@' + username + '</div>' +
              '<div class="lumo-popup-subtitle">' + escapeHtml(friend.updatedLabel || '') + '</div>'
            );
        });
      };

      window.centerLumoMap = function (latitude, longitude, zoom) {
        map.flyTo([Number(latitude), Number(longitude)], Number(zoom) || 15, { duration: 0.65 });
      };
      window.zoomLumoMap = function () { map.zoomIn(1, { animate: true }); };
      window.worldLumoMap = function () { map.flyTo([24, 8], 2, { duration: 0.65 }); };

      map.whenReady(function () {
        window.setTimeout(function () {
          map.invalidateSize();
          if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage('LUMO_MAP_READY');
        }, 120);
      });
    })();
  </script>
</body>
</html>`;
}



function relativeTime(iso: string) {
  const elapsed = Math.max(0, Date.now() - new Date(iso).getTime());
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function MapScreen() {
  const lumoStyles = useThemedStyles(styles);
  const { palette, theme } = usePreferences();
  const mapHtml = useMemo(() => buildNativeMapHtml(theme, palette), [theme, palette]);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { session } = useAuth();
  const userId = session?.user.id;
  const mapRef = useRef<WebView<{}>>(null);
  const [mapReady, setMapReady] = useState(false);
  const pendingMapFocusRef = useRef<{ latitude: number; longitude: number; zoom: number } | null>(null);
  const [friends, setFriends] = useState<FriendLocation[]>([]);
  const [myCoordinate, setMyCoordinate] = useState<Coordinate | null>(null);
  const [sharingEnabled, setSharingEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [search, setSearch] = useState('');
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const collapsedPanelHeight = Math.min(152, Math.max(116, windowHeight * 0.15));
  const expandedPanelHeight = Math.min(620, Math.max(collapsedPanelHeight + 100, windowHeight * 0.7));
  const panelHeight = useRef(new Animated.Value(collapsedPanelHeight)).current;

  const focusMap = useCallback((coordinate: Coordinate, zoom = 15) => {
    if (!mapReady || !mapRef.current) {
      pendingMapFocusRef.current = { ...coordinate, zoom };
      return;
    }

    pendingMapFocusRef.current = null;
    mapRef.current.injectJavaScript(
      'window.centerLumoMap && window.centerLumoMap(' +
        coordinate.latitude + ',' + coordinate.longitude + ',' + zoom + '); true;',
    );
  }, [mapReady]);

  useEffect(() => {
    if (!mapReady || !pendingMapFocusRef.current) return;
    const target = pendingMapFocusRef.current;
    pendingMapFocusRef.current = null;
    mapRef.current?.injectJavaScript(
      'window.centerLumoMap && window.centerLumoMap(' +
        target.latitude + ',' + target.longitude + ',' + target.zoom + '); true;',
    );
  }, [mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    const payload = JSON.stringify({
      myCoordinate,
      sharingEnabled,
      friends: friends.map((friend) => ({
        latitude: friend.latitude,
        longitude: friend.longitude,
        username: friend.username,
        avatar_url: friend.avatar_url,
        updatedLabel: `Updated ${relativeTime(friend.updated_at)}`,
      })),
    }).replace(/</g, '\\u003c');
    mapRef.current?.injectJavaScript(
      'window.updateLumoMap && window.updateLumoMap(' + payload + '); true;',
    );
  }, [friends, mapReady, myCoordinate, sharingEnabled]);

  useEffect(() => {
    const animation = Animated.spring(panelHeight, {
      toValue: panelExpanded ? expandedPanelHeight : collapsedPanelHeight,
      useNativeDriver: false,
      bounciness: 0,
      speed: 20,
    });
    animation.start();
    return () => animation.stop();
  }, [collapsedPanelHeight, expandedPanelHeight, panelExpanded, panelHeight]);

  const panelDragStartHeight = useRef(collapsedPanelHeight);

  const panelPanResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onMoveShouldSetPanResponderCapture: (_, gesture) =>
      Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: () => {
      panelHeight.stopAnimation((value) => {
        panelDragStartHeight.current = value;
      });
    },
    onPanResponderMove: (_, gesture) => {
      const nextHeight = panelDragStartHeight.current - gesture.dy;
      panelHeight.setValue(Math.max(
        collapsedPanelHeight,
        Math.min(expandedPanelHeight, nextHeight),
      ));
    },
    onPanResponderRelease: (_, gesture) => {
      const nextHeight = panelDragStartHeight.current - gesture.dy;
      setPanelExpanded(nextHeight > (collapsedPanelHeight + expandedPanelHeight) / 2);
    },
    onPanResponderTerminate: (_, gesture) => {
      const nextHeight = panelDragStartHeight.current - gesture.dy;
      setPanelExpanded(nextHeight > (collapsedPanelHeight + expandedPanelHeight) / 2);
    },
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
  }), [collapsedPanelHeight, expandedPanelHeight, panelHeight]);

  const loadFriends = useCallback(async () => {
    if (!userId) return;

    const { data: followRows, error: followError } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId);

    if (followError) throw followError;

    const ids = (followRows ?? []).map((row) => row.following_id);
    if (ids.length === 0) {
      setFriends([]);
      return;
    }

    const [{ data: locationRows, error: locationError }, { data: profiles, error: profileError }] =
      await Promise.all([
        supabase
          .from('user_locations')
          .select('user_id, latitude, longitude, updated_at')
          .in('user_id', ids),
        supabase
          .from('profiles')
          .select('id, username, avatar_url')
          .in('id', ids),
      ]);

    if (locationError) throw locationError;
    if (profileError) throw profileError;

    const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    const next = (locationRows ?? []).flatMap((location) => {
      const profile = profileById.get(location.user_id);
      if (!profile) return [];
      return [{
        id: location.user_id,
        username: profile.username,
        avatar_url: profile.avatar_url,
        latitude: location.latitude,
        longitude: location.longitude,
        updated_at: location.updated_at,
      }];
    });

    setFriends(next);
  }, [userId]);

  const loadScreen = useCallback(async () => {
    if (!userId) return;
    setLoading(true);

    try {
      const state = await getLocationSharingState(userId);
      setSharingEnabled(Boolean(state?.sharing_enabled));
      if (state) {
        // The database value is the last shared fix, not proof of the device's current location.
        setLastUpdated(state.updated_at);
      }

      const permission = await Location.getForegroundPermissionsAsync();
      if (permission.granted) {
        try {
          const current = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          const coordinate = {
            latitude: current.coords.latitude,
            longitude: current.coords.longitude,
          };
          setMyCoordinate(coordinate);
          focusMap(coordinate, 14);
        } catch {
          // Keep the world view until a fresh device location is available.
        }
      }

      await loadFriends();
    } catch (error) {
      Alert.alert('Map could not load', getUserFacingError(error, { context: 'load', operation: 'load map' }));
    } finally {
      setLoading(false);
    }
  }, [focusMap, loadFriends, userId]);

  useEffect(() => {
    void loadScreen();
  }, [loadScreen]);

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`lumo-map-locations:${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_locations' },
        () => { void loadFriends(); },
      )
      .subscribe();

    const refresh = setInterval(() => { void loadFriends(); }, 30000);

    return () => {
      clearInterval(refresh);
      void supabase.removeChannel(channel);
    };
  }, [loadFriends, userId]);

  const visibleFriends = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = query
      ? friends.filter((friend) => friend.username.toLowerCase().includes(query))
      : friends;
    return list.sort((a, b) => a.username.localeCompare(b.username));
  }, [friends, search]);

  const centerOnMe = async () => {
    setLocating(true);
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Location permission was not granted.');

      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const coordinate = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };
      setMyCoordinate(coordinate);
      focusMap(coordinate, 15);
    } catch (error) {
      Alert.alert('Your location', getUserFacingError(error, { context: 'permission', fallback: 'Could not get your location. Check location permissions.', operation: 'get current location' }));
    } finally {
      setLocating(false);
    }
  };

  const toggleSharing = async (nextValue: boolean) => {
    if (!userId || saving) return;
    setSaving(true);

    try {
      if (nextValue) {
        const location = await enableLocationSharing(userId);
        const coordinate = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        };
        setMyCoordinate(coordinate);
        setLastUpdated(new Date().toISOString());
        setSharingEnabled(true);
        focusMap(coordinate, 14);
      } else {
        await disableLocationSharing(userId);
        setSharingEnabled(false);
      }
    } catch (error) {
      Alert.alert(
        nextValue ? 'Could not enable location sharing' : 'Could not turn off Ghost Mode',
        getUserFacingError(error, { context: 'save', operation: 'update location sharing' }),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={lumoStyles.screen}>
      <WebView<{}>
        key={theme}
        ref={mapRef}
        source={{ html: mapHtml, baseUrl: 'https://lumo.local' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        onLoadStart={() => setMapReady(false)}
        onMessage={(event: WebViewMessageEvent) => {
          if (event.nativeEvent.data === 'LUMO_MAP_READY') setMapReady(true);
        }}
        style={StyleSheet.absoluteFill}
      />
      <Text
        pointerEvents="none"
        style={[
          lumoStyles.mapAttribution,
          { bottom: (panelExpanded ? expandedPanelHeight : collapsedPanelHeight) + 8 },
        ]}
      >
        {CARTO_API_KEY ? '© OpenStreetMap contributors · CARTO' : '© OpenStreetMap contributors'}
      </Text>

      <View style={[lumoStyles.topOverlay, { paddingTop: Math.max(insets.top, 14) + 8 }]}>
        <View style={lumoStyles.topRow}>
          <View>
            <Text style={lumoStyles.eyebrow}>LUMO / PLACES</Text>
            <Text style={lumoStyles.title}>Map</Text>
          </View>
          <View style={[lumoStyles.statusPill, sharingEnabled ? lumoStyles.statusLive : lumoStyles.statusPrivate]}>
            <View style={[lumoStyles.statusDot, sharingEnabled && lumoStyles.statusDotLive]} />
            <Text style={lumoStyles.statusText}>{sharingEnabled ? 'LIVE SHARING' : 'GHOST MODE'}</Text>
          </View>
        </View>

        <View style={lumoStyles.searchBox}>
          <Ionicons name="search" size={19} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Find people you follow"
            placeholderTextColor={colors.dim}
            style={lumoStyles.searchInput}
            returnKeyType="search"
            autoCapitalize="none"
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={lumoStyles.mapControls}>
        <Pressable style={lumoStyles.mapControlButton} onPress={() => void centerOnMe()} accessibilityRole="button" accessibilityLabel="Center on my location">
          {locating ? <ActivityIndicator color={colors.text} size="small" /> : <Ionicons name="locate-outline" size={21} color={colors.text} />}
        </Pressable>
        <Pressable style={lumoStyles.mapControlButton} onPress={() => mapRef.current?.injectJavaScript('window.zoomLumoMap && window.zoomLumoMap(); true;')} accessibilityRole="button" accessibilityLabel="Zoom in">
          <Ionicons name="add" size={22} color={colors.text} />
        </Pressable>
        <Pressable style={lumoStyles.mapControlButton} onPress={() => mapRef.current?.injectJavaScript('window.worldLumoMap && window.worldLumoMap(); true;')} accessibilityRole="button" accessibilityLabel="Zoom out to world">
          <Ionicons name="globe-outline" size={19} color={colors.text} />
        </Pressable>
      </View>

      <Animated.View style={[lumoStyles.bottomPanel, { height: panelHeight, paddingBottom: Math.max(insets.bottom, 12) + (panelExpanded ? 76 : 8) }]}>
        <View
          style={lumoStyles.handleTouchArea}
          {...panelPanResponder.panHandlers}
          collapsable={false}
        >
          <Pressable
            onPress={() => setPanelExpanded((current) => !current)}
            style={lumoStyles.handleButton}
            accessibilityRole="button"
            accessibilityLabel={panelExpanded ? 'Collapse map panel' : 'Expand map panel'}
            accessibilityState={{ expanded: panelExpanded }}
          >
            <View style={lumoStyles.panelHandle} />
          </Pressable>
        </View>

        <View style={[lumoStyles.panelHeader, !panelExpanded && lumoStyles.panelHeaderCollapsed]}>
          <View style={lumoStyles.panelHeadingCopy}>
            <Text style={lumoStyles.panelEyebrow}>YOUR CIRCLE</Text>
            <Text style={lumoStyles.panelTitle}>Following on map <Text style={lumoStyles.countText}>{friends.length}</Text></Text>
          </View>
          <Pressable style={lumoStyles.refreshButton} onPress={() => void loadScreen()} accessibilityRole="button" accessibilityLabel="Refresh map">
            <Ionicons name="refresh" size={18} color={colors.text} />
          </Pressable>
        </View>

        {panelExpanded && <View style={lumoStyles.privacyRow}>
          <View style={lumoStyles.privacyIcon}>
            <Ionicons name={sharingEnabled ? 'navigate' : 'eye-off-outline'} size={19} color={colors.text} />
          </View>
          <View style={lumoStyles.privacyCopy}>
            <Text style={lumoStyles.privacyTitle}>{sharingEnabled ? 'Location sharing is on' : 'Ghost Mode is on'}</Text>
            <Text style={lumoStyles.privacySubtitle}>
              {sharingEnabled
                ? 'People you follow can see your live location.'
                : 'Your location is hidden from everyone else.'}
            </Text>
          </View>
          {saving ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Switch
              value={sharingEnabled}
              onValueChange={toggleSharing}
              trackColor={{ false: palette.surfaceSoft, true: palette.successSoft }}
              thumbColor={sharingEnabled ? palette.success : palette.text}
              accessibilityLabel="Location sharing"
            />
          )}
        </View>}

        {panelExpanded ? (
          <>
            {lastUpdated && sharingEnabled ? (
              <Text style={lumoStyles.updatedText}>Your location updated {relativeTime(lastUpdated)}</Text>
            ) : null}

            {loading ? (
              <View style={lumoStyles.emptyRow}>
                <ActivityIndicator color={colors.accent} />
                <Text style={lumoStyles.emptyText}>Finding your circle…</Text>
              </View>
            ) : visibleFriends.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={lumoStyles.friendList}>
                {visibleFriends.map((friend) => (
                  <Pressable
                    key={friend.id}
                    style={lumoStyles.friendItem}
                    onPress={() => focusMap({ latitude: friend.latitude, longitude: friend.longitude }, 15)}
                  >
                    {friend.avatar_url ? (
                      <Image source={{ uri: friend.avatar_url }} style={lumoStyles.friendAvatar} contentFit="cover" />
                    ) : (
                      <View style={[lumoStyles.friendAvatar, lumoStyles.friendAvatarFallback]}>
                        <Ionicons name="person" size={19} color={colors.text} />
                      </View>
                    )}
                    <Text style={lumoStyles.friendName} numberOfLines={1}>@{friend.username}</Text>
                    <Text style={lumoStyles.friendTime}>{relativeTime(friend.updated_at)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <View style={lumoStyles.emptyRow}>
                <Ionicons name="people-outline" size={20} color={colors.dim} />
                <Text style={lumoStyles.emptyText}>
                  {search ? 'No matching people sharing their location.' : 'No one you follow is sharing their location yet.'}
                </Text>
              </View>
            )}
          </>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 18,
    paddingBottom: 14,
    backgroundColor: 'rgba(9, 12, 18, 0.94)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(224, 232, 240, 0.08)',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  eyebrow: { color: colors.muted, fontSize: 10, letterSpacing: 2.1, fontWeight: '800' },
  title: { color: colors.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.8, marginTop: 3 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: radii.pill, borderWidth: 1 },
  statusLive: { backgroundColor: 'rgba(117, 139, 126, 0.15)', borderColor: 'rgba(158, 190, 174, 0.35)' },
  statusPrivate: { backgroundColor: 'rgba(154, 165, 178, 0.10)', borderColor: colors.border },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.dim },
  statusDotLive: { backgroundColor: colors.success },
  statusText: { color: colors.text, fontSize: 9, letterSpacing: 1, fontWeight: '800' },
  searchBox: { height: 48, borderRadius: 15, borderWidth: 1, borderColor: colors.glassBorder, backgroundColor: 'rgba(26, 32, 41, 0.96)', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 0 },
  mapControls: { position: 'absolute', right: 15, top: '42%', gap: 9 },
  mapControlButton: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(18, 22, 28, 0.96)', borderWidth: 1, borderColor: colors.glassBorder },
  mapAttribution: { position: 'absolute', left: 12, zIndex: 10, elevation: 10, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, overflow: 'hidden', backgroundColor: 'rgba(9, 12, 18, 0.76)', color: colors.muted, fontSize: 9 },
  bottomPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 20, elevation: 20, backgroundColor: 'rgba(12, 16, 22, 0.98)', borderTopLeftRadius: 25, borderTopRightRadius: 25, borderTopWidth: 1, borderColor: colors.glassBorder, paddingHorizontal: 18, paddingTop: 8, overflow: 'hidden' },
  handleTouchArea: { height: 36, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginBottom: 3, zIndex: 21, elevation: 21 },
  handleButton: { width: 120, height: 36, alignItems: 'center', justifyContent: 'center' },
  panelHandle: { alignSelf: 'center', width: 50, height: 5, borderRadius: 3, backgroundColor: '#778390' },
  panelHeadingCopy: { flex: 1, minWidth: 0, gap: 2 },
  panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  panelHeaderCollapsed: { marginBottom: 0 },
  panelEyebrow: { color: colors.muted, fontSize: 9, letterSpacing: 1.8, fontWeight: '800' },
  panelTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 4 },
  countText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  refreshButton: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  privacyIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  privacyCopy: { flex: 1 },
  privacyTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  privacySubtitle: { color: colors.muted, fontSize: 10, marginTop: 4, lineHeight: 14 },
  updatedText: { color: colors.dim, fontSize: 9, marginTop: 7, marginLeft: 5 },
  friendList: { gap: 16, paddingVertical: 13, paddingHorizontal: 2 },
  friendItem: { width: 66, alignItems: 'center' },
  friendAvatar: { width: 43, height: 43, borderRadius: 22, borderWidth: 2, borderColor: colors.success },
  friendAvatarFallback: { backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  friendName: { color: colors.text, fontSize: 10, fontWeight: '700', marginTop: 6, maxWidth: 66 },
  friendTime: { color: colors.dim, fontSize: 9, marginTop: 2 },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 16, minHeight: 48 },
  emptyText: { color: colors.muted, fontSize: 11, flex: 1, lineHeight: 16 },
  myMarker: { width: 23, height: 23, borderRadius: 12, backgroundColor: 'rgba(224, 232, 240, 0.22)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E0E8F0' },
  myMarkerCore: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#E0E8F0' },
  friendMarker: { width: 43, height: 43, borderRadius: 22, borderWidth: 2, borderColor: colors.success, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  friendMarkerImage: { width: 39, height: 39, borderRadius: 20 },
  friendMarkerFallback: { width: 39, height: 39, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  friendMarkerDot: { position: 'absolute', width: 9, height: 9, borderRadius: 5, right: -1, bottom: -1, backgroundColor: colors.success, borderWidth: 1.5, borderColor: colors.bg },
  callout: { minWidth: 130, padding: 5 },
  calloutTitle: { color: '#111820', fontSize: 13, fontWeight: '800' },
  calloutSubtitle: { color: '#52606D', fontSize: 10, marginTop: 3 },
});
