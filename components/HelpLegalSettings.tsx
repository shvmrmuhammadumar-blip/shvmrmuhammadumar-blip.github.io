import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from "../lib/supabase";
import { usePreferences } from "../lib/preferences";

type Category = "account" | "technical" | "payments" | "safety" | "feedback" | "other";
type SupportRequest = {
  id: number;
  category: Category;
  subject: string;
  message: string;
  status: "new" | "in_progress" | "resolved";
  telegram_status: "pending" | "sent" | "failed" | "not_configured";
  created_at: string;
};
type Notice = { kind: "success" | "warning" | "error"; text: string } | null;

const categoryIcons: Record<Category, React.ComponentProps<typeof Ionicons>["name"]> = {
  account: "person-circle-outline",
  technical: "bug-outline",
  payments: "card-outline",
  safety: "shield-checkmark-outline",
  feedback: "bulb-outline",
  other: "chatbubble-ellipses-outline",
};

const copy = {
  uz: {
    eyebrow: "LUMO • SUPPORT",
    title: "Qanday yordam bera olamiz?",
    intro: "Savol yoki muammoingizni yozing. Murojaat rasmiy LUMO support Telegram botiga yuboriladi.",
    formTitle: "Yangi murojaat",
    formHint: "Mavzuni tanlang va vaziyatni batafsil tushuntiring.",
    categoryLabel: "MUROJAAT TURI",
    categories: {
      account: "Akkaunt va profil",
      technical: "Texnik muammo",
      payments: "To‘lovlar va LUMO Coins",
      safety: "Xavfsizlik / shikoyat",
      feedback: "Taklif va fikr",
      other: "Boshqa",
    },
    subject: "Mavzu (ixtiyoriy)",
    subjectPlaceholder: "Muammo haqida qisqa sarlavha",
    message: "Xabar",
    messagePlaceholder: "Nima bo‘ldi? Qaysi sahifa yoki funksiyada muammo bor?",
    send: "Murojaatni yuborish",
    sending: "Yuborilmoqda…",
    count: "belgi",
    tooShort: "Xabar kamida 10 ta belgidan iborat bo‘lsin.",
    sent: "Murojaatingiz Telegram support botiga yetkazildi.",
    saved: "Murojaat saqlandi, lekin Telegram yuborishi sozlanmagan.",
    sendFailed: "Murojaat saqlandi, ammo Telegramga yetkazilmadi. Qayta yuboring.",
    history: "Mening murojaatlarim",
    refresh: "Yangilash",
    empty: "Hozircha murojaat yo‘q.",
    emptyHint: "Yuborgan murojaatlaringiz shu yerda saqlanadi.",
    received: "Qabul qilindi",
    reviewing: "Ko‘rib chiqilmoqda",
    resolved: "Yakunlandi",
    telegramSent: "Telegramga yuborildi",
    telegramFailed: "Telegramga yetmadi",
    telegramPending: "Yuborilmagan",
    retry: "Qayta yuborish",
    delete: "O‘chirish",
    confirmDelete: "Bu murojaatni tarixingizdan o‘chirasizmi?",
    confirm: "Ha, o‘chirish",
    cancel: "Bekor qilish",
    deleted: "Murojaat tarixdan o‘chirildi.",
    deletedTelegram: "Murojaat va Telegram nusxasi o‘chirildi.",
    deletedOnlyHistory: "Tarixdan o‘chirildi. Telegramdagi eski nusxa qolgan bo‘lishi mumkin.",
    privacyTitle: "Maxfiylik va xavfsizlik",
    privacyBody: "Xabar bilan birga username va akkaunt ID support jamoasiga Telegram orqali yuboriladi. Parol yoki SMS/tasdiqlash kodlarini yubormang.",
    loadFailed: "Murojaatlar tarixini yuklab bo‘lmadi.",
    genericError: "Amalni bajarib bo‘lmadi. Qayta urinib ko‘ring.",
    statusNew: "Yangi",
    statusInProgress: "Jarayonda",
    statusResolved: "Yakunlangan",
    accountMeta: "AKKAUNTGA BOG‘LANGAN",
    requestLabel: "MUROJAAT",
  },
  en: {
    eyebrow: "LUMO • SUPPORT",
    title: "How can we help?",
    intro: "Describe your question or issue. Your request is delivered to the official LUMO support Telegram bot.",
    formTitle: "New request",
    formHint: "Choose a topic and explain what happened.",
    categoryLabel: "REQUEST TYPE",
    categories: {
      account: "Account & profile",
      technical: "Technical issue",
      payments: "Payments & LUMO Coins",
      safety: "Safety report",
      feedback: "Feedback & ideas",
      other: "Other",
    },
    subject: "Subject (optional)",
    subjectPlaceholder: "A short title for the issue",
    message: "Message",
    messagePlaceholder: "What happened? Which screen or feature needs help?",
    send: "Send request",
    sending: "Sending…",
    count: "characters",
    tooShort: "Your message must contain at least 10 characters.",
    sent: "Your request was delivered to the LUMO support Telegram bot.",
    saved: "Your request was saved, but Telegram delivery is not configured.",
    sendFailed: "Your request was saved but did not reach Telegram. Retry delivery.",
    history: "My requests",
    refresh: "Refresh",
    empty: "No requests yet.",
    emptyHint: "Requests you send will appear here.",
    received: "Received",
    reviewing: "In review",
    resolved: "Resolved",
    telegramSent: "Sent to Telegram",
    telegramFailed: "Not delivered",
    telegramPending: "Not sent",
    retry: "Retry delivery",
    delete: "Delete",
    confirmDelete: "Remove this request from your history?",
    confirm: "Delete request",
    cancel: "Cancel",
    deleted: "Request removed from your history.",
    deletedTelegram: "Request and Telegram copy deleted.",
    deletedOnlyHistory: "Removed from history. An older Telegram copy may remain.",
    privacyTitle: "Privacy & safety",
    privacyBody: "Your message, username and account ID are shared with the LUMO support team through Telegram. Never send passwords or one-time verification codes.",
    loadFailed: "Could not load your request history.",
    genericError: "The action could not be completed. Please try again.",
    statusNew: "New",
    statusInProgress: "In progress",
    statusResolved: "Resolved",
    accountMeta: "LINKED TO ACCOUNT",
    requestLabel: "REQUEST",
  },
  ru: {
    eyebrow: "LUMO • ПОДДЕРЖКА",
    title: "Чем мы можем помочь?",
    intro: "Опишите вопрос или проблему. Обращение будет отправлено в официальный Telegram-бот поддержки LUMO.",
    formTitle: "Новое обращение",
    formHint: "Выберите тему и подробно опишите ситуацию.",
    categoryLabel: "ТЕМА ОБРАЩЕНИЯ",
    categories: {
      account: "Аккаунт и профиль",
      technical: "Техническая проблема",
      payments: "Платежи и LUMO Coins",
      safety: "Безопасность / жалоба",
      feedback: "Идеи и отзывы",
      other: "Другое",
    },
    subject: "Тема (необязательно)",
    subjectPlaceholder: "Кратко опишите проблему",
    message: "Сообщение",
    messagePlaceholder: "Что произошло? На каком экране или с какой функцией нужна помощь?",
    send: "Отправить обращение",
    sending: "Отправка…",
    count: "символов",
    tooShort: "Сообщение должно содержать не менее 10 символов.",
    sent: "Обращение доставлено в Telegram-бот поддержки LUMO.",
    saved: "Обращение сохранено, но отправка в Telegram не настроена.",
    sendFailed: "Обращение сохранено, но не доставлено в Telegram. Повторите отправку.",
    history: "Мои обращения",
    refresh: "Обновить",
    empty: "Обращений пока нет.",
    emptyHint: "Здесь будут отображаться отправленные вами обращения.",
    received: "Получено",
    reviewing: "На рассмотрении",
    resolved: "Решено",
    telegramSent: "Отправлено в Telegram",
    telegramFailed: "Не доставлено",
    telegramPending: "Не отправлено",
    retry: "Повторить отправку",
    delete: "Удалить",
    confirmDelete: "Удалить это обращение из истории?",
    confirm: "Удалить обращение",
    cancel: "Отмена",
    deleted: "Обращение удалено из истории.",
    deletedTelegram: "Обращение и копия в Telegram удалены.",
    deletedOnlyHistory: "Удалено из истории. Старая копия в Telegram может сохраниться.",
    privacyTitle: "Конфиденциальность и безопасность",
    privacyBody: "Вместе с сообщением команде поддержки через Telegram отправляются ваш username и ID аккаунта. Не отправляйте пароли и одноразовые коды подтверждения.",
    loadFailed: "Не удалось загрузить историю обращений.",
    genericError: "Не удалось выполнить действие. Попробуйте ещё раз.",
    statusNew: "Новое",
    statusInProgress: "В работе",
    statusResolved: "Решено",
    accountMeta: "ПРИВЯЗАНО К АККАУНТУ",
    requestLabel: "ОБРАЩЕНИЕ",
  },
};

export default function HelpLegalSettings({ userId }: { userId: string }) {
  const { palette, locale } = usePreferences();
  const text = copy[locale];
  const [category, setCategory] = useState<Category>("account");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState<number | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const categories = useMemo(() => ([
    { key: "account" as const, icon: categoryIcons.account, label: text.categories.account },
    { key: "technical" as const, icon: categoryIcons.technical, label: text.categories.technical },
    { key: "payments" as const, icon: categoryIcons.payments, label: text.categories.payments },
    { key: "safety" as const, icon: categoryIcons.safety, label: text.categories.safety },
    { key: "feedback" as const, icon: categoryIcons.feedback, label: text.categories.feedback },
    { key: "other" as const, icon: categoryIcons.other, label: text.categories.other },
  ]), [text]);

  const loadRequests = useCallback(async (showLoading = true) => {
    if (!userId) {
      setRequests([]);
      setLoading(false);
      return;
    }
    if (showLoading) setLoading(true);
    try {
      const { data, error } = await (supabase as any)
        .from("lumo_support_requests")
        .select("id, category, subject, message, status, telegram_status, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      setRequests((data || []) as SupportRequest[]);
    } catch {
      setNotice({ kind: "error", text: text.loadFailed });
    } finally {
      setLoading(false);
    }
  }, [userId, text.loadFailed]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const performAction = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("lumo-support-requests", { body });
    if (error) {
      let messageText = error.message || text.genericError;
      try {
        const context = (error as any)?.context;
        if (context && typeof context.json === "function") {
          const payload = await context.json();
          if (payload?.error) messageText = String(payload.error);
        }
      } catch {
        // Keep the function error if its response body is unavailable.
      }
      throw new Error(messageText);
    }
    if (!data?.success) throw new Error(data?.error || text.genericError);
    return data;
  };

  const submitRequest = async () => {
    const cleanMessage = message.trim();
    if (cleanMessage.length < 10) {
      setNotice({ kind: "warning", text: text.tooShort });
      return;
    }
    if (sending) return;

    setSending(true);
    setNotice(null);
    try {
      const result = await performAction({
        action: "submit",
        category,
        subject: subject.trim(),
        message: cleanMessage,
      });
      setSubject("");
      setMessage("");
      await loadRequests(false);
      setNotice({
        kind: result.telegramStatus === "sent" ? "success" : "warning",
        text: result.telegramStatus === "sent"
          ? text.sent
          : result.telegramStatus === "not_configured" ? text.saved : text.sendFailed,
      });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : text.genericError });
    } finally {
      setSending(false);
    }
  };

  const retryRequest = async (requestId: number) => {
    if (busyRequestId !== null) return;
    setBusyRequestId(requestId);
    setNotice(null);
    try {
      await performAction({ action: "retry", requestId });
      await loadRequests(false);
      setNotice({ kind: "success", text: text.sent });
    } catch (error) {
      setNotice({ kind: "warning", text: error instanceof Error ? error.message : text.genericError });
      await loadRequests(false);
    } finally {
      setBusyRequestId(null);
    }
  };

  const deleteRequest = async (requestId: number) => {
    if (busyRequestId !== null) return;
    setBusyRequestId(requestId);
    setConfirmingDeleteId(null);
    try {
      const result = await performAction({ action: "delete", requestId });
      setRequests((current) => current.filter((request) => request.id !== requestId));
      setNotice({
        kind: "success",
        text: result.telegramMessageRemoved ? text.deletedTelegram : text.deletedOnlyHistory,
      });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : text.genericError });
    } finally {
      setBusyRequestId(null);
    }
  };

  const statusText = (status: SupportRequest["status"]) => {
    if (status === "resolved") return text.statusResolved;
    if (status === "in_progress") return text.statusInProgress;
    return text.statusNew;
  };

  const dateLabel = (value: string) => new Date(value).toLocaleString(
    locale === "uz" ? "uz-UZ" : locale === "ru" ? "ru-RU" : "en-GB",
    { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" },
  );

  return (
    <View style={styles.container}>
      <View style={[styles.hero, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.heroTop}>
          <View style={[styles.heroIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="headset-outline" size={24} color={palette.accent} />
          </View>
          <View style={[styles.liveDot, { backgroundColor: palette.accent }]} />
          <Text style={[styles.eyebrow, { color: palette.accent }]}>{text.eyebrow}</Text>
        </View>
        <Text style={[styles.heroTitle, { color: palette.text }]}>{text.title}</Text>
        <Text style={[styles.heroIntro, { color: palette.muted }]}>{text.intro}</Text>
        <View style={[styles.heroFooter, { borderTopColor: palette.border }]}>
          <Ionicons name="lock-closed-outline" size={13} color={palette.muted} />
          <Text style={[styles.heroFooterText, { color: palette.muted }]}>{text.accountMeta}</Text>
        </View>
      </View>

      <View style={[styles.panel, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.panelHeader}>
          <View style={[styles.panelIcon, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Ionicons name="chatbox-ellipses-outline" size={18} color={palette.accent} />
          </View>
          <View style={styles.panelCopy}>
            <Text style={[styles.panelTitle, { color: palette.text }]}>{text.formTitle}</Text>
            <Text style={[styles.panelHint, { color: palette.muted }]}>{text.formHint}</Text>
          </View>
        </View>

        <Text style={[styles.fieldLabel, { color: palette.text }]}>{text.categoryLabel}</Text>
        <View style={styles.categoryList}>
          {categories.map((item) => {
            const active = category === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setCategory(item.key)}
                disabled={sending}
                style={[
                  styles.categoryChip,
                  {
                    backgroundColor: active ? palette.accent : palette.surfaceRaised,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: sending }}
              >
                <Ionicons name={item.icon} size={13} color={active ? palette.bg : palette.muted} />
                <Text style={[styles.categoryText, { color: active ? palette.bg : palette.text }]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, { color: palette.text }]}>{text.subject}</Text>
        <TextInput
          value={subject}
          onChangeText={setSubject}
          placeholder={text.subjectPlaceholder}
          placeholderTextColor={palette.muted}
          maxLength={100}
          style={[styles.input, { backgroundColor: palette.surfaceRaised, borderColor: palette.border, color: palette.text }]}
          accessibilityLabel={text.subject}
        />

        <View style={styles.messageHeader}>
          <Text style={[styles.fieldLabel, { color: palette.text }]}>{text.message}</Text>
          <Text style={[styles.counter, { color: message.length > 2800 ? palette.accent : palette.muted }]}>
            {message.length}/3000 {text.count}
          </Text>
        </View>
        <TextInput
          value={message}
          onChangeText={setMessage}
          placeholder={text.messagePlaceholder}
          placeholderTextColor={palette.muted}
          multiline
          textAlignVertical="top"
          maxLength={3000}
          style={[styles.messageInput, { backgroundColor: palette.surfaceRaised, borderColor: palette.border, color: palette.text }]}
          accessibilityLabel={text.message}
        />

        {notice ? (
          <View style={[
            styles.notice,
            {
              borderColor: notice.kind === "error" ? "#D75B5B" : notice.kind === "warning" ? "#C99545" : palette.accent,
              backgroundColor: palette.surfaceRaised,
            },
          ]}>
            <Ionicons
              name={notice.kind === "error" ? "alert-circle-outline" : notice.kind === "warning" ? "information-circle-outline" : "checkmark-circle-outline"}
              size={17}
              color={notice.kind === "error" ? "#D75B5B" : notice.kind === "warning" ? "#C99545" : palette.accent}
            />
            <Text style={[styles.noticeText, { color: palette.text }]}>{notice.text}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => void submitRequest()}
          disabled={sending || message.trim().length < 10}
          style={[
            styles.sendButton,
            { backgroundColor: palette.accent },
            (sending || message.trim().length < 10) && styles.disabled,
          ]}
          accessibilityRole="button"
        >
          {sending ? (
            <ActivityIndicator size="small" color={palette.bg} />
          ) : (
            <>
              <Ionicons name="paper-plane-outline" size={16} color={palette.bg} />
              <Text style={[styles.sendText, { color: palette.bg }]}>{text.send}</Text>
            </>
          )}
        </Pressable>
      </View>

      <View style={styles.historyHeader}>
        <View style={styles.historyTitleWrap}>
          <Text style={[styles.historyTitle, { color: palette.text }]}>{text.history}</Text>
          <View style={[styles.countBadge, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
            <Text style={[styles.countBadgeText, { color: palette.accent }]}>{requests.length}</Text>
          </View>
        </View>
        <Pressable onPress={() => void loadRequests()} style={styles.refreshButton} accessibilityRole="button">
          <Ionicons name="refresh-outline" size={15} color={palette.accent} />
          <Text style={[styles.refreshText, { color: palette.muted }]}>{text.refresh}</Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={[styles.loadingCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <ActivityIndicator color={palette.accent} />
        </View>
      ) : requests.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={[styles.emptyIcon, { backgroundColor: palette.surfaceRaised }]}>
            <Ionicons name="mail-open-outline" size={24} color={palette.muted} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>{text.empty}</Text>
          <Text style={[styles.emptyHint, { color: palette.muted }]}>{text.emptyHint}</Text>
        </View>
      ) : (
        <View style={styles.requestList}>
          {requests.map((request) => {
            const currentCategory = categories.find((item) => item.key === request.category);
            const busy = busyRequestId === request.id;
            return (
              <View key={request.id} style={[styles.requestCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <View style={styles.requestTop}>
                  <View style={styles.requestIdentity}>
                    <Text style={[styles.requestId, { color: palette.accent }]}>#{String(request.id).padStart(5, "0")}</Text>
                    <Text style={[styles.requestDate, { color: palette.muted }]}>{dateLabel(request.created_at)}</Text>
                  </View>
                  <Pressable
                    onPress={() => setConfirmingDeleteId(confirmingDeleteId === request.id ? null : request.id)}
                    disabled={busy}
                    style={styles.iconButton}
                    accessibilityRole="button"
                    accessibilityLabel={text.delete}
                  >
                    <Ionicons name="trash-outline" size={17} color={palette.muted} />
                  </Pressable>
                </View>
                <View style={styles.requestCategoryRow}>
                  <Ionicons name={currentCategory?.icon || categoryIcons.other} size={13} color={palette.accent} />
                  <Text style={[styles.requestCategory, { color: palette.text }]}>{currentCategory?.label || text.categories.other}</Text>
                  <View style={[styles.statusPill, { backgroundColor: palette.surfaceRaised, borderColor: palette.border }]}>
                    <Text style={[styles.statusText, { color: palette.accent }]}>{statusText(request.status)}</Text>
                  </View>
                </View>
                {request.subject ? <Text style={[styles.requestSubject, { color: palette.text }]}>{request.subject}</Text> : null}
                <Text numberOfLines={3} style={[styles.requestMessage, { color: palette.muted }]}>{request.message}</Text>
                <View style={styles.requestFooter}>
                  <View style={styles.deliveryStatus}>
                    <Ionicons
                      name={request.telegram_status === "sent" ? "checkmark-circle" : request.telegram_status === "failed" ? "alert-circle" : "time-outline"}
                      size={13}
                      color={request.telegram_status === "sent" ? palette.accent : request.telegram_status === "failed" ? "#C99545" : palette.muted}
                    />
                    <Text style={[styles.deliveryText, { color: palette.muted }]}>
                      {request.telegram_status === "sent" ? text.telegramSent : request.telegram_status === "failed" ? text.telegramFailed : text.telegramPending}
                    </Text>
                  </View>
                  {request.telegram_status !== "sent" ? (
                    <Pressable onPress={() => void retryRequest(request.id)} disabled={busy || busyRequestId !== null} style={styles.retryButton}>
                      {busy ? <ActivityIndicator size="small" color={palette.accent} /> : <Ionicons name="paper-plane-outline" size={13} color={palette.accent} />}
                      <Text style={[styles.retryText, { color: palette.accent }]}>{text.retry}</Text>
                    </Pressable>
                  ) : null}
                </View>
                {confirmingDeleteId === request.id ? (
                  <View style={[styles.deleteConfirm, { borderTopColor: palette.border }]}>
                    <Text style={[styles.deleteConfirmText, { color: palette.muted }]}>{text.confirmDelete}</Text>
                    <Pressable onPress={() => setConfirmingDeleteId(null)} style={styles.cancelButton}>
                      <Text style={[styles.cancelText, { color: palette.muted }]}>{text.cancel}</Text>
                    </Pressable>
                    <Pressable onPress={() => void deleteRequest(request.id)} disabled={busy} style={[styles.confirmButton, { backgroundColor: "#A93C3C" }]}>
                      {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.confirmText}>{text.confirm}</Text>}
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <View style={[styles.privacyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={[styles.privacyIcon, { backgroundColor: palette.surfaceRaised }]}>
          <Ionicons name="shield-checkmark-outline" size={17} color={palette.accent} />
        </View>
        <View style={styles.privacyCopy}>
          <Text style={[styles.privacyTitle, { color: palette.text }]}>{text.privacyTitle}</Text>
          <Text style={[styles.privacyBody, { color: palette.muted }]}>{text.privacyBody}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", maxWidth: 780, minWidth: 0, alignSelf: "center", gap: 13, paddingBottom: 12 },
  hero: { borderWidth: 1, borderRadius: 22, padding: 18, overflow: "hidden" },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14 },
  heroIcon: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  liveDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 2 },
  eyebrow: { fontSize: 9, fontWeight: "900", letterSpacing: 1.6 },
  heroTitle: { fontSize: 24, fontWeight: "900", letterSpacing: -0.5 },
  heroIntro: { fontSize: 12, lineHeight: 19, marginTop: 8, maxWidth: 560 },
  heroFooter: { flexDirection: "row", alignItems: "center", gap: 7, borderTopWidth: 1, paddingTop: 12, marginTop: 16 },
  heroFooterText: { fontSize: 8, letterSpacing: 1.1, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 20, padding: 15, gap: 9 },
  panelHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 5 },
  panelIcon: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  panelCopy: { flex: 1, minWidth: 0, gap: 3 },
  panelTitle: { fontSize: 14, fontWeight: "900" },
  panelHint: { fontSize: 10, lineHeight: 15 },
  fieldLabel: { fontSize: 10, fontWeight: "900", letterSpacing: 0.7, marginTop: 5 },
  categoryList: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 5 },
  categoryChip: { minHeight: 34, borderRadius: 11, borderWidth: 1, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" },
  categoryText: { fontSize: 10, fontWeight: "800", flexShrink: 1 },
  input: { minHeight: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 12 },
  messageHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  counter: { fontSize: 9, fontWeight: "700" },
  messageInput: { minHeight: 138, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 12, fontSize: 12, lineHeight: 18 },
  notice: { minHeight: 44, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 11, paddingVertical: 9 },
  noticeText: { flex: 1, minWidth: 0, fontSize: 10, lineHeight: 15, fontWeight: "600" },
  sendButton: { minHeight: 48, borderRadius: 13, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 9, marginTop: 4 },
  sendText: { fontSize: 12, fontWeight: "900", letterSpacing: 0.2 },
  disabled: { opacity: 0.48 },
  historyHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 7 },
  historyTitleWrap: { flexDirection: "row", alignItems: "center", gap: 9, minWidth: 0 },
  historyTitle: { fontSize: 15, fontWeight: "900" },
  countBadge: { minWidth: 25, height: 24, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  countBadgeText: { fontSize: 10, fontWeight: "900" },
  refreshButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 7, paddingVertical: 7 },
  refreshText: { fontSize: 10, fontWeight: "700" },
  loadingCard: { minHeight: 110, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  emptyCard: { minHeight: 150, borderRadius: 18, borderWidth: 1, alignItems: "center", justifyContent: "center", padding: 20 },
  emptyIcon: { width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  emptyTitle: { fontSize: 13, fontWeight: "900" },
  emptyHint: { fontSize: 10, marginTop: 5, textAlign: "center" },
  requestList: { gap: 9 },
  requestCard: { borderWidth: 1, borderRadius: 17, padding: 13, minWidth: 0 },
  requestTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  requestIdentity: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, flex: 1, minWidth: 0 },
  requestId: { fontSize: 10, fontWeight: "900", letterSpacing: 0.5 },
  requestDate: { fontSize: 9, fontWeight: "600" },
  iconButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "rgba(128,128,128,0.09)" },
  requestCategoryRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 9 },
  requestCategory: { fontSize: 10, fontWeight: "800", flexShrink: 1 },
  statusPill: { minHeight: 22, borderWidth: 1, borderRadius: 7, paddingHorizontal: 7, justifyContent: "center", marginLeft: "auto" },
  statusText: { fontSize: 8, fontWeight: "900" },
  requestSubject: { fontSize: 12, fontWeight: "900", marginTop: 8 },
  requestMessage: { fontSize: 10, lineHeight: 15, marginTop: 5 },
  requestFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginTop: 10, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(128,128,128,0.25)" },
  deliveryStatus: { flexDirection: "row", alignItems: "center", gap: 5 },
  deliveryText: { fontSize: 9, fontWeight: "700" },
  retryButton: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 28, paddingHorizontal: 8 },
  retryText: { fontSize: 9, fontWeight: "900" },
  deleteConfirm: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, marginTop: 10, paddingTop: 10 },
  deleteConfirmText: { flex: 1, minWidth: 0, fontSize: 9, lineHeight: 14 },
  cancelButton: { paddingHorizontal: 6, paddingVertical: 7 },
  cancelText: { fontSize: 9, fontWeight: "800" },
  confirmButton: { minHeight: 30, borderRadius: 8, paddingHorizontal: 9, alignItems: "center", justifyContent: "center" },
  confirmText: { color: "#FFFFFF", fontSize: 9, fontWeight: "900" },
  privacyCard: { borderRadius: 16, borderWidth: 1, padding: 12, flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 2 },
  privacyIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  privacyCopy: { flex: 1, minWidth: 0, gap: 4 },
  privacyTitle: { fontSize: 11, fontWeight: "900" },
  privacyBody: { fontSize: 9, lineHeight: 14 },
});
