import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { LumoModulePage, LumoPanel } from '../components/LumoModulePage';
import { usePreferences } from '../lib/preferences';
import { t } from '../lib/localization';
import { getLumoProfileIdFromQr } from '../lib/lumo-id-qr-parser.js';

export default function ScanQrScreen() {
  const router = useRouter();
  const { palette, locale } = usePreferences();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [errorText, setErrorText] = useState('');
  const handledScan = useRef(false);

  const handleBarcodeScanned = useCallback(({ data }: { data: string }) => {
    if (handledScan.current) return;
    handledScan.current = true;
    setScanned(true);

    const profileId = getLumoProfileIdFromQr(data);
    if (!profileId) {
      setErrorText(t(locale, 'Invalid QR code. Use a LUMO profile QR.'));
      return;
    }

    router.replace(`/user/${profileId}` as never);
  }, [locale, router]);

  const retryScan = () => {
    handledScan.current = false;
    setScanned(false);
    setErrorText('');
  };

  return (
    <LumoModulePage
      eyebrow="LUMO / SCAN"
      title={t(locale, 'Scan QR code')}
      description={t(locale, 'Place a LUMO profile QR code inside the frame.')}
      iconName="scan-outline"
    >
      {!permission ? (
        <LumoPanel style={styles.centerPanel}>
          <ActivityIndicator color={palette.accentStrong} />
        </LumoPanel>
      ) : !permission.granted ? (
        <LumoPanel style={styles.permissionPanel}>
          <View style={[styles.permissionIcon, { backgroundColor: palette.surfaceRaised }]}>
            <Ionicons name="camera-outline" size={26} color={palette.accentStrong} />
          </View>
          <Text style={[styles.permissionTitle, { color: palette.text }]}>{t(locale, 'Camera permission needed')}</Text>
          <Text style={[styles.permissionBody, { color: palette.muted }]}>
            {t(locale, 'LUMO uses your camera only to scan profile QR codes.')}
          </Text>
          <Pressable
            onPress={() => void requestPermission()}
            style={[styles.primaryButton, { backgroundColor: palette.accentStrong }]}
            accessibilityRole="button"
          >
            <Text style={[styles.primaryButtonText, { color: palette.inverseText }]}>{t(locale, 'Allow camera')}</Text>
          </Pressable>
        </LumoPanel>
      ) : (
        <View style={styles.scannerContent}>
          <View style={[styles.cameraFrame, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
            />
            <View pointerEvents="none" style={styles.scanOverlay}>
              <View style={[styles.corner, styles.topLeft, { borderColor: palette.accentStrong }]} />
              <View style={[styles.corner, styles.topRight, { borderColor: palette.accentStrong }]} />
              <View style={[styles.corner, styles.bottomLeft, { borderColor: palette.accentStrong }]} />
              <View style={[styles.corner, styles.bottomRight, { borderColor: palette.accentStrong }]} />
            </View>
          </View>

          <Text style={[styles.scanHint, { color: errorText ? palette.danger : palette.muted }]}>
            {errorText || t(locale, 'Scanning starts automatically once a QR code is detected.')}
          </Text>

          {scanned && errorText ? (
            <Pressable
              onPress={retryScan}
              style={[styles.primaryButton, { backgroundColor: palette.accentStrong }]}
              accessibilityRole="button"
            >
              <Text style={[styles.primaryButtonText, { color: palette.inverseText }]}>{t(locale, 'Try again')}</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </LumoModulePage>
  );
}

const styles = StyleSheet.create({
  centerPanel: { minHeight: 180, alignItems: 'center', justifyContent: 'center' },
  permissionPanel: { minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: 13, padding: 22 },
  permissionIcon: { width: 62, height: 62, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  permissionTitle: { fontSize: 17, fontWeight: '900', textAlign: 'center' },
  permissionBody: { maxWidth: 310, fontSize: 12, lineHeight: 19, textAlign: 'center' },
  primaryButton: { minHeight: 45, minWidth: 150, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 19, borderRadius: 13 },
  primaryButtonText: { fontSize: 12, fontWeight: '900' },
  scannerContent: { width: '100%', alignItems: 'center', gap: 16 },
  cameraFrame: { width: '100%', maxWidth: 390, aspectRatio: 1, borderRadius: 24, overflow: 'hidden', borderWidth: 1 },
  scanOverlay: { ...StyleSheet.absoluteFill, margin: 35 },
  corner: { position: 'absolute', width: 36, height: 36 },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 10 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 10 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 10 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 10 },
  scanHint: { maxWidth: 330, fontSize: 12, lineHeight: 19, textAlign: 'center' },
});
