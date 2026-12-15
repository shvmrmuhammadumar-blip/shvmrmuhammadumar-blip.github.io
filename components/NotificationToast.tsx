import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Avatar from './Avatar';
import { colors } from '../lib/theme';
import { useThemedStyles } from '../lib/theme-styles';
import { t } from '../lib/localization';
import type { Locale } from '../lib/preferences';

type Props = {
  locale: Locale;
  visible: boolean;
  actorName: string;
  actorAvatar?: string | null;
  action: string;
  onPress: () => void;
  onDismiss: () => void;
};

export default function NotificationToast({
  locale,
  visible,
  actorName,
  actorAvatar,
  action,
  onPress,
  onDismiss,
}: Props) {
  const themed = useThemedStyles(styles);

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={themed.layer}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${actorName} ${action}`}
        style={({ pressed }) => [
          themed.card,
          pressed && { opacity: 0.92, transform: [{ scale: 0.995 }] },
        ]}
      >
        <View style={themed.avatarWrap}>
          <Avatar uri={actorAvatar ?? null} name={actorName} size={42} />
          <View style={themed.activityIcon}>
            <Ionicons name="notifications" size={10} color={colors.bg} />
          </View>
        </View>

        <View style={themed.copy}>
          <Text style={themed.eyebrow}>LUMO · {t(locale, 'Activity')}</Text>
          <Text style={themed.message} numberOfLines={2}>
            <Text style={themed.actor}>{actorName}</Text>
            <Text style={themed.action}> {action}</Text>
          </Text>
          <Text style={themed.hint}>{t(locale, 'Tap to open')}</Text>
        </View>

        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t(locale, 'Dismiss notification')}
          style={themed.close}
        >
          <Ionicons name="close" size={17} color={colors.muted} />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 14 : 52,
    left: 12,
    right: 12,
    zIndex: 1000,
    elevation: 40,
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingLeft: 13,
    paddingRight: 10,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 22,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    position: 'relative',
  },
  activityIcon: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lime,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  eyebrow: {
    color: colors.lime,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.25,
  },
  message: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
  },
  actor: {
    color: colors.text,
    fontWeight: '900',
  },
  action: {
    color: colors.text,
    fontWeight: '500',
  },
  hint: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
  },
  close: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
});
