import React from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Linking from "expo-linking";
import QRCode from "react-native-qrcode-svg";
import { usePreferences } from "../lib/preferences";

type Props = {
  visible: boolean;
  userId: string;
  username: string;
  onClose: () => void;
};

export default function ProfileQrModal({ visible, userId, username, onClose }: Props) {
  const { palette } = usePreferences();
  const profileLink = Linking.createURL(`/user/${userId}`);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close profile QR"
        />
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headingCopy}>
              <Text style={[styles.eyebrow, { color: palette.muted }]}>LUMO ID</Text>
              <Text style={[styles.title, { color: palette.text }]}>Profile QR</Text>
              <Text style={[styles.username, { color: palette.muted }]}>@{username}</Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={styles.closeButton}
            >
              <Ionicons name="close" size={20} color={palette.muted} />
            </Pressable>
          </View>

          <View style={styles.qrPaper}>
            <QRCode
              value={profileLink}
              size={220}
              color="#090C12"
              backgroundColor="#FFFFFF"
              ecl="H"
              quietZone={8}
            />
          </View>

          <Text style={[styles.hint, { color: palette.muted }]}>
            Scan to open this LUMO profile
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    backgroundColor: "rgba(0,0,0,0.78)",
  },
  card: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    gap: 16,
    padding: 20,
    borderWidth: 1,
    borderRadius: 24,
  },
  header: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  headingCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  username: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  closeButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  qrPaper: {
    padding: 12,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
  },
  hint: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
  },
});
