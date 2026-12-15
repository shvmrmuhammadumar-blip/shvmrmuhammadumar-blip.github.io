import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export const LUMO_CACHE_TTL_DAYS = 30;
const CACHE_TTL_MS = LUMO_CACHE_TTL_DAYS * 24 * 60 * 60 * 1000;
const LAST_CACHE_CLEAR_KEY = '@lumo/media-cache/last-clear/v1';

let expiryCheck: Promise<boolean> | null = null;
let clearInFlight: Promise<void> | null = null;

export async function getLastMediaCacheClearAt(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_CACHE_CLEAR_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export async function clearLumoMediaCache(): Promise<void> {
  if (Platform.OS === 'web') {
    throw new Error('LUMO image cache clearing is available in the mobile app.');
  }

  if (clearInFlight) return clearInFlight;

  clearInFlight = (async () => {
    const [diskCleared] = await Promise.all([
      Image.clearDiskCache(),
      Image.clearMemoryCache(),
    ]);

    if (!diskCleared) {
      throw new Error('The device could not clear the LUMO image cache. Try again.');
    }

    await AsyncStorage.setItem(LAST_CACHE_CLEAR_KEY, String(Date.now()));
  })();

  try {
    await clearInFlight;
  } finally {
    clearInFlight = null;
  }
}

/**
 * Expo Image's native disk cache does not consistently expire after 30 days
 * on Android. Clear it on the first app run after each 30-day interval.
 */
export async function enforceLumoMediaCacheExpiry(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (expiryCheck) return expiryCheck;

  expiryCheck = (async () => {
    const lastClearedAt = await getLastMediaCacheClearAt();
    const expired =
      lastClearedAt === null || Date.now() - lastClearedAt >= CACHE_TTL_MS;

    if (!expired) return false;

    await clearLumoMediaCache();
    return true;
  })();

  try {
    return await expiryCheck;
  } finally {
    expiryCheck = null;
  }
}

function measureDirectory(directory: Directory, depth = 0): number {
  if (depth > 8) return 0;

  let total = 0;
  try {
    for (const entry of directory.list()) {
      if (entry instanceof File) {
        total += Number.isFinite(entry.size) ? entry.size : 0;
      } else if (entry instanceof Directory) {
        total += measureDirectory(entry, depth + 1);
      }
    }
  } catch {
    // A cache folder may disappear while the operating system is cleaning it.
  }

  return total;
}

export function getLumoCacheDirectorySize(): number | null {
  if (Platform.OS === 'web') return null;
  try {
    return measureDirectory(Paths.cache);
  } catch {
    return null;
  }
}

export function getDeviceStorageSnapshot(): {
  availableBytes: number | null;
  totalBytes: number | null;
} {
  if (Platform.OS === 'web') {
    return { availableBytes: null, totalBytes: null };
  }

  try {
    return {
      availableBytes: Paths.availableDiskSpace,
      totalBytes: Paths.totalDiskSpace,
    };
  } catch {
    return { availableBytes: null, totalBytes: null };
  }
}
