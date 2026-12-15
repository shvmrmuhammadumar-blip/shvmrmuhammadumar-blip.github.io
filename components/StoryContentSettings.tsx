import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Avatar from './Avatar';
import { Alert } from '../lib/alert';
import { usePreferences } from '../lib/preferences';
import { t } from '../lib/localization';
import { supabase } from '../lib/supabase';

type StoryPreferences = {
  audience: 'everyone' | 'followers' | 'close_friends';
  replies: 'everyone' | 'followers' | 'nobody';
  reactions: 'everyone' | 'followers' | 'nobody';
  archive_enabled: boolean;
};

type ContentPreferences = {
  recommendations_enabled: boolean;
  sensitive_content_mode: 'show' | 'blur' | 'hide';
};

type Person = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
};

const DEFAULT_STORY_PREFERENCES: StoryPreferences = {
  audience: 'everyone',
  replies: 'everyone',
  reactions: 'everyone',
  archive_enabled: true,
};

const DEFAULT_CONTENT_PREFERENCES: ContentPreferences = {
  recommendations_enabled: true,
  sensitive_content_mode: 'blur',
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.';
}

export default function StoryContentSettings({
  userId,
  onOpenArchive,
}: {
  userId: string;
  onOpenArchive: () => void;
}) {
  const { palette, locale } = usePreferences();
  const [storyPreferences, setStoryPreferences] = useState(DEFAULT_STORY_PREFERENCES);
  const [contentPreferences, setContentPreferences] = useState(DEFAULT_CONTENT_PREFERENCES);
  const [followers, setFollowers] = useState<Person[]>([]);
  const [closeFriends, setCloseFriends] = useState<Set<string>>(new Set());
  const [hiddenViewers, setHiddenViewers] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [storyResult, contentResult, followResult, closeResult, hiddenResult] = await Promise.all([
          (supabase as any).from('story_preferences')
            .select('audience, replies, reactions, archive_enabled')
            .eq('user_id', userId).maybeSingle(),
          (supabase as any).from('content_preferences')
            .select('recommendations_enabled, sensitive_content_mode')
            .eq('user_id', userId).maybeSingle(),
          supabase.from('follows').select('follower_id').eq('following_id', userId).limit(2000),
          (supabase as any).from('story_close_friends').select('friend_id').eq('owner_id', userId),
          (supabase as any).from('story_hidden_viewers').select('hidden_user_id').eq('owner_id', userId),
        ]);

        if (storyResult.error) throw storyResult.error;
        if (contentResult.error) throw contentResult.error;
        if (followResult.error) throw followResult.error;
        if (closeResult.error) throw closeResult.error;
        if (hiddenResult.error) throw hiddenResult.error;

        const followerIds = [...new Set((followResult.data ?? []).map((row: { follower_id: string }) => row.follower_id))];
        let people: Person[] = [];
        if (followerIds.length) {
          const { data, error } = await supabase.from('profiles')
            .select('id, username, full_name, avatar_url')
            .in('id', followerIds)
            .order('username', { ascending: true });
          if (error) throw error;
          people = (data ?? []) as Person[];
        }

        if (!active) return;
        setStoryPreferences({
          audience: storyResult.data?.audience ?? 'everyone',
          replies: storyResult.data?.replies ?? 'everyone',
          reactions: storyResult.data?.reactions ?? 'everyone',
          archive_enabled: storyResult.data?.archive_enabled ?? true,
        });
        setContentPreferences({
          recommendations_enabled: contentResult.data?.recommendations_enabled ?? true,
          sensitive_content_mode: contentResult.data?.sensitive_content_mode ?? 'blur',
        });
        setFollowers(people);
        setCloseFriends(new Set((closeResult.data ?? []).map((row: { friend_id: string }) => row.friend_id)));
        setHiddenViewers(new Set((hiddenResult.data ?? []).map((row: { hidden_user_id: string }) => row.hidden_user_id)));
      } catch (error) {
        if (active) Alert.alert('Could not load story settings', messageOf(error));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [userId]);

  const saveStoryPreference = async <K extends keyof StoryPreferences,>(key: K, value: StoryPreferences[K]) => {
    const previous = storyPreferences;
    const next = { ...previous, [key]: value };
    setStoryPreferences(next);
    setSaving(String(key));
    try {
      const { error } = await (supabase as any).from('story_preferences')
        .upsert({ user_id: userId, ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (error) throw error;
    } catch (error) {
      setStoryPreferences(previous);
      Alert.alert('Could not save story settings', messageOf(error));
    } finally {
      setSaving(null);
    }
  };

  const saveContentPreference = async <K extends keyof ContentPreferences,>(key: K, value: ContentPreferences[K]) => {
    const previous = contentPreferences;
    const next = { ...previous, [key]: value };
    setContentPreferences(next);
    setSaving(String(key));
    try {
      const { error } = await (supabase as any).from('content_preferences')
        .upsert({ user_id: userId, ...next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
      if (error) throw error;
    } catch (error) {
      setContentPreferences(previous);
      Alert.alert('Could not save content settings', messageOf(error));
    } finally {
      setSaving(null);
    }
  };

  const togglePerson = async (kind: 'close' | 'hidden', personId: string) => {
    if (saving) return;
    const current = kind === 'close' ? closeFriends : hiddenViewers;
    const wasSelected = current.has(personId);
    const next = new Set(current);
    if (wasSelected) next.delete(personId);
    else next.add(personId);
    if (kind === 'close') setCloseFriends(next);
    else setHiddenViewers(next);
    setSaving(kind + personId);

    try {
      const table = kind === 'close' ? 'story_close_friends' : 'story_hidden_viewers';
      const memberColumn = kind === 'close' ? 'friend_id' : 'hidden_user_id';
      if (wasSelected) {
        const { error } = await (supabase as any).from(table)
          .delete().eq('owner_id', userId).eq(memberColumn, personId);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any).from(table)
          .insert({ owner_id: userId, [memberColumn]: personId });
        if (error) throw error;
      }
    } catch (error) {
      if (kind === 'close') setCloseFriends(current);
      else setHiddenViewers(current);
      Alert.alert('Could not update people list', messageOf(error));
    } finally {
      setSaving(null);
    }
  };

  const filteredFollowers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return followers;
    return followers.filter((person) =>
      person.username.toLowerCase().includes(term) ||
      (person.full_name ?? '').toLowerCase().includes(term),
    );
  }, [followers, search]);

  if (loading) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <ActivityIndicator color={palette.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <PreferenceCard title="Story privacy" icon="shield-checkmark-outline" palette={palette}>
        <ChoiceGroup
          title="Story audience"
          description="Choose who can see stories you post. Hidden viewers are excluded as well."
          value={storyPreferences.audience}
          options={[
            { value: 'everyone', label: 'Everyone' },
            { value: 'followers', label: 'Followers' },
            { value: 'close_friends', label: 'Close Circle' },
          ]}
          disabled={!!saving}
          palette={palette}
          onChange={(value) => void saveStoryPreference('audience', value as StoryPreferences['audience'])}
        />

        <MemberList
          title="Close Circle"
          description="People in this circle can see stories when Close Circle is selected."
          people={filteredFollowers}
          selected={closeFriends}
          emptyText="Followers will appear here when people follow you."
          disabled={!!saving}
          palette={palette}
          onToggle={(id) => void togglePerson('close', id)}
        />

        <View style={styles.searchWrap}>
          <Ionicons name="search-outline" size={16} color={palette.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search followers"
            placeholderTextColor={palette.muted}
            autoCapitalize="none"
            style={[styles.searchInput, { color: palette.text }]}
          />
          {!!search && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={palette.muted} />
            </Pressable>
          )}
        </View>

        <MemberList
          title="Hide story from"
          description="Selected people will not see your active stories, even when your audience is Everyone."
          people={filteredFollowers}
          selected={hiddenViewers}
          emptyText="Followers will appear here when people follow you."
          disabled={!!saving}
          palette={palette}
          onToggle={(id) => void togglePerson('hidden', id)}
        />
      </PreferenceCard>

      <PreferenceCard title="Story interactions" icon="chatbubbles-outline" palette={palette}>
        <ChoiceGroup
          title="Who can reply"
          description="Allow viewers to send a private reply to your story."
          value={storyPreferences.replies}
          options={[
            { value: 'everyone', label: 'Everyone' },
            { value: 'followers', label: 'Followers' },
            { value: 'nobody', label: 'Off' },
          ]}
          disabled={!!saving}
          palette={palette}
          onChange={(value) => void saveStoryPreference('replies', value as StoryPreferences['replies'])}
        />
        <ChoiceGroup
          title="Who can react"
          description="Control who can send an emoji reaction to your story."
          value={storyPreferences.reactions}
          options={[
            { value: 'everyone', label: 'Everyone' },
            { value: 'followers', label: 'Followers' },
            { value: 'nobody', label: 'Off' },
          ]}
          disabled={!!saving}
          palette={palette}
          onChange={(value) => void saveStoryPreference('reactions', value as StoryPreferences['reactions'])}
        />
      </PreferenceCard>

      <PreferenceCard title="Story archive" icon="archive-outline" palette={palette}>
        <ToggleRow
          title="Save stories to archive"
          description="Only you can see your stories after their 24-hour public lifetime."
          value={storyPreferences.archive_enabled}
          disabled={!!saving}
          palette={palette}
          onChange={(value) => void saveStoryPreference('archive_enabled', value)}
        />
        <Pressable
          onPress={onOpenArchive}
          disabled={!storyPreferences.archive_enabled}
          style={[
            styles.archiveButton,
            { backgroundColor: palette.surfaceRaised, borderColor: palette.border, opacity: storyPreferences.archive_enabled ? 1 : 0.45 },
          ]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !storyPreferences.archive_enabled }}
        >
          <View style={styles.archiveButtonCopy}>
            <Text style={[styles.archiveButtonTitle, { color: palette.text }]}>View story archive</Text>
            <Text style={[styles.archiveButtonDescription, { color: palette.muted }]}>Your expired stories, visible only to you</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={palette.muted} />
        </Pressable>
      </PreferenceCard>

      <PreferenceCard title="Feed recommendations" icon="sparkles-outline" palette={palette}>
        <ToggleRow
          title="Personalized recommendations"
          description="When disabled, For you shows only your posts and people you follow."
          value={contentPreferences.recommendations_enabled}
          disabled={!!saving}
          palette={palette}
          onChange={(value) => void saveContentPreference('recommendations_enabled', value)}
        />
        <ChoiceGroup
          title="Sensitive content"
          description="Posts marked as sensitive are shown according to this preference."
          value={contentPreferences.sensitive_content_mode}
          options={[
            { value: 'show', label: 'Show' },
            { value: 'blur', label: 'Blur' },
            { value: 'hide', label: 'Hide' },
          ]}
          disabled={!!saving}
          palette={palette}
          onChange={(value) => void saveContentPreference('sensitive_content_mode', value as ContentPreferences['sensitive_content_mode'])}
        />
      </PreferenceCard>

      {saving ? (
        <View style={styles.saving}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={[styles.savingText, { color: palette.muted }]}>Saving changes…</Text>
        </View>
      ) : null}
    </View>
  );
}

function PreferenceCard({ title, icon, palette, children }: {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  palette: any;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <View style={[styles.cardHeader, { borderBottomColor: palette.border }]}>
        <View style={[styles.cardIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
          <Ionicons name={icon} size={18} color={palette.accent} />
        </View>
        <Text style={[styles.cardTitle, { color: palette.text }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function ChoiceGroup({ title, description, value, options, disabled, palette, onChange }: {
  title: string;
  description: string;
  value: string;
  options: { value: string; label: string }[];
  disabled: boolean;
  palette: any;
  onChange: (value: string) => void;
}) {
  return (
    <View style={[styles.choiceGroup, { borderBottomColor: palette.border }]}>
      <Text style={[styles.controlTitle, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.description, { color: palette.muted }]}>{description}</Text>
      <View style={styles.pills}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(option.value)}
              disabled={disabled || selected}
              style={[
                styles.pill,
                {
                  borderColor: selected ? palette.accent : palette.border,
                  backgroundColor: selected ? palette.accent : palette.surfaceRaised,
                  opacity: disabled && !selected ? 0.55 : 1,
                },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: disabled || selected }}
            >
              <Text style={[styles.pillText, { color: selected ? palette.bg : palette.muted }]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ToggleRow({ title, description, value, disabled, palette, onChange }: {
  title: string;
  description: string;
  value: boolean;
  disabled: boolean;
  palette: any;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={[styles.toggleRow, { borderBottomColor: palette.border }]}>
      <View style={styles.toggleCopy}>
        <Text style={[styles.controlTitle, { color: palette.text }]}>{title}</Text>
        <Text style={[styles.description, { color: palette.muted }]}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: palette.border, true: palette.accent }}
        thumbColor={palette.bg}
        ios_backgroundColor={palette.border}
      />
    </View>
  );
}

function MemberList({ title, description, people, selected, emptyText, disabled, palette, onToggle }: {
  title: string;
  description: string;
  people: Person[];
  selected: Set<string>;
  emptyText: string;
  disabled: boolean;
  palette: any;
  onToggle: (id: string) => void;
}) {
  return (
    <View style={styles.memberGroup}>
      <Text style={[styles.controlTitle, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.description, { color: palette.muted }]}>{description}</Text>
      {people.length === 0 ? (
        <Text style={[styles.emptyMembers, { color: palette.muted }]}>{emptyText}</Text>
      ) : (
        <View style={styles.memberList}>
          {people.map((person) => {
            const active = selected.has(person.id);
            return (
              <Pressable
                key={person.id}
                onPress={() => onToggle(person.id)}
                disabled={disabled}
                style={[styles.memberRow, { borderBottomColor: palette.border, opacity: disabled ? 0.6 : 1 }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active, disabled }}
              >
                <Avatar uri={person.avatar_url} name={person.username} size={34} />
                <View style={styles.memberCopy}>
                  <Text style={[styles.memberName, { color: palette.text }]} numberOfLines={1}>{person.full_name || person.username}</Text>
                  <Text style={[styles.memberUsername, { color: palette.muted }]} numberOfLines={1}>@{person.username}</Text>
                </View>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={21}
                  color={active ? palette.accent : palette.muted}
                />
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', minWidth: 0, gap: 12 },
  loading: { width: '100%', minHeight: 180, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  card: { width: '100%', minWidth: 0, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 12, marginBottom: 2, borderBottomWidth: 1 },
  cardIcon: { width: 36, height: 36, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '900', letterSpacing: 0.1 },
  choiceGroup: { paddingVertical: 13, gap: 6, borderBottomWidth: 1 },
  controlTitle: { fontSize: 12, fontWeight: '800' },
  description: { fontSize: 10, lineHeight: 15 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 5 },
  pill: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  pillText: { fontSize: 10, fontWeight: '800' },
  toggleRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
  toggleCopy: { flex: 1, minWidth: 0, gap: 4 },
  archiveButton: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginVertical: 12, paddingHorizontal: 12, borderRadius: 13, borderWidth: 1 },
  archiveButtonCopy: { flex: 1, minWidth: 0, gap: 3 },
  archiveButtonTitle: { fontSize: 12, fontWeight: '800' },
  archiveButtonDescription: { fontSize: 10, lineHeight: 14 },
  memberGroup: { paddingVertical: 13, gap: 6 },
  searchWrap: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: 'transparent', borderRadius: 10, backgroundColor: 'rgba(128,128,128,0.10)' },
  searchInput: { flex: 1, minWidth: 0, minHeight: 38, fontSize: 12 },
  memberList: { marginTop: 4 },
  memberRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  memberCopy: { flex: 1, minWidth: 0, gap: 3 },
  memberName: { fontSize: 11, fontWeight: '800' },
  memberUsername: { fontSize: 10 },
  emptyMembers: { fontSize: 10, lineHeight: 15, paddingVertical: 8 },
  saving: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  savingText: { fontSize: 10, fontWeight: '700' },
});
