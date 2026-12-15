import AsyncStorage from '@react-native-async-storage/async-storage';

export type UploadQuality = 'high' | 'balanced' | 'data_saver';

export type MediaSettings = {
  dataSaverEnabled: boolean;
  uploadQuality: UploadQuality;
};

const SETTINGS_KEY = '@lumo/media-settings/v1';

const DEFAULT_SETTINGS: MediaSettings = {
  dataSaverEnabled: false,
  uploadQuality: 'balanced',
};

export async function getMediaSettings(): Promise<MediaSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_SETTINGS;

    const value = parsed as Record<string, unknown>;
    const uploadQuality: UploadQuality =
      value.uploadQuality === 'high' ||
      value.uploadQuality === 'balanced' ||
      value.uploadQuality === 'data_saver'
        ? value.uploadQuality
        : DEFAULT_SETTINGS.uploadQuality;

    return {
      dataSaverEnabled:
        typeof value.dataSaverEnabled === 'boolean'
          ? value.dataSaverEnabled
          : DEFAULT_SETTINGS.dataSaverEnabled,
      uploadQuality,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveMediaSettings(
  patch: Partial<MediaSettings>,
): Promise<MediaSettings> {
  const current = await getMediaSettings();
  const next: MediaSettings = {
    ...current,
    ...patch,
  };
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

/** Shared image-picker quality. The data-saver switch takes precedence. */
export async function getImagePickerQuality(
  fallbackQuality = 0.85,
): Promise<number> {
  const settings = await getMediaSettings();

  if (settings.dataSaverEnabled || settings.uploadQuality === 'data_saver') {
    return Math.min(fallbackQuality, 0.55);
  }

  if (settings.uploadQuality === 'high') {
    return 0.95;
  }

  return Math.min(fallbackQuality, 0.82);
}

export async function getChatPreviewTransform(): Promise<{
  width: number;
  height: number;
  quality: number;
}> {
  const settings = await getMediaSettings();

  return settings.dataSaverEnabled
    ? { width: 360, height: 360, quality: 50 }
    : { width: 640, height: 640, quality: 70 };
}
