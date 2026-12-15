import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../lib/auth';
import { formatCoinAmount, getMyCoinBalance } from '../lib/gifts';
import {
  createProfileFrameRequestKey,
  getMyProfileFrameInventory,
  getProfileFrameCatalog,
  purchaseProfileFrame,
  setProfileFrameEquipped,
  type ProfileFrame,
  type ProfileFrameInventoryItem,
} from '../lib/profile-cosmetics';
import { ProfileCosmeticFrame } from './ProfileCosmeticFrame';
import { colors } from '../lib/theme';
import { supabase } from '../lib/supabase';

type Tab = 'shop' | 'collection';

const perksDb = supabase as any;

function describeCosmeticsError(cause: unknown, fallback: string): string {
  if (cause instanceof Error && cause.message) return cause.message;
  if (typeof cause === 'string' && cause.trim()) return cause;
  if (cause && typeof cause === 'object') {
    const value = cause as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    const message = [value.message, value.details, value.hint]
      .filter((part): part is string => typeof part === 'string' && Boolean(part.trim()))
      .join(' ');
    if (message) return value.code ? message + ' (' + String(value.code) + ')' : message;
  }
  return fallback;
}

export default function ProfileCosmeticsScreen() {
  const { session } = useAuth();
  const userId = session?.user?.id ?? '';
  const [tab, setTab] = useState<Tab>('shop');
  const [balance, setBalance] = useState(0);
  const [catalog, setCatalog] = useState<ProfileFrame[]>([]);
  const [inventory, setInventory] = useState<ProfileFrameInventoryItem[]>([]);
  const [equippedId, setEquippedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const ownedIds = useMemo(() => new Set(inventory.map((item) => item.frame.id)), [inventory]);

  const load = useCallback(async () => {
    if (!userId) {
      setCatalog([]);
      setInventory([]);
      setBalance(0);
      setEquippedId(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [nextCatalog, nextInventory, nextBalance, equipmentResult] = await Promise.all([
        getProfileFrameCatalog(),
        getMyProfileFrameInventory(),
        getMyCoinBalance(),
        perksDb.from('profile_frame_equipment')
          .select('frame_id')
          .eq('user_id', userId)
          .maybeSingle(),
      ]);

      if (equipmentResult.error) throw equipmentResult.error;

      setCatalog(nextCatalog);
      setInventory(nextInventory);
      setBalance(nextBalance);
      setEquippedId(equipmentResult.data?.frame_id ?? null);
    } catch (cause) {
      setError(describeCosmeticsError(cause, 'Profile Cosmetics could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));


  const buy = async (frame: ProfileFrame) => {
    if (workingId) return;
    if (ownedIds.has(frame.id)) {
      setTab('collection');
      return;
    }
    setWorkingId(frame.id);
    setError('');
    try {
      const result = await purchaseProfileFrame(frame.id, createProfileFrameRequestKey());
      setBalance(result.coin_balance);
      await load();
      Alert.alert('Frame added', frame.title + ' is now in My Collection.');
      setTab('collection');
    } catch (cause) {
      setError(describeCosmeticsError(cause, 'The frame could not be purchased.'));
    } finally {
      setWorkingId(null);
    }
  };

  const equip = async (frameId: string | null) => {
    if (workingId) return;
    setWorkingId(frameId ?? 'remove');
    setError('');
    try {
      await setProfileFrameEquipped(frameId);
      setEquippedId(frameId);
    } catch (cause) {
      setError(describeCosmeticsError(cause, 'The frame could not be equipped.'));
    } finally {
      setWorkingId(null);
    }
  };

  const renderFrame = (frame: ProfileFrame, featured = false) => (
    <View key={frame.id} style={[styles.frameCard, featured && styles.featuredCard]}>
      <View style={styles.frameArtwork}>
        <ProfileCosmeticFrame slug={frame.slug} size={featured ? 112 : 92}>
          <View style={styles.avatarMock}>
            <Ionicons name="person" size={featured ? 39 : 32} color="#D7E0E4" />
          </View>
        </ProfileCosmeticFrame>
      </View>
      <View style={styles.frameCopy}>
        <View style={styles.frameTitleRow}>
          <Text style={styles.frameTitle}>{frame.title}</Text>
          {ownedIds.has(frame.id) ? <Text style={styles.ownedTag}>OWNED</Text> : null}
          {equippedId === frame.id ? <Text style={styles.equippedTag}>EQUIPPED</Text> : null}
        </View>
        <Text style={styles.frameDescription}>{frame.description}</Text>
        <View style={styles.frameMeta}>
          <View style={styles.priceLine}>
            <Ionicons name="aperture" size={14} color={colors.accentStrong} />
            <Text style={styles.priceText}>{formatCoinAmount(frame.coin_price)} Coins</Text>
          </View>
          <Text style={styles.bonusText}>Animated profile effect</Text>
        </View>
      </View>
      {tab === 'shop' ? (
        <Pressable
          disabled={Boolean(workingId)}
          onPress={() => void buy(frame)}
          style={[styles.actionButton, ownedIds.has(frame.id) && styles.secondaryButton]}
        >
          {workingId === frame.id
            ? <ActivityIndicator color={colors.bg} size="small" />
            : <Text style={[styles.actionText, ownedIds.has(frame.id) && styles.secondaryText]}>
                {ownedIds.has(frame.id) ? 'Owned' : 'Buy'}
              </Text>}
        </Pressable>
      ) : (
        <Pressable
          disabled={Boolean(workingId) || equippedId === frame.id}
          onPress={() => void equip(equippedId === frame.id ? null : frame.id)}
          style={[styles.actionButton, equippedId === frame.id && styles.secondaryButton]}
        >
          {workingId === frame.id
            ? <ActivityIndicator color={colors.bg} size="small" />
            : <Text style={[styles.actionText, equippedId === frame.id && styles.secondaryText]}>
                {equippedId === frame.id ? 'Equipped' : 'Equip'}
              </Text>}
        </Pressable>
      )}
    </View>
  );

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <View style={styles.heroCopy}>
          <Text style={styles.eyebrow}>LUMO / PROFILE STYLE</Text>
          <Text style={styles.title}>Profile Cosmetics</Text>
          <Text style={styles.subtitle}>Animated frames. Your identity, in motion.</Text>
        </View>
        <View style={styles.balancePill}>
          <Ionicons name="aperture" size={15} color={colors.accentStrong} />
          <Text style={styles.balanceValue}>{formatCoinAmount(balance)}</Text>
        </View>
      </View>

      <View style={styles.bonusCard}>
        <View style={styles.bonusIcon}><Ionicons name="sparkles" size={19} color={colors.accentStrong} /></View>
        <View style={styles.bonusCopy}>
          <Text style={styles.bonusTitle}>Your profile, elevated</Text>
          <Text style={styles.bonusDescription}>Animated frames are saved to your collection and can be equipped or changed whenever you like.</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        <Pressable onPress={() => setTab('shop')} style={[styles.tab, tab === 'shop' && styles.activeTab]}>
          <Ionicons name="storefront-outline" size={15} color={tab === 'shop' ? colors.text : colors.muted} />
          <Text style={[styles.tabText, tab === 'shop' && styles.activeTabText]}>Frame Shop</Text>
        </Pressable>
        <Pressable onPress={() => setTab('collection')} style={[styles.tab, tab === 'collection' && styles.activeTab]}>
          <Ionicons name="albums-outline" size={15} color={tab === 'collection' ? colors.text : colors.muted} />
          <Text style={[styles.tabText, tab === 'collection' && styles.activeTabText]}>My Collection</Text>
          <Text style={styles.count}>{inventory.length}</Text>
        </Pressable>
      </View>

      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>{tab === 'shop' ? 'Signature frames' : 'Your frames'}</Text>
          <Text style={styles.sectionSubtitle}>
            {tab === 'shop' ? 'Seven animated styles, made for your profile.' : 'Equip one frame or return to your clean avatar.'}
          </Text>
        </View>
        <Pressable onPress={() => void load()} style={styles.refreshButton}>
          <Ionicons name="refresh-outline" size={17} color={colors.muted} />
        </Pressable>
      </View>

      {error ? (
        <Pressable onPress={() => void load()} style={styles.errorCard}>
          <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </Pressable>
      ) : null}

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={colors.accentStrong} /></View>
      ) : tab === 'shop' ? (
        <View style={styles.frameList}>
          {catalog.map((frame, index) => renderFrame(frame, index === 0))}
        </View>
      ) : inventory.length ? (
        <View style={styles.frameList}>
          {inventory.map((item) => renderFrame(item.frame))}
          <Pressable
            disabled={Boolean(workingId) || !equippedId}
            onPress={() => void equip(null)}
            style={styles.removeButton}
          >
            <Ionicons name="close-circle-outline" size={16} color={colors.muted} />
            <Text style={styles.removeText}>Remove equipped frame</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.emptyState}>
          <Ionicons name="aperture-outline" size={30} color={colors.dim} />
          <Text style={styles.emptyTitle}>Your collection is waiting</Text>
          <Text style={styles.emptyDescription}>Choose Water Flow, Fire Flow, Horror, Spooky, Snowfall, Shadow Cat or Puppy Ears from the shop.</Text>
          <Pressable onPress={() => setTab('shop')} style={styles.emptyButton}>
            <Text style={styles.emptyButtonText}>Explore Frame Shop</Text>
            <Ionicons name="arrow-forward" size={14} color={colors.bg} />
          </Pressable>
        </View>
      )}

      <Text style={styles.footnote}>Purchases use your existing LUMO Coins balance. Frames are stored in your collection and can be equipped at any time.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 30, gap: 15 },
  hero: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heroCopy: { flex: 1, minWidth: 0, gap: 4 },
  eyebrow: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
  title: { color: colors.text, fontSize: 23, lineHeight: 28, fontWeight: '900', letterSpacing: -0.7 },
  subtitle: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  balancePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  balanceValue: { color: colors.text, fontSize: 11, fontWeight: '900' },
  bonusCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  bonusIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.surfaceRaised },
  bonusCopy: { flex: 1, minWidth: 0, gap: 3 },
  bonusTitle: { color: colors.text, fontSize: 11, fontWeight: '900' },
  bonusDescription: { color: colors.muted, fontSize: 9, lineHeight: 13 },
  tabs: { flexDirection: 'row', gap: 5, padding: 4, borderRadius: 12, backgroundColor: colors.surfaceRaised },
  tab: { flex: 1, minHeight: 39, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 9 },
  activeTab: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  tabText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  activeTabText: { color: colors.text },
  count: { color: colors.dim, fontSize: 8, fontWeight: '900' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sectionTitle: { color: colors.text, fontSize: 13, fontWeight: '900' },
  sectionSubtitle: { color: colors.dim, fontSize: 9, marginTop: 3 },
  refreshButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  frameList: { gap: 10 },
  frameCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  featuredCard: { borderColor: 'rgba(131,234,244,0.32)' },
  frameArtwork: { width: 100, height: 100, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.surfaceRaised },
  avatarMock: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#26333A' },
  frameCopy: { flex: 1, minWidth: 0, gap: 6 },
  frameTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  frameTitle: { color: colors.text, fontSize: 11, fontWeight: '900' },
  ownedTag: { color: colors.success, fontSize: 6, fontWeight: '900', letterSpacing: 0.6 },
  equippedTag: { color: colors.accentStrong, fontSize: 6, fontWeight: '900', letterSpacing: 0.6 },
  frameDescription: { color: colors.muted, fontSize: 9, lineHeight: 13 },
  frameMeta: { gap: 4 },
  priceLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  priceText: { color: colors.text, fontSize: 9, fontWeight: '900' },
  bonusText: { color: colors.dim, fontSize: 8 },
  actionButton: { minWidth: 53, minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 9, backgroundColor: colors.accentStrong },
  actionText: { color: colors.bg, fontSize: 9, fontWeight: '900' },
  secondaryButton: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  secondaryText: { color: colors.muted },
  removeButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  removeText: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  loading: { minHeight: 140, alignItems: 'center', justifyContent: 'center' },
  emptyState: { minHeight: 210, alignItems: 'center', justifyContent: 'center', gap: 9, padding: 20, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  emptyTitle: { color: colors.text, fontSize: 12, fontWeight: '900' },
  emptyDescription: { maxWidth: 240, color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center' },
  emptyButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5, paddingHorizontal: 12, borderRadius: 9, backgroundColor: colors.accentStrong },
  emptyButtonText: { color: colors.bg, fontSize: 9, fontWeight: '900' },
  errorCard: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 9, backgroundColor: colors.surface },
  errorText: { flex: 1, color: colors.danger, fontSize: 9, lineHeight: 13 },
  footnote: { color: colors.dim, fontSize: 8, lineHeight: 13, paddingHorizontal: 2 },
});
