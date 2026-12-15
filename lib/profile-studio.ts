import AsyncStorage from "@react-native-async-storage/async-storage";

export const PROFILE_STUDIO_THEMES = {
  midnight: {
    label: "Midnight",
    cover: "#18232F",
    coverAccent: "#33475B",
    coverText: "#F2F5F7",
    coverMuted: "#AAB8C6",
  },
  sandstone: {
    label: "Sandstone",
    cover: "#30271D",
    coverAccent: "#5B4934",
    coverText: "#F5EEE3",
    coverMuted: "#D1BFA3",
  },
  forest: {
    label: "Forest",
    cover: "#14271F",
    coverAccent: "#294A39",
    coverText: "#ECF6EF",
    coverMuted: "#A7C0AF",
  },
} as const;

export const PROFILE_STUDIO_ACCENTS = {
  silver: { label: "Silver", color: "#B9C7D6" },
  champagne: { label: "Champagne", color: "#DCC39B" },
  sage: { label: "Sage", color: "#AACFAF" },
  rose: { label: "Rose", color: "#D49AA5" },
  graphite: { label: "Graphite", color: "#8797A8" },
} as const;

export const PROFILE_STUDIO_COVERS = [
  { id: "none", label: "Minimal", description: "No cover artwork" },
  { id: "horizon", label: "Horizon", description: "Layered tonal shapes" },
  { id: "monogram", label: "Monogram", description: "A bold personal mark" },
  { id: "grid", label: "Grid", description: "A quiet geometric pattern" },
] as const;

export const PROFILE_STUDIO_RINGS = [
  { id: "none", label: "Off" },
  { id: "soft", label: "Soft ring" },
  { id: "double", label: "Double ring" },
] as const;

export type ProfileStudioThemeId = keyof typeof PROFILE_STUDIO_THEMES;
export type ProfileStudioAccentId = keyof typeof PROFILE_STUDIO_ACCENTS;
export type ProfileStudioCoverId = (typeof PROFILE_STUDIO_COVERS)[number]["id"];
export type ProfileStudioRingId = (typeof PROFILE_STUDIO_RINGS)[number]["id"];

export type ProfileStudioSettings = {
  theme: ProfileStudioThemeId;
  accent: ProfileStudioAccentId;
  cover: ProfileStudioCoverId;
  avatarRing: ProfileStudioRingId;
  pinnedPostIds: string[];
};

export const DEFAULT_PROFILE_STUDIO_SETTINGS: ProfileStudioSettings = {
  theme: "midnight",
  accent: "silver",
  cover: "horizon",
  avatarRing: "soft",
  pinnedPostIds: [],
};

const STORAGE_PREFIX = "@lumo/profile-studio/v1/";

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && values.includes(value as T);
}

export function normalizeProfileStudioSettings(value: unknown): ProfileStudioSettings {
  const source =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};

  const pinnedPostIds = Array.isArray(source.pinnedPostIds)
    ? [...new Set(source.pinnedPostIds.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(0, 3)
    : [];

  return {
    theme: isOneOf(source.theme, Object.keys(PROFILE_STUDIO_THEMES) as ProfileStudioThemeId[])
      ? source.theme
      : DEFAULT_PROFILE_STUDIO_SETTINGS.theme,
    accent: isOneOf(source.accent, Object.keys(PROFILE_STUDIO_ACCENTS) as ProfileStudioAccentId[])
      ? source.accent
      : DEFAULT_PROFILE_STUDIO_SETTINGS.accent,
    cover: isOneOf(source.cover, PROFILE_STUDIO_COVERS.map((item) => item.id))
      ? source.cover
      : DEFAULT_PROFILE_STUDIO_SETTINGS.cover,
    avatarRing: isOneOf(source.avatarRing, PROFILE_STUDIO_RINGS.map((item) => item.id))
      ? source.avatarRing
      : DEFAULT_PROFILE_STUDIO_SETTINGS.avatarRing,
    pinnedPostIds,
  };
}

export async function getProfileStudioSettings(userId: string): Promise<ProfileStudioSettings> {
  if (!userId) return DEFAULT_PROFILE_STUDIO_SETTINGS;

  try {
    const stored = await AsyncStorage.getItem(STORAGE_PREFIX + userId);
    return stored
      ? normalizeProfileStudioSettings(JSON.parse(stored))
      : DEFAULT_PROFILE_STUDIO_SETTINGS;
  } catch {
    return DEFAULT_PROFILE_STUDIO_SETTINGS;
  }
}

export async function saveProfileStudioSettings(
  userId: string,
  settings: ProfileStudioSettings,
): Promise<void> {
  if (!userId) throw new Error("A signed-in account is required.");
  const normalized = normalizeProfileStudioSettings(settings);
  await AsyncStorage.setItem(STORAGE_PREFIX + userId, JSON.stringify(normalized));
}
