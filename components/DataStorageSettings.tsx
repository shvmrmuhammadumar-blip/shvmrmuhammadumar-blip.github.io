import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Alert } from '../lib/alert';
import { usePreferences, type Locale } from '../lib/preferences';
import { getMediaSettings, saveMediaSettings, type MediaSettings, type UploadQuality } from '../lib/media-settings';
import {
  clearLumoMediaCache,
  getDeviceStorageSnapshot,
  getLastMediaCacheClearAt,
  getLumoCacheDirectorySize,
  LUMO_CACHE_TTL_DAYS,
} from '../lib/media-cache';
import { supabase } from '../lib/supabase';

type Props = {
  userId: string;
};

type Copy = {
  eyebrow: string;
  heroTitle: string;
  heroBody: string;
  deviceStorage: string;
  available: string;
  appCache: string;
  cacheEstimate: string;
  autoCleanup: string;
  autoCleanupBody: string;
  lastCleared: string;
  never: string;
  clearCache: string;
  clearing: string;
  cacheConfirmTitle: string;
  cacheConfirmBody: string;
  cancel: string;
  clear: string;
  cacheCleared: string;
  cacheError: string;
  dataSaver: string;
  dataSaverBody: string;
  uploadQuality: string;
  uploadQualityBody: string;
  high: string;
  balanced: string;
  low: string;
  saved: string;
  exportTitle: string;
  exportBody: string;
  exportButton: string;
  exporting: string;
  exportReady: string;
  exportError: string;
  exportTooLarge: string;
  accountTitle: string;
  accountBody: string;
  deactivate: string;
  deleteAccount: string;
  requestConfirm: string;
  requestBody: string;
  requestSent: string;
  requestError: string;
  reviewNote: string;
  cachePlatformNote: string;
  webCacheNote: string;
  mobileOnly: string;
};

const COPY: Record<Locale, Copy> = {
  uz: {
    eyebrow: 'QURILMA VA MA’LUMOTLAR',
    heroTitle: 'Xotira sizning nazoratingizda',
    heroBody: 'LUMO vaqtinchalik media keshini boshqaradi. Postlar, chatlar va serverdagi asl fayllar bu amallardan ta’sirlanmaydi.',
    deviceStorage: 'QURILMA XOTIRASI',
    available: 'bo‘sh',
    appCache: 'Ilova keshi papkasi (taxminiy)',
    cacheEstimate: 'Ilova keshi papkasining taxminiy hajmi',
    autoCleanup: '30 kunlik avtomatik tozalash',
    autoCleanupBody: 'Ilova ochilganda 30 kunlik muddat tugagan bo‘lsa, LUMO rasm keshini avtomatik tozalaydi.',
    lastCleared: 'Oxirgi tozalash',
    never: 'Hali tozalanmagan',
    clearCache: 'Keshni hozir tozalash',
    clearing: 'Tozalanmoqda…',
    cacheConfirmTitle: 'Kesh tozalansinmi?',
    cacheConfirmBody: 'Faqat vaqtinchalik rasm keshi o‘chadi. Postlar, chatlar va yuklab olingan asl fayllar saqlanadi.',
    cancel: 'Bekor qilish',
    clear: 'Tozalash',
    cacheCleared: 'LUMO rasm keshi tozalandi.',
    cacheError: 'Keshni tozalab bo‘lmadi.',
    dataSaver: 'Data Saver',
    dataSaverBody: 'Yoqilganda qo‘llab-quvvatlanadigan chat rasm oldindan ko‘rishlari kichrayadi va tanlangan rasmlar pastroq sifatda yuklanadi.',
    uploadQuality: 'Rasm yuklash sifati',
    uploadQualityBody: 'Yangi yuklanadigan rasmlarga ta’sir qiladi. Oldin joylangan media o‘zgarmaydi.',
    high: 'Yuqori',
    balanced: 'Muvozanatli',
    low: 'Tejamkor',
    saved: 'Sozlama saqlandi',
    exportTitle: 'Ma’lumotlaringizni eksport qilish',
    exportBody: 'Profil, postlar, hikoyalar, izohlar, reaksiyalar, obunalar va siz ko‘ra oladigan chat xabarlari JSON ko‘rinishida tayyorlanadi. Media fayllarining o‘zi emas, ularning manzillari kiritiladi.',
    exportButton: 'Ma’lumotlarni eksport qilish',
    exporting: 'Tayyorlanmoqda…',
    exportReady: 'Eksport tayyor. JSON ma’lumotlarini ulashish oynasidan saqlashingiz mumkin.',
    exportError: 'Ma’lumotlarni eksport qilib bo‘lmadi.',
    exportTooLarge: 'Eksport juda katta. To‘liq arxiv uchun Help & Legal orqali alohida eksport so‘rovi yuboring.',
    accountTitle: 'Hisobni boshqarish',
    accountBody: 'Hisobni vaqtincha o‘chirish yoki butunlay o‘chirish so‘rovi qo‘llab-quvvatlash jamoasi tomonidan shaxsingiz tasdiqlangandan keyin ko‘rib chiqiladi.',
    deactivate: 'Vaqtincha o‘chirishni so‘rash',
    deleteAccount: 'Hisobni butunlay o‘chirishni so‘rash',
    requestConfirm: 'So‘rov yuborilsinmi?',
    requestBody: 'Bu hozir hisobingizni o‘chirmaydi. So‘rov LUMO support’iga yuboriladi va tekshiruvdan keyin ko‘rib chiqiladi.',
    requestSent: 'So‘rov LUMO support’iga yuborildi. Holatini Help & Legal bo‘limidan kuzatishingiz mumkin.',
    requestError: 'So‘rovni yuborib bo‘lmadi.',
    reviewNote: 'Xavfsizlik uchun hisob darhol o‘chirilmaydi. Support jamoasi so‘rovni tekshiradi.',
    cachePlatformNote: 'Hajm ilovaning umumiy kesh papkasidan taxminan hisoblanadi. Tozalash tugmasi faqat rasm keshini o‘chiradi; boshqa vaqtinchalik fayllar qolishi mumkin.',
    webCacheNote: 'Brauzer keshi brauzer tomonidan boshqariladi. Kesh boshqaruvi LUMO mobil ilovasida mavjud.',
    mobileOnly: 'Faqat mobil ilovada',
  },
  en: {
    eyebrow: 'DEVICE & DATA',
    heroTitle: 'Your storage, under control',
    heroBody: 'LUMO manages temporary media cache. These actions do not remove posts, chats, or original files stored on the server.',
    deviceStorage: 'DEVICE STORAGE',
    available: 'available',
    appCache: 'App cache directory (estimated)',
    cacheEstimate: 'Estimated size of the app cache directory',
    autoCleanup: 'Automatic 30-day cleanup',
    autoCleanupBody: 'When the app opens after the 30-day period, LUMO automatically clears its image cache.',
    lastCleared: 'Last cleared',
    never: 'Not cleared yet',
    clearCache: 'Clear cache now',
    clearing: 'Clearing…',
    cacheConfirmTitle: 'Clear cached images?',
    cacheConfirmBody: 'Only temporary image cache is removed. Posts, chats, and original downloaded files remain.',
    cancel: 'Cancel',
    clear: 'Clear',
    cacheCleared: 'LUMO image cache was cleared.',
    cacheError: 'Could not clear the cache.',
    dataSaver: 'Data Saver',
    dataSaverBody: 'When enabled, supported chat image previews use smaller sizes and selected images are uploaded at lower quality.',
    uploadQuality: 'Image upload quality',
    uploadQualityBody: 'Applies to new image uploads. Existing media is not changed.',
    high: 'High',
    balanced: 'Balanced',
    low: 'Saver',
    saved: 'Preference saved',
    exportTitle: 'Export your data',
    exportBody: 'Your profile, posts, stories, comments, reactions, follows, and chat messages you can access are prepared as JSON. Media files themselves are not included; their references are.',
    exportButton: 'Export account data',
    exporting: 'Preparing…',
    exportReady: 'Your export is ready. Save the JSON data from the share sheet.',
    exportError: 'Could not export your data.',
    exportTooLarge: 'The export is too large to share in one message. Request a full archive separately through Help & Legal.',
    accountTitle: 'Account controls',
    accountBody: 'Requests to temporarily deactivate or permanently delete your account are reviewed by LUMO Support after identity verification.',
    deactivate: 'Request temporary deactivation',
    deleteAccount: 'Request permanent deletion',
    requestConfirm: 'Send this request?',
    requestBody: 'This will not delete your account now. The request is sent to LUMO Support for review after verification.',
    requestSent: 'Your request was sent to LUMO Support. Track it in Help & Legal.',
    requestError: 'Could not send the request.',
    reviewNote: 'For safety, your account is not deleted immediately. Support will review the request.',
    cachePlatformNote: 'The size is estimated from the app cache directory. The Clear button removes the image cache only; other temporary app files may remain.',
    webCacheNote: 'Browser cache is managed by the browser. Cache management is available in the LUMO mobile app.',
    mobileOnly: 'Mobile app only',
  },
  ru: {
    eyebrow: 'УСТРОЙСТВО И ДАННЫЕ',
    heroTitle: 'Память под вашим контролем',
    heroBody: 'LUMO управляет временным медиакэшем. Эти действия не удаляют публикации, чаты и исходные файлы на сервере.',
    deviceStorage: 'ПАМЯТЬ УСТРОЙСТВА',
    available: 'свободно',
    appCache: 'Папка кэша приложения (оценка)',
    cacheEstimate: 'Примерный размер папки кэша приложения',
    autoCleanup: 'Автоочистка каждые 30 дней',
    autoCleanupBody: 'При открытии приложения после истечения 30 дней LUMO автоматически очищает кэш изображений.',
    lastCleared: 'Последняя очистка',
    never: 'Ещё не очищался',
    clearCache: 'Очистить кэш сейчас',
    clearing: 'Очистка…',
    cacheConfirmTitle: 'Очистить кэш изображений?',
    cacheConfirmBody: 'Будет удалён только временный кэш изображений. Публикации, чаты и исходные загруженные файлы останутся.',
    cancel: 'Отмена',
    clear: 'Очистить',
    cacheCleared: 'Кэш изображений LUMO очищен.',
    cacheError: 'Не удалось очистить кэш.',
    dataSaver: 'Экономия трафика',
    dataSaverBody: 'При включении поддерживаемые превью изображений в чатах уменьшаются, а выбранные изображения загружаются в более низком качестве.',
    uploadQuality: 'Качество загрузки изображений',
    uploadQualityBody: 'Применяется к новым загрузкам. Уже опубликованные файлы не изменяются.',
    high: 'Высокое',
    balanced: 'Баланс',
    low: 'Экономия',
    saved: 'Настройка сохранена',
    exportTitle: 'Экспорт ваших данных',
    exportBody: 'Профиль, публикации, истории, комментарии, реакции, подписки и доступные вам сообщения чатов будут подготовлены в JSON. Сами медиафайлы не включаются — добавляются ссылки на них.',
    exportButton: 'Экспортировать данные',
    exporting: 'Подготовка…',
    exportReady: 'Экспорт готов. Сохраните JSON через меню «Поделиться».',
    exportError: 'Не удалось экспортировать данные.',
    exportTooLarge: 'Экспорт слишком большой для отправки одним сообщением. Запросите полный архив через раздел «Помощь и право».',
    accountTitle: 'Управление аккаунтом',
    accountBody: 'Запросы на временную деактивацию или полное удаление аккаунта рассматриваются поддержкой LUMO после подтверждения личности.',
    deactivate: 'Запросить временную деактивацию',
    deleteAccount: 'Запросить полное удаление',
    requestConfirm: 'Отправить запрос?',
    requestBody: 'Аккаунт не будет удалён сейчас. Запрос будет отправлен в поддержку LUMO для проверки.',
    requestSent: 'Запрос отправлен в поддержку LUMO. Статус можно отслеживать в разделе «Помощь и право».',
    requestError: 'Не удалось отправить запрос.',
    reviewNote: 'В целях безопасности аккаунт не удаляется автоматически. Запрос проверит служба поддержки.',
    cachePlatformNote: 'Размер приблизительно рассчитывается по общей папке кэша приложения. Кнопка очистки удаляет только кэш изображений; другие временные файлы могут остаться.',
    webCacheNote: 'Кэш браузера управляется самим браузером. Управление кэшем доступно в мобильном приложении LUMO.',
    mobileOnly: 'Только в мобильном приложении',
  },
};

function formatBytes(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

function formatDate(timestamp: number | null, locale: Locale): string {
  if (!timestamp) return '—';
  try {
    return new Intl.DateTimeFormat(locale === 'uz' ? 'uz-UZ' : locale === 'ru' ? 'ru-RU' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

function getMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return '';
}

async function loadRows(
  table: string,
  column: string,
  value: string,
): Promise<unknown[]> {
  const rows: unknown[] = [];
  const pageSize = 500;
  const db = supabase as any;

  for (let start = 0; start < 25000; start += pageSize) {
    const { data, error } = await db
      .from(table)
      .select('*')
      .eq(column, value)
      .range(start, start + pageSize - 1);

    if (error) throw error;
    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }

  throw new Error(`The ${table} export exceeded the 25,000-row safety limit.`);
}

async function loadRowsIn(
  table: string,
  column: string,
  values: string[],
): Promise<unknown[]> {
  const uniqueValues = Array.from(new Set(values.filter(Boolean)));
  if (!uniqueValues.length) return [];

  const rows = new Map<string, unknown>();
  const pageSize = 500;
  const valueBatchSize = 100;
  const db = supabase as any;

  for (let valueStart = 0; valueStart < uniqueValues.length; valueStart += valueBatchSize) {
    const valueBatch = uniqueValues.slice(valueStart, valueStart + valueBatchSize);

    for (let rowStart = 0; rowStart < 25000; rowStart += pageSize) {
      const { data, error } = await db
        .from(table)
        .select('*')
        .in(column, valueBatch)
        .range(rowStart, rowStart + pageSize - 1);

      if (error) throw error;
      const page = Array.isArray(data) ? data : [];

      for (const row of page) {
        const key =
          row && typeof row === 'object' && 'id' in row
            ? String((row as { id: unknown }).id)
            : JSON.stringify(row) ?? String(row);
        rows.set(key, row);
      }

      if (page.length < pageSize) break;
      if (rowStart + pageSize >= 25000) {
        throw new Error(`The ${table} export exceeded the 25,000-row safety limit.`);
      }
    }
  }

  return Array.from(rows.values());
}

function mergeRows(...collections: unknown[][]): unknown[] {
  const merged = new Map<string, unknown>();

  for (const collection of collections) {
    for (const row of collection) {
      const key =
        row && typeof row === 'object' && 'id' in row
          ? String((row as { id: unknown }).id)
          : JSON.stringify(row) ?? String(row);
      merged.set(key, row);
    }
  }

  return Array.from(merged.values());
}

export default function DataStorageSettings({ userId }: Props) {
  const { palette, locale } = usePreferences();
  const router = useRouter();
  const copy = COPY[locale] ?? COPY.en;
  const cacheAvailable = Platform.OS !== 'web';
  const cacheNote = cacheAvailable ? copy.cachePlatformNote : copy.webCacheNote;

  const [mediaSettings, setMediaSettings] = useState<MediaSettings>({
    dataSaverEnabled: false,
    uploadQuality: 'balanced',
  });
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [requestingAccountAction, setRequestingAccountAction] = useState(false);
  const [availableBytes, setAvailableBytes] = useState<number | null>(null);
  const [totalBytes, setTotalBytes] = useState<number | null>(null);
  const [cacheBytes, setCacheBytes] = useState<number | null>(null);
  const [lastClearedAt, setLastClearedAt] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const refreshStorage = useCallback(async () => {
    const device = getDeviceStorageSnapshot();
    setAvailableBytes(device.availableBytes);
    setTotalBytes(device.totalBytes);
    setCacheBytes(getLumoCacheDirectorySize());
    setLastClearedAt(await getLastMediaCacheClearAt());
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([getMediaSettings(), refreshStorage()]).then(([settings]) => {
      if (!active) return;
      setMediaSettings(settings);
    }).catch(() => {
      if (active) setNotice(copy.cacheError);
    }).finally(() => {
      if (active) setLoadingSettings(false);
    });
    return () => {
      active = false;
    };
  }, [refreshStorage, copy.cacheError]);

  const updateMediaSettings = async (patch: Partial<MediaSettings>) => {
    if (savingSettings) return;
    setSavingSettings(true);
    setNotice('');
    try {
      const next = await saveMediaSettings(patch);
      setMediaSettings(next);
      setNotice(copy.saved);
    } catch (error) {
      setNotice(getMessage(error) || copy.cacheError);
    } finally {
      setSavingSettings(false);
    }
  };

  const clearCache = async () => {
    setClearingCache(true);
    setNotice('');
    try {
      await clearLumoMediaCache();
      await refreshStorage();
      setNotice(copy.cacheCleared);
    } catch (error) {
      setNotice(getMessage(error) || copy.cacheError);
    } finally {
      setClearingCache(false);
    }
  };

  const confirmClearCache = () => {
    Alert.alert(copy.cacheConfirmTitle, copy.cacheConfirmBody, [
      { text: copy.cancel, style: 'cancel' },
      { text: copy.clear, style: 'destructive', onPress: () => void clearCache() },
    ]);
  };

  const exportData = async () => {
    if (!userId || exporting) return;
    setExporting(true);
    setNotice('');

    try {
      const specs = [
        ['profile', 'profiles', 'id', userId],
        ['posts', 'posts', 'user_id', userId],
        ['stories', 'stories', 'user_id', userId],
        ['comments', 'comments', 'user_id', userId],
        ['likes', 'likes', 'user_id', userId],
        ['commentReactions', 'comment_reactions', 'user_id', userId],
        ['messageReactions', 'message_reactions', 'user_id', userId],
        ['groupMessageReactions', 'group_message_reactions', 'user_id', userId],
        ['channelPostReactions', 'channel_post_reactions', 'user_id', userId],
        ['notifications', 'notifications', 'user_id', userId],
        ['groupMemberships', 'group_members', 'user_id', userId],
        ['channelMemberships', 'channel_members', 'user_id', userId],
        ['directMessagesSent', 'messages', 'sender_id', userId],
        ['directMessagesReceived', 'messages', 'receiver_id', userId],
        ['channelPostsSent', 'channel_posts', 'sender_id', userId],
        ['marketListings', 'market_listings', 'seller_id', userId],
        ['marketFavorites', 'market_favorites', 'user_id', userId],
        ['savedPosts', 'saved_post', 'user_id', userId],
      ] as const;

      const data: Record<string, unknown> = {};
      const warnings: string[] = [];

      const results = await Promise.all(specs.map(async ([key, table, column, value]) => {
        try {
          return { key, rows: await loadRows(table, column, value) };
        } catch (error) {
          warnings.push(`${key}: ${getMessage(error) || 'not available under this account'}`);
          return { key, rows: [] as unknown[] };
        }
      }));

      for (const result of results) data[result.key] = result.rows;

      data.directMessages = mergeRows(
        (data.directMessagesSent as unknown[]) ?? [],
        (data.directMessagesReceived as unknown[]) ?? [],
      );
      delete data.directMessagesSent;
      delete data.directMessagesReceived;

      const groupIds = ((data.groupMemberships as Array<{ group_id?: string }>) ?? [])
        .map((membership) => membership.group_id)
        .filter((value): value is string => typeof value === 'string');
      const channelIds = ((data.channelMemberships as Array<{ channel_id?: string }>) ?? [])
        .map((membership) => membership.channel_id)
        .filter((value): value is string => typeof value === 'string');

      const [groupMessages, joinedChannelPosts, following, followers] = await Promise.all([
        loadRowsIn('group_messages', 'group_id', groupIds).catch((error) => {
          warnings.push(`groupMessages: ${getMessage(error)}`);
          return [];
        }),
        loadRowsIn('channel_posts', 'channel_id', channelIds).catch((error) => {
          warnings.push(`joinedChannelPosts: ${getMessage(error)}`);
          return [];
        }),
        loadRows('follows', 'follower_id', userId).catch((error) => {
          warnings.push(`following: ${getMessage(error)}`);
          return [];
        }),
        loadRows('follows', 'following_id', userId).catch((error) => {
          warnings.push(`followers: ${getMessage(error)}`);
          return [];
        }),
      ]);

      data.groupMessages = groupMessages;
      data.joinedChannelPosts = joinedChannelPosts;
      data.following = following;
      data.followers = followers;

      const profile = Array.isArray(data.profile) ? data.profile[0] ?? null : null;
      const payload = {
        product: 'LUMO',
        exportVersion: 1,
        exportedAt: new Date().toISOString(),
        account: { id: userId, email: (await supabase.auth.getUser()).data.user?.email ?? null },
        profile,
        data,
        warnings,
        mediaNote: 'Media binaries are not included. Existing media references and storage paths remain in the exported rows.',
      };

      const json = JSON.stringify(payload, null, 2);
      if (json.length > 850000) {
        throw new Error(copy.exportTooLarge);
      }

      const result = await Share.share({
        title: 'LUMO account data',
        message: json,
      });

      if (result.action === Share.sharedAction) {
        setNotice(copy.exportReady);
      }
    } catch (error) {
      const message = getMessage(error);
      setNotice(message.includes('25,000-row') || message.includes('too large')
        ? copy.exportTooLarge
        : message || copy.exportError);
    } finally {
      setExporting(false);
    }
  };

  const requestAccountAction = (kind: 'deactivate' | 'delete') => {
    if (requestingAccountAction || !userId) return;

    const isDelete = kind === 'delete';
    const subject = isDelete
      ? 'Permanent account deletion request'
      : 'Temporary account deactivation request';
    const message = isDelete
      ? 'I am requesting permanent deletion of my LUMO account and associated personal data. Please verify my identity, explain any data that must be retained for legal or operational reasons, and confirm when deletion is complete.'
      : 'I am requesting temporary deactivation of my LUMO account. Please verify my identity and explain how I can reactivate it later.';

    Alert.alert(copy.requestConfirm, copy.requestBody, [
      { text: copy.cancel, style: 'cancel' },
      {
        text: isDelete ? copy.deleteAccount : copy.deactivate,
        style: isDelete ? 'destructive' : 'default',
        onPress: () => {
          void (async () => {
            setRequestingAccountAction(true);
            setNotice('');
            try {
              const { data, error } = await supabase.functions.invoke('lumo-support-requests', {
                body: {
                  action: 'submit',
                  category: 'account',
                  subject,
                  message,
                },
              });
              if (error) throw error;
              if (!data?.success) throw new Error(data?.error || copy.requestError);
              setNotice(copy.requestSent);
              router.push('/settings/help' as any);
            } catch (error) {
              setNotice(getMessage(error) || copy.requestError);
            } finally {
              setRequestingAccountAction(false);
            }
          })();
        },
      },
    ]);
  };

  const storagePercent = useMemo(() => {
    if (availableBytes == null || totalBytes == null || totalBytes <= 0) return 0;
    return Math.max(0, Math.min(100, ((totalBytes - availableBytes) / totalBytes) * 100));
  }, [availableBytes, totalBytes]);

  if (loadingSettings) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={palette.accent} />
      </View>
    );
  }

  const qualityOptions: { value: UploadQuality; label: string }[] = [
    { value: 'high', label: copy.high },
    { value: 'balanced', label: copy.balanced },
    { value: 'data_saver', label: copy.low },
  ];

  return (
    <View style={styles.container}>
      <View style={[styles.hero, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.heroTop}>
          <View style={[styles.heroIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="hardware-chip-outline" size={22} color={palette.accent} />
          </View>
          <Text style={[styles.eyebrow, { color: palette.accent }]}>{copy.eyebrow}</Text>
        </View>
        <Text style={[styles.heroTitle, { color: palette.text }]}>{copy.heroTitle}</Text>
        <Text style={[styles.heroBody, { color: palette.muted }]}>{copy.heroBody}</Text>
        <View style={[styles.heroRule, { backgroundColor: palette.accent }]} />
      </View>

      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.panelHeading}>
          <View style={[styles.panelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="phone-portrait-outline" size={18} color={palette.accent} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.panelTitle, { color: palette.text }]}>{copy.deviceStorage}</Text>
            <Text style={[styles.panelSub, { color: palette.muted }]}>{copy.cacheEstimate}</Text>
          </View>
        </View>

        <View style={styles.storageTop}>
          <Text style={[styles.statValue, { color: palette.text }]}>{formatBytes(availableBytes)}</Text>
          <Text style={[styles.statCaption, { color: palette.muted }]}>{copy.available}</Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: palette.surfaceRaised }]}>
          <View style={[styles.progressFill, { width: `${storagePercent}%`, backgroundColor: palette.accent }]} />
        </View>
        <View style={styles.storageMeta}>
          <Text style={[styles.metaText, { color: palette.muted }]}>{copy.appCache}</Text>
          <Text style={[styles.metaValue, { color: palette.text }]}>{formatBytes(cacheBytes)}</Text>
        </View>
        <View style={styles.storageMeta}>
          <Text style={[styles.metaText, { color: palette.muted }]}>{copy.lastCleared}</Text>
          <Text style={[styles.metaValue, { color: palette.text }]}>{lastClearedAt ? formatDate(lastClearedAt, locale) : copy.never}</Text>
        </View>

        <View style={[styles.automaticRow, { borderTopColor: palette.border }]}>
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: palette.text }]}>{copy.autoCleanup}</Text>
            <Text style={[styles.rowDescription, { color: palette.muted }]}>{cacheAvailable ? copy.autoCleanupBody : copy.webCacheNote}</Text>
          </View>
          <View style={[styles.daysBadge, { borderColor: palette.accent, backgroundColor: palette.surfaceRaised }]}>
            <Text style={[styles.daysText, { color: palette.accent }]}>{LUMO_CACHE_TTL_DAYS}D</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={confirmClearCache}
          disabled={clearingCache || !cacheAvailable}
          style={[styles.secondaryButton, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }, (clearingCache || !cacheAvailable) && styles.disabled]}
        >
          {clearingCache ? <ActivityIndicator color={palette.accent} size="small" /> : <Ionicons name="trash-bin-outline" size={16} color={palette.accent} />}
          <Text style={[styles.secondaryButtonText, { color: palette.text }]}>{!cacheAvailable ? copy.mobileOnly : clearingCache ? copy.clearing : copy.clearCache}</Text>
        </Pressable>
        <Text style={[styles.footnote, { color: palette.muted }]}>{cacheNote}</Text>
      </View>

      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.panelHeading}>
          <View style={[styles.panelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="cellular-outline" size={18} color={palette.accent} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.panelTitle, { color: palette.text }]}>{copy.dataSaver}</Text>
            <Text style={[styles.panelSub, { color: palette.muted }]}>{copy.dataSaverBody}</Text>
          </View>
          <Switch
            value={mediaSettings.dataSaverEnabled}
            onValueChange={(value) => void updateMediaSettings({ dataSaverEnabled: value })}
            disabled={savingSettings}
            trackColor={{ false: palette.border, true: palette.accentSoft }}
            thumbColor={mediaSettings.dataSaverEnabled ? palette.accent : palette.muted}
          />
        </View>

        <View style={[styles.qualityBlock, { borderTopColor: palette.border }]}>
          <Text style={[styles.rowTitle, { color: palette.text }]}>{copy.uploadQuality}</Text>
          <Text style={[styles.rowDescription, { color: palette.muted }]}>{copy.uploadQualityBody}</Text>
          <View style={[styles.qualityOptions, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            {qualityOptions.map((option) => {
              const selected = mediaSettings.uploadQuality === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => void updateMediaSettings({ uploadQuality: option.value })}
                  disabled={savingSettings}
                  style={[
                    styles.qualityOption,
                    selected && { backgroundColor: palette.accent, borderColor: palette.accent },
                  ]}
                >
                  <Text style={[styles.qualityLabel, { color: selected ? palette.bg : palette.muted }]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {savingSettings ? <ActivityIndicator size="small" color={palette.accent} style={styles.inlineSpinner} /> : null}
        </View>
      </View>

      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.panelHeading}>
          <View style={[styles.panelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="document-text-outline" size={18} color={palette.accent} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.panelTitle, { color: palette.text }]}>{copy.exportTitle}</Text>
            <Text style={[styles.panelSub, { color: palette.muted }]}>{copy.exportBody}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void exportData()}
          disabled={exporting}
          style={[styles.primaryButton, { backgroundColor: palette.accent }, exporting && styles.disabled]}
        >
          {exporting ? <ActivityIndicator color={palette.bg} size="small" /> : <Ionicons name="download-outline" size={17} color={palette.bg} />}
          <Text style={[styles.primaryButtonText, { color: palette.bg }]}>{exporting ? copy.exporting : copy.exportButton}</Text>
        </Pressable>
      </View>

      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.panelHeading}>
          <View style={[styles.panelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="shield-outline" size={18} color={palette.danger} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.panelTitle, { color: palette.text }]}>{copy.accountTitle}</Text>
            <Text style={[styles.panelSub, { color: palette.muted }]}>{copy.accountBody}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => requestAccountAction('deactivate')}
          disabled={requestingAccountAction}
          style={[styles.secondaryButton, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }, requestingAccountAction && styles.disabled]}
        >
          <Ionicons name="pause-circle-outline" size={16} color={palette.text} />
          <Text style={[styles.secondaryButtonText, { color: palette.text }]}>{copy.deactivate}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => requestAccountAction('delete')}
          disabled={requestingAccountAction}
          style={[styles.dangerButton, { borderColor: palette.danger, backgroundColor: palette.dangerSoft }, requestingAccountAction && styles.disabled]}
        >
          <Ionicons name="trash-outline" size={16} color={palette.danger} />
          <Text style={[styles.dangerButtonText, { color: palette.danger }]}>{copy.deleteAccount}</Text>
        </Pressable>
        <Text style={[styles.footnote, { color: palette.muted }]}>{copy.reviewNote}</Text>
        {requestingAccountAction ? <ActivityIndicator color={palette.accent} size="small" /> : null}
      </View>

      {notice ? (
        <View style={[styles.notice, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
          <Ionicons name="information-circle-outline" size={16} color={palette.accent} />
          <Text style={[styles.noticeText, { color: palette.text }]}>{notice}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 24 },
  loading: { minHeight: 180, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  hero: {
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: 22,
    padding: 19,
    gap: 9,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.7 },
  heroTitle: { fontSize: 23, lineHeight: 29, fontWeight: '900', letterSpacing: -0.5 },
  heroBody: { fontSize: 12, lineHeight: 19, maxWidth: 620 },
  heroRule: { marginTop: 8, height: 3, width: 48, borderRadius: 4 },
  panel: {
    borderWidth: 1,
    borderRadius: 19,
    padding: 16,
    gap: 13,
  },
  panelHeading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  panelIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitle: { fontSize: 14, fontWeight: '800' },
  panelSub: { fontSize: 11, lineHeight: 17, marginTop: 4 },
  storageTop: { flexDirection: 'row', alignItems: 'baseline', gap: 7, marginTop: 2 },
  statValue: { fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statCaption: { fontSize: 11, fontWeight: '600' },
  progressTrack: { height: 7, width: '100%', borderRadius: 10, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 10 },
  storageMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  metaText: { fontSize: 11, flexShrink: 1 },
  metaValue: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  automaticRow: { borderTopWidth: 1, paddingTop: 13, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontSize: 12, fontWeight: '800' },
  rowDescription: { fontSize: 11, lineHeight: 17, marginTop: 4 },
  daysBadge: { minWidth: 46, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  daysText: { fontSize: 11, fontWeight: '900' },
  secondaryButton: {
    minHeight: 43,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  secondaryButtonText: { fontSize: 11, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  primaryButton: {
    minHeight: 46,
    borderRadius: 13,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  primaryButtonText: { fontSize: 12, fontWeight: '900' },
  dangerButton: {
    minHeight: 43,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  dangerButtonText: { fontSize: 11, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  footnote: { fontSize: 10, lineHeight: 16 },
  qualityBlock: { borderTopWidth: 1, paddingTop: 13, gap: 8 },
  qualityOptions: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 4, gap: 4, marginTop: 4 },
  qualityOption: { flex: 1, minHeight: 36, borderRadius: 9, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  qualityLabel: { fontSize: 10, fontWeight: '800', textAlign: 'center' },
  inlineSpinner: { alignSelf: 'flex-start', marginTop: 2 },
  notice: { borderWidth: 1, borderRadius: 13, padding: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  noticeText: { flex: 1, fontSize: 11, lineHeight: 17 },
  disabled: { opacity: 0.55 },
});
