import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import QRCode from 'react-native-qrcode-svg';
import Avatar from '../../components/Avatar';
import { LumoModulePage, LumoPanel } from '../../components/LumoModulePage';
import { getUserFacingError } from '../../lib/user-facing-error';
import { useAuth } from '../../lib/auth';
import { usePreferences } from '../../lib/preferences';
import { t } from '../../lib/localization';
import { supabase } from '../../lib/supabase';

type LumoIdentityProfile = {
  id: string;
  username: string;
  avatar_url: string | null;
};

type QRCodeHandle = {
  toDataURL: (callback: (base64: string) => void) => void;
};

export default function LumoIdScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { palette, locale } = usePreferences();
  const userId = session?.user?.id ?? null;
  const [profile, setProfile] = useState<LumoIdentityProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [qrVisible, setQrVisible] = useState(false);
  const [qrBusy, setQrBusy] = useState<'save' | 'share' | null>(null);
  const [qrError, setQrError] = useState('');
  const qrRef = useRef<QRCodeHandle | null>(null);

  const lumoId = useMemo(
    () => userId ? `LUMO-${userId.replace(/-/g, '').toUpperCase()}` : '',
    [userId],
  );
  const profileLink = useMemo(
    () => userId ? Linking.createURL(`/user/${userId}`) : '',
    [userId],
  );

  const loadProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorText('');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id,username,avatar_url')
        .eq('id', userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error(t(locale, 'Your profile could not be found.'));
      setProfile(data as LumoIdentityProfile);
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'load',
        fallback: t(locale, 'Could not load your LUMO ID. Please try again.'),
        operation: 'load your LUMO identity',
      }));
    } finally {
      setLoading(false);
    }
  }, [locale, userId]);

  useFocusEffect(useCallback(() => {
    void loadProfile();
  }, [loadProfile]));

  const shareIdentity = useCallback(async () => {
    if (!profile || !lumoId || !profileLink || sharing) return;
    setSharing(true);
    try {
      await Share.share({
        title: t(locale, 'My LUMO ID'),
        message: [
          `@${profile.username}`,
          t(locale, 'Find me on LUMO'),
          profileLink,
          `${t(locale, 'LUMO ID')}: ${lumoId}`,
        ].join('\n'),
      });
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'save',
        fallback: t(locale, 'Could not share your LUMO ID. Please try again.'),
        operation: 'share your LUMO identity',
      }));
    } finally {
      setSharing(false);
    }
  }, [locale, lumoId, profile, profileLink, sharing]);

  const createQrFile = useCallback(async () => {
    if (!qrRef.current || !FileSystem.cacheDirectory || !userId) {
      throw new Error('The QR code is not ready yet.');
    }

    const base64 = await new Promise<string>((resolve, reject) => {
      try {
        qrRef.current?.toDataURL((value) => {
          const cleanValue = value.startsWith('data:image/png;base64,')
            ? value.slice('data:image/png;base64,'.length)
            : value;
          if (cleanValue) resolve(cleanValue);
          else reject(new Error('Could not render the QR code.'));
        });
      } catch (error) {
        reject(error);
      }
    });

    const fileUri = `${FileSystem.cacheDirectory}lumo-profile-${userId}.png`;
    await FileSystem.writeAsStringAsync(fileUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return fileUri;
  }, [userId]);

  const saveQrToGallery = useCallback(async () => {
    if (qrBusy) return;
    setQrBusy('save');
    setQrError('');
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
      if (!permission.granted) {
        setQrError(t(locale, 'Photo library permission is required to save QR images.'));
        return;
      }

      const fileUri = await createQrFile();
      await MediaLibrary.Asset.create(fileUri);
      Alert.alert(
        t(locale, 'QR code saved'),
        t(locale, 'Your LUMO QR code is now in your gallery.'),
      );
    } catch (error) {
      setQrError(getUserFacingError(error, {
        context: 'save',
        fallback: t(locale, 'Could not save your QR code. Please try again.'),
        operation: 'save your LUMO QR code',
      }));
    } finally {
      setQrBusy(null);
    }
  }, [createQrFile, locale, qrBusy]);

  const shareQrImage = useCallback(async () => {
    if (qrBusy) return;
    setQrBusy('share');
    setQrError('');
    try {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Image sharing is not available on this device.');
      }
      const fileUri = await createQrFile();
      await Sharing.shareAsync(fileUri, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle: t(locale, 'Share QR image'),
      });
    } catch (error) {
      setQrError(getUserFacingError(error, {
        context: 'save',
        fallback: t(locale, 'Could not share your QR code. Please try again.'),
        operation: 'share your LUMO QR code',
      }));
    } finally {
      setQrBusy(null);
    }
  }, [createQrFile, locale, qrBusy]);

  return (
    <LumoModulePage
      eyebrow="LUMO / IDENTITY"
      title={t(locale, 'LUMO ID')}
      description={t(locale, 'One stable identity for your profile.')}
      iconName="person-circle-outline"
    >
      {loading ? (
        <LumoPanel style={styles.loadingPanel}>
          <ActivityIndicator color={palette.accentStrong} />
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'Loading your identity…')}</Text>
        </LumoPanel>
      ) : errorText ? (
        <LumoPanel style={[styles.errorPanel, { borderColor: palette.danger }]}>
          <Ionicons name="alert-circle-outline" size={20} color={palette.danger} />
          <Text style={[styles.errorText, { color: palette.text }]}>{errorText}</Text>
          <Pressable onPress={() => void loadProfile()} style={styles.retryButton}>
            <Text style={[styles.retryText, { color: palette.accentStrong }]}>{t(locale, 'Retry')}</Text>
          </Pressable>
        </LumoPanel>
      ) : profile ? (
        <>
          <LumoPanel style={styles.identityCard}>
            <View style={styles.brandRow}>
              <View style={[styles.brandMark, { backgroundColor: palette.surfaceRaised }]}>
                <Ionicons name="flash" size={18} color={palette.accentStrong} />
              </View>
              <View style={styles.brandCopy}>
                <Text style={[styles.brandName, { color: palette.text }]}>LUMO</Text>
                <Text style={[styles.brandCaption, { color: palette.muted }]}>{t(locale, 'DIGITAL IDENTITY')}</Text>
              </View>
              <View style={[styles.verifiedMark, { backgroundColor: palette.surfaceRaised }]}>
                <Ionicons name="checkmark" size={15} color={palette.accentStrong} />
              </View>
            </View>

            <View style={styles.profileRow}>
              <Avatar uri={profile.avatar_url} name={profile.username} size={62} />
              <View style={styles.profileCopy}>
                <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>@{profile.username}</Text>
                <Text style={[styles.profileHint, { color: palette.muted }]}>{t(locale, 'LUMO member')}</Text>
              </View>
            </View>

            <View style={[styles.idBlock, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
              <Text style={[styles.idLabel, { color: palette.muted }]}>{t(locale, 'YOUR UNIQUE ID')}</Text>
              <Text selectable style={[styles.idValue, { color: palette.text }]}>{lumoId}</Text>
            </View>

            <View style={styles.linkBlock}>
              <Ionicons name="link-outline" size={16} color={palette.accentStrong} />
              <Text selectable style={[styles.linkText, { color: palette.muted }]} numberOfLines={2}>{profileLink}</Text>
            </View>
          </LumoPanel>

          <Pressable
            onPress={() => void shareIdentity()}
            disabled={sharing}
            accessibilityRole="button"
            accessibilityLabel={t(locale, 'Share your LUMO ID')}
            style={({ pressed }) => [
              styles.shareButton,
              { backgroundColor: palette.accentStrong },
              pressed && styles.pressed,
              sharing && styles.disabled,
            ]}
          >
            {sharing
              ? <ActivityIndicator size="small" color={palette.inverseText} />
              : <Ionicons name="share-outline" size={19} color={palette.inverseText} />}
            <Text style={[styles.shareText, { color: palette.inverseText }]}>
              {sharing ? t(locale, 'Preparing share…') : t(locale, 'Share LUMO ID')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setQrError('');
              setQrVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t(locale, 'Show profile QR')}
            style={({ pressed }) => [
              styles.qrOpenButton,
              { borderColor: palette.border, backgroundColor: palette.surface },
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="qr-code-outline" size={19} color={palette.accentStrong} />
            <Text style={[styles.qrOpenText, { color: palette.text }]}>{t(locale, 'Show profile QR')}</Text>
            <Ionicons name="chevron-forward" size={17} color={palette.muted} />
          </Pressable>

          <Modal
            visible={qrVisible}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setQrVisible(false)}
          >
            <View style={styles.qrBackdrop}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setQrVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t(locale, 'Close')}
              />
              <View style={[styles.qrModalCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <View style={styles.qrModalHeader}>
                  <View style={styles.qrModalTitleWrap}>
                    <Text style={[styles.qrModalTitle, { color: palette.text }]}>{t(locale, 'My LUMO profile QR')}</Text>
                    <Text style={[styles.qrModalUsername, { color: palette.muted }]}>@{profile.username}</Text>
                  </View>
                  <Pressable onPress={() => setQrVisible(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t(locale, 'Close')}>
                    <Ionicons name="close-circle" size={25} color={palette.muted} />
                  </Pressable>
                </View>

                <View style={styles.qrPaper}>
                  <QRCode
                    value={profileLink}
                    size={224}
                    color="#090C12"
                    backgroundColor="#FFFFFF"
                    ecl="H"
                    quietZone={8}
                    getRef={(node) => { qrRef.current = node as QRCodeHandle | null; }}
                  />
                </View>
                <Text style={[styles.qrHint, { color: palette.muted }]}>{t(locale, 'Scan this code to open my LUMO profile.')}</Text>

                {qrError ? <Text style={[styles.qrError, { color: palette.danger }]}>{qrError}</Text> : null}

                <View style={styles.qrActionRow}>
                  <Pressable
                    onPress={() => void saveQrToGallery()}
                    disabled={!!qrBusy}
                    style={[styles.qrActionButton, { backgroundColor: palette.accentStrong }, qrBusy && styles.disabled]}
                    accessibilityRole="button"
                    accessibilityLabel={t(locale, 'Save QR image')}
                  >
                    {qrBusy === 'save' ? <ActivityIndicator size="small" color={palette.inverseText} /> : <Ionicons name="download-outline" size={17} color={palette.inverseText} />}
                    <Text style={[styles.qrActionText, { color: palette.inverseText }]}>{t(locale, 'Save QR image')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void shareQrImage()}
                    disabled={!!qrBusy}
                    style={[styles.qrShareButton, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }, qrBusy && styles.disabled]}
                    accessibilityRole="button"
                    accessibilityLabel={t(locale, 'Share QR image')}
                  >
                    {qrBusy === 'share' ? <ActivityIndicator size="small" color={palette.text} /> : <Ionicons name="share-outline" size={17} color={palette.text} />}
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    setQrVisible(false);
                    router.push('/scan-qr' as never);
                  }}
                  style={[styles.scanButton, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}
                  accessibilityRole="button"
                  accessibilityLabel={t(locale, 'Scan QR code')}
                >
                  <Ionicons name="scan-outline" size={18} color={palette.accentStrong} />
                  <Text style={[styles.scanButtonText, { color: palette.text }]}>{t(locale, 'Scan QR code')}</Text>
                </Pressable>
              </View>
            </View>
          </Modal>

          <LumoPanel style={styles.notePanel}>
            <Ionicons name="shield-checkmark-outline" size={18} color={palette.accentStrong} />
            <Text style={[styles.noteText, { color: palette.muted }]}>
              {t(locale, 'Your ID is derived from your account UUID and does not expose your email or phone number.')}
            </Text>
          </LumoPanel>
        </>
      ) : null}
    </LumoModulePage>
  );
}

const styles = StyleSheet.create({
  loadingPanel: { minHeight: 140, alignItems: 'center', justifyContent: 'center', gap: 10 },
  mutedText: { fontSize: 11, lineHeight: 17 },
  errorPanel: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9, padding: 13 },
  errorText: { flex: 1, minWidth: 160, fontSize: 12, lineHeight: 18 },
  retryButton: { paddingHorizontal: 10, paddingVertical: 7 },
  retryText: { fontSize: 11, fontWeight: '800' },
  identityCard: { padding: 17, gap: 20 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  brandCopy: { flex: 1, minWidth: 0, gap: 2 },
  brandName: { fontSize: 15, fontWeight: '900', letterSpacing: 1.5 },
  brandCaption: { fontSize: 8, fontWeight: '800', letterSpacing: 1.4 },
  verifiedMark: { width: 27, height: 27, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  profileCopy: { flex: 1, minWidth: 0, gap: 4 },
  username: { fontSize: 18, fontWeight: '900', letterSpacing: -0.4 },
  profileHint: { fontSize: 11, fontWeight: '600' },
  idBlock: { padding: 13, borderWidth: 1, borderRadius: 14, gap: 7 },
  idLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 1.4 },
  idValue: { fontSize: 13, fontWeight: '900', letterSpacing: 0.8, lineHeight: 20, fontVariant: ['tabular-nums'] },
  linkBlock: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  linkText: { flex: 1, minWidth: 0, fontSize: 10, lineHeight: 15 },
  shareButton: { minHeight: 49, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 15, borderRadius: 14 },
  shareText: { fontSize: 12, fontWeight: '900' },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.6 },
  qrOpenButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 15, borderWidth: 1, borderRadius: 14 },
  qrOpenText: { flex: 1, fontSize: 12, fontWeight: '800' },
  qrBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: 'rgba(0,0,0,0.78)' },
  qrModalCard: { width: '100%', maxWidth: 390, alignItems: 'center', gap: 15, padding: 21, borderWidth: 1, borderRadius: 26 },
  qrModalHeader: { width: '100%', flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  qrModalTitleWrap: { flex: 1, minWidth: 0, gap: 4 },
  qrModalTitle: { fontSize: 17, fontWeight: '900', letterSpacing: -0.3 },
  qrModalUsername: { fontSize: 12, fontWeight: '600' },
  qrPaper: { padding: 13, borderRadius: 18, backgroundColor: '#FFFFFF' },
  qrHint: { maxWidth: 290, fontSize: 11, lineHeight: 17, textAlign: 'center' },
  qrError: { width: '100%', fontSize: 11, lineHeight: 16, textAlign: 'center' },
  qrActionRow: { width: '100%', flexDirection: 'row', alignItems: 'stretch', gap: 9 },
  qrActionButton: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 14 },
  qrActionText: { fontSize: 11, fontWeight: '800' },
  qrShareButton: { width: 50, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 14 },
  scanButton: { width: '100%', minHeight: 47, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderWidth: 1, borderRadius: 14 },
  scanButtonText: { fontSize: 12, fontWeight: '800' },
  notePanel: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 13 },
  noteText: { flex: 1, fontSize: 10, lineHeight: 16 },
});
