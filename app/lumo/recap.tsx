import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { LumoModulePage, LumoPanel } from '../../components/LumoModulePage';
import { getUserFacingError } from '../../lib/user-facing-error';
import { useAuth } from '../../lib/auth';
import { usePreferences } from '../../lib/preferences';
import { t } from '../../lib/localization';
import { supabase } from '../../lib/supabase';
import {
  buildLumoWeeklyRecap,
  type LumoActivityEvent,
  type LumoActivitySession,
  type LumoWeeklyRecap,
} from '../../lib/lumo-recap';

function getWeekRange(now = new Date()) {
  const end = new Date(now);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  return { start, end };
}

function formatDuration(milliseconds: number) {
  const totalMinutes = Math.floor(milliseconds / 60_000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

function formatDay(dateKey: string, locale: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '');
}

function formatFullDate(dateKey: string, locale: string) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

const LOCALE_TAGS = { uz: 'uz-UZ', en: 'en-US', ru: 'ru-RU' } as const;

export default function LumoRecapScreen() {
  const { session } = useAuth();
  const { palette, locale } = usePreferences();
  const userId = session?.user?.id ?? null;
  const [recap, setRecap] = useState<LumoWeeklyRecap | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState('');
  const localeTag = LOCALE_TAGS[locale] ?? 'en-US';

  const loadRecap = useCallback(async (refresh = false) => {
    if (!userId) {
      setRecap(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    setErrorText('');
    if (refresh) setRefreshing(true);
    else setLoading(true);

    try {
      const { start, end } = getWeekRange();
      const startIso = start.toISOString();
      const endIso = end.toISOString();
      const activityRows: LumoActivityEvent[] = [];
      const pageSize = 500;
      const maxPages = 10;

      for (let page = 0; page < maxPages; page += 1) {
        const from = page * pageSize;
        const { data, error } = await supabase
          .from('user_activity_events')
          .select('event_type,occurred_at,metadata')
          .eq('user_id', userId)
          .gte('occurred_at', startIso)
          .lte('occurred_at', endIso)
          .order('occurred_at', { ascending: true })
          .range(from, from + pageSize - 1);

        if (error) throw error;
        const rows = (data ?? []) as LumoActivityEvent[];
        activityRows.push(...rows);
        if (rows.length < pageSize) break;
      }

      const { data: sessionRows, error: sessionError } = await supabase
        .from('user_activity_sessions')
        .select('duration_ms,started_at')
        .eq('user_id', userId)
        .gte('last_seen_at', startIso)
        .lte('started_at', endIso);

      if (sessionError) throw sessionError;
      const sessions = (sessionRows ?? []) as LumoActivitySession[];
      setRecap(buildLumoWeeklyRecap(activityRows, sessions, start, end));
    } catch (error) {
      setErrorText(getUserFacingError(error, {
        context: 'load',
        fallback: t(locale, 'Could not load your recap. Please try again.'),
        operation: 'load weekly activity recap',
      }));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [locale, userId]);

  useFocusEffect(useCallback(() => {
    void loadRecap();
  }, [loadRecap]));

  const maxDailyEvents = Math.max(1, ...(recap?.daily.map((day) => day.events) ?? [0]));
  const mostActiveLabel = recap?.mostActiveDate
    ? formatFullDate(recap.mostActiveDate, localeTag)
    : '—';

  const metrics = recap ? [
    {
      key: 'shared',
      value: String(recap.shared),
      label: t(locale, 'Shared'),
      detail: t(locale, 'Posts and stories'),
      icon: 'paper-plane-outline' as const,
    },
    {
      key: 'interactions',
      value: String(recap.interactions),
      label: t(locale, 'Interactions'),
      detail: t(locale, 'Likes, comments and saves'),
      icon: 'heart-outline' as const,
    },
    {
      key: 'messages',
      value: String(recap.messages),
      label: t(locale, 'Messages'),
      detail: t(locale, 'Sent messages and forwards'),
      icon: 'chatbubble-ellipses-outline' as const,
    },
    {
      key: 'views',
      value: String(recap.views),
      label: t(locale, 'Views'),
      detail: t(locale, 'Posts, reels and stories'),
      icon: 'eye-outline' as const,
    },
  ] : [];

  return (
    <LumoModulePage
      eyebrow="LUMO / PERSONAL"
      title={t(locale, 'LUMO Recap')}
      description={t(locale, 'Your weekly activity at a glance.')}
      iconName="pulse-outline"
    >
      <View style={styles.topRow}>
        <View style={styles.weekLabel}>
          <Text style={[styles.eyebrow, { color: palette.muted }]}>{t(locale, 'Last 7 days').toUpperCase()}</Text>
          <Text style={[styles.weekTitle, { color: palette.text }]}>{t(locale, 'This week')}</Text>
        </View>
        <Pressable
          onPress={() => void loadRecap(true)}
          disabled={loading || refreshing}
          accessibilityRole="button"
          accessibilityLabel={t(locale, 'Refresh')}
          style={({ pressed }) => [
            styles.refreshButton,
            { backgroundColor: palette.surface, borderColor: palette.border },
            pressed && styles.pressed,
            (loading || refreshing) && styles.disabled,
          ]}
        >
          {refreshing ? (
            <ActivityIndicator size="small" color={palette.accentStrong} />
          ) : (
            <Ionicons name="refresh-outline" size={17} color={palette.text} />
          )}
          <Text style={[styles.refreshText, { color: palette.text }]}>{t(locale, 'Refresh')}</Text>
        </Pressable>
      </View>

      {errorText ? (
        <LumoPanel style={[styles.errorPanel, { borderColor: palette.danger }]}>
          <Ionicons name="alert-circle-outline" size={20} color={palette.danger} />
          <Text style={[styles.errorText, { color: palette.text }]}>{errorText}</Text>
          <Pressable onPress={() => void loadRecap(true)} style={styles.retryButton}>
            <Text style={[styles.retryText, { color: palette.accentStrong }]}>{t(locale, 'Refresh')}</Text>
          </Pressable>
        </LumoPanel>
      ) : null}

      {loading && !recap ? (
        <LumoPanel style={styles.loadingPanel}>
          <ActivityIndicator color={palette.accentStrong} />
          <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'Loading your recap…')}</Text>
        </LumoPanel>
      ) : null}

      {recap && !loading ? (
        <>
          <View style={styles.metricGrid}>
            {metrics.map((metric) => (
              <LumoPanel key={metric.key} style={[styles.metricCard, { borderColor: palette.border }]}>
                <View style={styles.metricTop}>
                  <View style={[styles.metricIcon, { backgroundColor: palette.surfaceRaised }]}>
                    <Ionicons name={metric.icon} size={17} color={palette.accentStrong} />
                  </View>
                  <Text style={[styles.metricValue, { color: palette.text }]}>{metric.value}</Text>
                </View>
                <Text style={[styles.metricLabel, { color: palette.text }]}>{metric.label}</Text>
                <Text style={[styles.metricDetail, { color: palette.muted }]}>{metric.detail}</Text>
              </LumoPanel>
            ))}
          </View>

          <View style={styles.secondaryGrid}>
            <LumoPanel style={styles.secondaryCard}>
              <View style={[styles.metricIcon, { backgroundColor: palette.surfaceRaised }]}>
                <Ionicons name="time-outline" size={17} color={palette.accentStrong} />
              </View>
              <Text style={[styles.secondaryValue, { color: palette.text }]}>{formatDuration(recap.timeOnLumoMs)}</Text>
              <Text style={[styles.secondaryLabel, { color: palette.muted }]}>{t(locale, 'Time on LUMO')}</Text>
              <Text style={[styles.metricDetail, { color: palette.muted }]}>{t(locale, 'Tracked foreground time')}</Text>
            </LumoPanel>
            <LumoPanel style={styles.secondaryCard}>
              <View style={[styles.metricIcon, { backgroundColor: palette.surfaceRaised }]}>
                <Ionicons name="calendar-outline" size={17} color={palette.accentStrong} />
              </View>
              <Text style={[styles.secondaryValue, { color: palette.text }]}>{recap.activeDays}/7</Text>
              <Text style={[styles.secondaryLabel, { color: palette.muted }]}>{t(locale, 'Active days')}</Text>
              <Text style={[styles.metricDetail, { color: palette.muted }]} numberOfLines={2}>{mostActiveLabel === '—' ? t(locale, 'No activity recorded yet') : `${t(locale, 'Most active day')}: ${mostActiveLabel}`}</Text>
            </LumoPanel>
          </View>

          <LumoPanel style={styles.chartPanel}>
            <View style={styles.chartHeading}>
              <View style={styles.chartHeadingCopy}>
                <Text style={[styles.chartTitle, { color: palette.text }]}>{t(locale, 'Activity by day')}</Text>
                <Text style={[styles.metricDetail, { color: palette.muted }]}>{recap.totalEvents.toLocaleString(localeTag)} {t(locale, 'activity events')}</Text>
              </View>
              <Ionicons name="stats-chart-outline" size={19} color={palette.muted} />
            </View>
            <View style={styles.chartBars}>
              {recap.daily.map((day) => {
                const height = day.events === 0 ? 4 : Math.max(8, (day.events / maxDailyEvents) * 84);
                const selected = day.date === recap.mostActiveDate;
                return (
                  <View key={day.date} style={styles.chartColumn}>
                    <Text style={[styles.barValue, { color: palette.muted }]}>{day.events || ''}</Text>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.bar,
                          {
                            height,
                            backgroundColor: selected ? palette.accentStrong : palette.accent,
                            opacity: day.events ? 1 : 0.35,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.dayLabel, { color: selected ? palette.text : palette.muted }]}>{formatDay(day.date, localeTag)}</Text>
                  </View>
                );
              })}
            </View>
            {recap.totalEvents === 0 ? (
              <View style={styles.emptyState}>
                <Text style={[styles.emptyTitle, { color: palette.text }]}>{t(locale, 'Your week is just getting started')}</Text>
                <Text style={[styles.mutedText, { color: palette.muted }]}>{t(locale, 'As you use LUMO, your activity summary will appear here.')}</Text>
              </View>
            ) : null}
          </LumoPanel>

          <View style={styles.privacyNote}>
            <Ionicons name="lock-closed-outline" size={14} color={palette.muted} />
            <Text style={[styles.privacyText, { color: palette.muted }]}>{t(locale, 'Activity recap is private to your account.')}</Text>
          </View>
        </>
      ) : null}
    </LumoModulePage>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  weekLabel: { flex: 1, minWidth: 0, gap: 4 },
  eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  weekTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  refreshButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 11,
    borderRadius: 11,
    borderWidth: 1,
  },
  refreshText: { fontSize: 11, fontWeight: '800' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.55 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricCard: { flexBasis: '46%', flexGrow: 1, minWidth: 132, padding: 13, gap: 5 },
  metricTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 3 },
  metricIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  metricValue: { fontSize: 25, fontWeight: '900', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  metricLabel: { fontSize: 12, fontWeight: '800' },
  metricDetail: { fontSize: 10, lineHeight: 15 },
  secondaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  secondaryCard: { flexBasis: '46%', flexGrow: 1, minWidth: 132, padding: 14, gap: 6 },
  secondaryValue: { fontSize: 22, fontWeight: '900', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  secondaryLabel: { fontSize: 12, fontWeight: '800' },
  chartPanel: { padding: 16, gap: 14 },
  chartHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  chartHeadingCopy: { flex: 1, gap: 3 },
  chartTitle: { fontSize: 15, fontWeight: '900', letterSpacing: -0.25 },
  chartBars: { minHeight: 128, flexDirection: 'row', alignItems: 'stretch', gap: 6, paddingTop: 7 },
  chartColumn: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  barValue: { height: 12, fontSize: 9, fontWeight: '700', fontVariant: ['tabular-nums'] },
  barTrack: { width: '100%', height: 86, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '55%', maxWidth: 22, minWidth: 7, borderRadius: 6 },
  dayLabel: { fontSize: 9, fontWeight: '700' },
  emptyState: { gap: 5, paddingTop: 2 },
  emptyTitle: { fontSize: 13, fontWeight: '800' },
  mutedText: { fontSize: 11, lineHeight: 17 },
  privacyNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 4 },
  privacyText: { fontSize: 10, lineHeight: 15, textAlign: 'center' },
  loadingPanel: { minHeight: 130, alignItems: 'center', justifyContent: 'center', gap: 10 },
  errorPanel: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9, padding: 13 },
  errorText: { flex: 1, minWidth: 160, fontSize: 12, lineHeight: 18 },
  retryButton: { paddingHorizontal: 10, paddingVertical: 7 },
  retryText: { fontSize: 11, fontWeight: '800' },
});
