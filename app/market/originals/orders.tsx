import React, { useCallback, useMemo, useState } from "react";
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../../../lib/auth";
import { normalizePhoneForCall } from "../../../lib/phone";
import { canManageOfficialCatalog, getPlatformRoles, type PlatformRole } from "../../../lib/market-official";
import {
  deleteOfficialOrder,
  deletePortfolioInquiry,
  getOfficialOrders,
  getPortfolioInquiries,
  setupOfficialTelegramBot,
  testOfficialTelegram,
  updateOfficialOrderStatus,
  updatePortfolioInquiryStatus,
  type OfficialOrder,
  type PortfolioInquiry,
  type PortfolioInquiryStatus,
} from "../../../lib/market-orders";
import { colors } from "../../../lib/theme";
import { useThemedStyles } from "../../../lib/theme-styles";
import { usePreferences, type Locale } from "../../../lib/preferences";
import { orderStatusText, orderText, type OrdersCopyKey } from "../../../lib/orders-localization";
import { getUserFacingError } from "../../../lib/user-facing-error";

type OrderTab = "new" | "orders" | "portfolio";

function price(value: number, currency: "USD" | "UZS", locale: Locale) {
  const languageTag = locale === "uz" ? "uz-UZ" : locale === "ru" ? "ru-RU" : "en-US";
  const formatted = new Intl.NumberFormat(languageTag, {
    minimumFractionDigits: currency === "USD" ? 2 : 0,
    maximumFractionDigits: currency === "USD" ? 2 : 0,
  }).format(Number(value) || 0);
  return currency === "USD" ? "$" + formatted : formatted + " UZS";
}

function dateLabel(value: string, locale: Locale) {
  const languageTag = locale === "uz" ? "uz-UZ" : locale === "ru" ? "ru-RU" : "en-GB";
  return new Date(value).toLocaleString(languageTag, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function OfficialOrdersScreen() {
  const lumoStyles = useThemedStyles(styles);
  const router = useRouter();
  const { session } = useAuth();
  const { locale } = usePreferences();
  const tx = useCallback((key: OrdersCopyKey) => orderText(locale, key), [locale]);
  const userId = session?.user.id;
  const [roles, setRoles] = useState<PlatformRole[]>([]);
  const [orders, setOrders] = useState<OfficialOrder[]>([]);
  const [portfolioInquiries, setPortfolioInquiries] = useState<PortfolioInquiry[]>([]);
  const [tab, setTab] = useState<OrderTab>("new");
  const [selectedOrder, setSelectedOrder] = useState<OfficialOrder | null>(null);
  const [selectedInquiry, setSelectedInquiry] = useState<PortfolioInquiry | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [inquiryDetailVisible, setInquiryDetailVisible] = useState(false);
  const [inquiryBusy, setInquiryBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [settingUpTelegram, setSettingUpTelegram] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!userId) {
      setRoles([]);
      setOrders([]);
      setPortfolioInquiries([]);
      setLoading(false);
      return;
    }
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const nextRoles = await getPlatformRoles(userId);
      setRoles(nextRoles);
      if (!canManageOfficialCatalog(nextRoles)) {
        setOrders([]);
        setPortfolioInquiries([]);
        return;
      }
      const [rows, inquiries] = await Promise.all([
        getOfficialOrders(),
        getPortfolioInquiries(),
      ]);
      setOrders(rows);
      setPortfolioInquiries(inquiries);
      setSelectedOrder((current) => current ? rows.find((item) => item.id === current.id) ?? null : null);
      setSelectedInquiry((current) => current ? inquiries.find((item) => item.id === current.id) ?? null : null);
    } catch (loadError) {
      setError(getUserFacingError(loadError, { locale, context: "load", fallback: tx("loadFailed"), operation: "load orders" }));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, locale, tx]);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  const newOrders = useMemo(() => orders.filter((item) => item.status === "new"), [orders]);
  const pastOrders = useMemo(() => orders, [orders]);
  const visibleOrders = tab === "new" ? newOrders : pastOrders;
  const newPortfolioInquiries = useMemo(
    () => portfolioInquiries.filter((item) => item.status === "new"),
    [portfolioInquiries],
  );
  const isManager = canManageOfficialCatalog(roles);

  const openInquiry = (inquiry: PortfolioInquiry) => {
    setSelectedInquiry(inquiry);
    setInquiryDetailVisible(true);
  };

  const updateInquiry = async (nextStatus: PortfolioInquiryStatus) => {
    if (!selectedInquiry) return;
    setInquiryBusy(true);
    try {
      await updatePortfolioInquiryStatus(selectedInquiry.id, nextStatus);
      const updated = {
        ...selectedInquiry,
        status: nextStatus,
        updated_at: new Date().toISOString(),
        contacted_at: nextStatus === "contacted" ? new Date().toISOString() : selectedInquiry.contacted_at,
        completed_at: nextStatus === "completed" ? new Date().toISOString() : selectedInquiry.completed_at,
      };
      setPortfolioInquiries((current) => current.map((item) => item.id === updated.id ? updated : item));
      setSelectedInquiry(updated);
    } catch (updateError) {
      Alert.alert(tx("requestUpdateFailed"), getUserFacingError(updateError, { locale, context: "save", fallback: tx("updateRequestTryAgain"), operation: "update portfolio inquiry" }));
    } finally {
      setInquiryBusy(false);
    }
  };

  const removeInquiry = () => {
    if (!selectedInquiry) return;
    Alert.alert(
      tx("deleteRequestTitle"),
      tx("deleteRequestBody"),
      [
        { text: tx("cancel"), style: "cancel" },
        {
          text: tx("delete"),
          style: "destructive",
          onPress: async () => {
            setInquiryBusy(true);
            try {
              await deletePortfolioInquiry(selectedInquiry.id);
              setPortfolioInquiries((current) => current.filter((item) => item.id !== selectedInquiry.id));
              setSelectedInquiry(null);
              setInquiryDetailVisible(false);
            } catch (deleteError) {
              Alert.alert(tx("deleteFailed"), getUserFacingError(deleteError, { locale, context: "delete", fallback: tx("deleteRequestFailed"), operation: "delete portfolio inquiry" }));
            } finally {
              setInquiryBusy(false);
            }
          },
        },
      ],
    );
  };

  const callInquiryPhone = () => {
    if (!selectedInquiry?.phone) return;
    const number = normalizePhoneForCall(selectedInquiry.phone);
    if (!number) return;
    void Linking.openURL("tel:" + number).catch(() => {
      Alert.alert(tx("callFailed"));
    });
  };

  const openOrder = async (order: OfficialOrder) => {
    setSelectedOrder(order);
    setDetailVisible(true);
    if (order.status !== "new") return;
    setBusy(true);
    try {
      await updateOfficialOrderStatus(order.id, "processing");
      const updated = { ...order, status: "processing" as const, updated_at: new Date().toISOString() };
      setOrders((current) => current.map((item) => item.id === order.id ? updated : item));
      setSelectedOrder(updated);
    } catch (updateError) {
      Alert.alert(tx("updateOrderFailed"), getUserFacingError(updateError, { locale, context: "save", fallback: tx("completeOrderFailed"), operation: "open official order" }));
    } finally {
      setBusy(false);
    }
  };

  const markCompleted = async () => {
    if (!selectedOrder) return;
    setBusy(true);
    try {
      await updateOfficialOrderStatus(selectedOrder.id, "completed");
      const updated = { ...selectedOrder, status: "completed" as const, updated_at: new Date().toISOString() };
      setOrders((current) => current.map((item) => item.id === selectedOrder.id ? updated : item));
      setSelectedOrder(updated);
    } catch (updateError) {
      Alert.alert(tx("updateOrderFailed"), getUserFacingError(updateError, { locale, context: "save", fallback: tx("completeOrderFailed"), operation: "complete official order" }));
    } finally {
      setBusy(false);
    }
  };

  const removeOrder = () => {
    if (!selectedOrder || selectedOrder.status !== "completed") return;
    Alert.alert(
      tx("deleteOrderTitle"),
      tx("deleteOrderBody"),
      [
        { text: tx("cancel"), style: "cancel" },
        {
          text: tx("deletePermanently"),
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await deleteOfficialOrder(selectedOrder.id);
              setOrders((current) => current.filter((item) => item.id !== selectedOrder.id));
              setSelectedOrder(null);
              setDetailVisible(false);
            } catch (deleteError) {
              Alert.alert(tx("deleteFailed"), getUserFacingError(deleteError, { locale, context: "delete", fallback: tx("deleteOrderFailed"), operation: "delete official order" }));
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const callCustomer = () => {
    if (!selectedOrder?.customer_phone) return;
    const number = normalizePhoneForCall(selectedOrder.customer_phone);
    if (!number) return;
    void Linking.openURL("tel:" + number).catch(() => {
      Alert.alert(tx("callFailed"));
    });
  };

  const setupTelegramBot = async () => {
    setSettingUpTelegram(true);
    try {
      const result = await setupOfficialTelegramBot();
      Alert.alert(
        tx("botReady"),
        (result.botUsername ? "@" + result.botUsername + " · " : "") + tx("botButtonsInstalled"),
      );
    } catch (setupError) {
      Alert.alert(tx("botSetupFailed"), getUserFacingError(setupError, { locale, context: "save", fallback: tx("botSetupError"), operation: "configure Telegram bot" }));
    } finally {
      setSettingUpTelegram(false);
    }
  };

  const sendTelegramTest = async () => {
    setTestingTelegram(true);
    try {
      await testOfficialTelegram();
      Alert.alert(tx("telegramConnected"), tx("telegramDelivered"));
    } catch (testError) {
      Alert.alert(tx("telegramTestFailed"), getUserFacingError(testError, { locale, context: "send", fallback: tx("telegramTestError"), operation: "send Telegram test notification" }));
    } finally {
      setTestingTelegram(false);
    }
  };

  if (loading) {
    return <View style={lumoStyles.center}><ActivityIndicator size="large" color={colors.accentStrong} /><Text style={lumoStyles.muted}>{tx("loading")}</Text></View>;
  }

  if (!isManager) {
    return (
      <View style={lumoStyles.center}>
        <Ionicons name="lock-closed-outline" size={28} color={colors.accentStrong} />
        <Text style={lumoStyles.title}>{tx("accessRestricted")}</Text>
        <Text style={lumoStyles.muted}>{tx("rolesOnly")}</Text>
        <Pressable onPress={() => router.back()} style={lumoStyles.primaryButton}><Text style={lumoStyles.primaryButtonText}>{tx("goBack")}</Text></Pressable>
      </View>
    );
  }

  return (
    <View style={lumoStyles.root}>
      <View style={lumoStyles.header}>
        <Pressable onPress={() => router.back()} style={lumoStyles.headerIcon} hitSlop={8}>
          <Ionicons name="arrow-back" size={19} color={colors.text} />
        </Pressable>
        <View style={lumoStyles.headerCopy}>
          <Text style={lumoStyles.eyebrow}>LUMO ORIGINALS</Text>
          <Text style={lumoStyles.title}>{tx("headerTitle")}</Text>
        </View>
        <Pressable onPress={() => void load(true)} style={lumoStyles.headerIcon} accessibilityLabel={tx("refreshOrders")}>
          {refreshing ? <ActivityIndicator size="small" color={colors.accentStrong} /> : <Ionicons name="refresh" size={18} color={colors.accentStrong} />}
        </Pressable>
      </View>

      <View style={lumoStyles.summaryRow}>
        <View style={lumoStyles.summaryCard}>
          <Text style={lumoStyles.summaryValue}>{newOrders.length}</Text>
          <Text style={lumoStyles.summaryLabel}>{tx("newOrders")}</Text>
        </View>
        <View style={lumoStyles.summaryCard}>
          <Text style={lumoStyles.summaryValue}>{pastOrders.length}</Text>
          <Text style={lumoStyles.summaryLabel}>{tx("orders")}</Text>
        </View>
        <View style={lumoStyles.summaryCard}>
          <Text style={lumoStyles.summaryValue}>{orders.filter((item) => item.status === "completed").length}</Text>
          <Text style={lumoStyles.summaryLabel}>{tx("completed")}</Text>
        </View>
      </View>

      <Pressable
        onPress={() => void setupTelegramBot()}
        disabled={settingUpTelegram}
        style={[lumoStyles.telegramTestButton, settingUpTelegram && lumoStyles.disabled]}
      >
        {settingUpTelegram ? <ActivityIndicator size="small" color={colors.accentStrong} /> : <Ionicons name="settings-outline" size={15} color={colors.accentStrong} />}
        <Text style={lumoStyles.telegramTestText}>{settingUpTelegram ? tx("setupInProgress") : tx("setupTelegram")}</Text>
      </Pressable>

      <Pressable
        onPress={() => void sendTelegramTest()}
        disabled={testingTelegram}
        style={[lumoStyles.telegramTestButton, lumoStyles.telegramTestSecondary, testingTelegram && lumoStyles.disabled]}
      >
        {testingTelegram ? <ActivityIndicator size="small" color={colors.muted} /> : <Ionicons name="paper-plane-outline" size={14} color={colors.muted} />}
        <Text style={lumoStyles.telegramTestSecondaryText}>{testingTelegram ? tx("testInProgress") : tx("testTelegram")}</Text>
      </Pressable>

      <View style={lumoStyles.tabs}>
        <Pressable onPress={() => setTab("new")} style={[lumoStyles.tab, tab === "new" && lumoStyles.tabActive]}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[lumoStyles.tabText, tab === "new" && lumoStyles.tabTextActive]}>{tx("tabNew")}</Text>
          {newOrders.length > 0 ? <View style={lumoStyles.countPill}><Text style={lumoStyles.countText}>{newOrders.length}</Text></View> : null}
        </Pressable>
        <Pressable onPress={() => setTab("orders")} style={[lumoStyles.tab, tab === "orders" && lumoStyles.tabActive]}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[lumoStyles.tabText, tab === "orders" && lumoStyles.tabTextActive]}>{tx("tabOrders")}</Text>
        </Pressable>
        <Pressable onPress={() => setTab("portfolio")} style={[lumoStyles.tab, tab === "portfolio" && lumoStyles.tabActive]}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[lumoStyles.tabText, tab === "portfolio" && lumoStyles.tabTextActive]}>{tx("tabPortfolio")}</Text>
          {newPortfolioInquiries.length > 0 ? <View style={lumoStyles.countPill}><Text style={lumoStyles.countText}>{newPortfolioInquiries.length}</Text></View> : null}
        </Pressable>
      </View>

      {error ? (
        <View style={lumoStyles.errorPanel}>
          <Text style={lumoStyles.errorTitle}>{tx("loadFailed")}</Text>
          <Text style={lumoStyles.muted}>{error}</Text>
          <Pressable onPress={() => void load(true)} style={lumoStyles.retryButton}><Text style={lumoStyles.retryText}>{tx("retry")}</Text></Pressable>
        </View>
      ) : tab === "portfolio" ? (
        <ScrollView contentContainerStyle={lumoStyles.listContent} showsVerticalScrollIndicator={false}>
          {portfolioInquiries.length ? portfolioInquiries.map((inquiry) => (
            <Pressable
              key={inquiry.id}
              onPress={() => openInquiry(inquiry)}
              style={({ pressed }) => [lumoStyles.orderCard, pressed && lumoStyles.cardPressed]}
            >
              <View style={lumoStyles.orderTop}>
                <Text style={lumoStyles.orderNumber}>{tx("portfolioRequest")}</Text>
                <View style={[lumoStyles.statusPill, inquiry.status === "completed" ? lumoStyles.statusCompleted : inquiry.status === "contacted" ? lumoStyles.statusProcessing : lumoStyles.statusNew]}>
                  <Text style={lumoStyles.statusText}>{orderStatusText(locale, inquiry.status)}</Text>
                </View>
              </View>
              <Text style={lumoStyles.productName} numberOfLines={1}>{inquiry.full_name}</Text>
              <Text style={lumoStyles.customerName}>{inquiry.phone} · {inquiry.locale.toUpperCase()}</Text>
              <Text style={lumoStyles.inquiryPreview} numberOfLines={2}>{inquiry.project_description}</Text>
              <View style={lumoStyles.orderBottom}>
                <Text style={lumoStyles.orderDate}>{dateLabel(inquiry.created_at, locale)}</Text>
                <Text style={lumoStyles.orderPrice}>{tx("website")}</Text>
              </View>
            </Pressable>
          )) : (
            <View style={lumoStyles.emptyState}>
              <View style={lumoStyles.emptyIcon}><Ionicons name="documents-outline" size={28} color={colors.muted} /></View>
              <Text style={lumoStyles.emptyTitle}>{tx("noPortfolioRequests")}</Text>
              <Text style={lumoStyles.emptyText}>{tx("portfolioEmpty")}</Text>
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={lumoStyles.listContent} showsVerticalScrollIndicator={false}>
          {visibleOrders.length ? visibleOrders.map((order) => (
            <Pressable key={order.id} onPress={() => void openOrder(order)} style={({ pressed }) => [lumoStyles.orderCard, pressed && lumoStyles.cardPressed]}>
              <View style={lumoStyles.orderTop}>
                <Text style={lumoStyles.orderNumber}>{tx("orderNumber")}{order.id}</Text>
                <View style={[lumoStyles.statusPill, order.status === "completed" ? lumoStyles.statusCompleted : order.status === "processing" ? lumoStyles.statusProcessing : lumoStyles.statusNew]}>
                  <Text style={lumoStyles.statusText}>{orderStatusText(locale, order.status)}</Text>
                </View>
              </View>
              <Text style={lumoStyles.productName} numberOfLines={1}>{order.product_name}</Text>
              <Text style={lumoStyles.customerName}>{order.customer_name} · {order.customer_phone}</Text>
              <View style={lumoStyles.orderBottom}>
                <Text style={lumoStyles.orderDate}>{dateLabel(order.created_at, locale)}</Text>
                <Text style={lumoStyles.orderPrice}>{price(order.subtotal, order.currency, locale)}</Text>
              </View>
            </Pressable>
          )) : (
            <View style={lumoStyles.emptyState}>
              <View style={lumoStyles.emptyIcon}><Ionicons name={tab === "new" ? "mail-open-outline" : "receipt-outline"} size={28} color={colors.muted} /></View>
              <Text style={lumoStyles.emptyTitle}>{tab === "new" ? tx("noNewOrders") : tx("noOrders")}</Text>
              <Text style={lumoStyles.emptyText}>{tab === "new" ? tx("newOrdersEmpty") : tx("openedOrdersEmpty")}</Text>
            </View>
          )}
        </ScrollView>
      )}

      <Modal visible={detailVisible} transparent animationType="slide" onRequestClose={() => setDetailVisible(false)}>
        <View style={lumoStyles.modalBackdrop}>
          <View style={lumoStyles.detailSheet}>
            <View style={lumoStyles.sheetHandle} />
            <View style={lumoStyles.sheetHeader}>
              <View>
                <Text style={lumoStyles.eyebrow}>{tx("officialOrderEyebrow")}</Text>
                <Text style={lumoStyles.sheetTitle}>#{selectedOrder?.id ?? "—"}</Text>
              </View>
              <Pressable onPress={() => setDetailVisible(false)} style={lumoStyles.headerIcon}>
                <Ionicons name="close" size={19} color={colors.text} />
              </Pressable>
            </View>
            {selectedOrder ? (
              <ScrollView contentContainerStyle={lumoStyles.detailContent} showsVerticalScrollIndicator={false}>
                <View style={lumoStyles.detailProduct}>
                  <Text style={lumoStyles.detailLabel}>{tx("product")}</Text>
                  <Text style={lumoStyles.detailProductName}>{selectedOrder.product_name}</Text>
                  <Text style={lumoStyles.detailMuted}>{selectedOrder.product_sku || tx("noSku")} · {selectedOrder.variant_name || tx("standardOption")}</Text>
                  <View style={lumoStyles.priceRow}>
                    <Text style={lumoStyles.detailMuted}>{selectedOrder.quantity} × {price(selectedOrder.unit_price, selectedOrder.currency, locale)}</Text>
                    <Text style={lumoStyles.totalPrice}>{price(selectedOrder.subtotal, selectedOrder.currency, locale)}</Text>
                  </View>
                </View>

                <View style={lumoStyles.detailPanel}>
                  <Text style={lumoStyles.detailLabel}>{tx("customer")}</Text>
                  <Text style={lumoStyles.detailPrimary}>{selectedOrder.customer_name}</Text>
                  <Text style={lumoStyles.detailPhone}>{selectedOrder.customer_phone}</Text>
                  {selectedOrder.customer_address ? <Text style={lumoStyles.detailMuted}>{selectedOrder.customer_address}</Text> : null}
                  {selectedOrder.customer_note ? <Text style={lumoStyles.detailNote}>“{selectedOrder.customer_note}”</Text> : null}
                  <Pressable onPress={callCustomer} style={lumoStyles.callCustomer}>
                    <Ionicons name="call-outline" size={16} color={colors.bg} />
                    <Text style={lumoStyles.callCustomerText}>{tx("callCustomer")}</Text>
                  </Pressable>
                </View>

                <View style={lumoStyles.detailPanel}>
                  <Text style={lumoStyles.detailLabel}>{tx("orderDetails")}</Text>
                  <View style={lumoStyles.detailLine}><Text style={lumoStyles.detailMuted}>{tx("placed")}</Text><Text style={lumoStyles.detailValue}>{dateLabel(selectedOrder.created_at, locale)}</Text></View>
                  <View style={lumoStyles.detailLine}><Text style={lumoStyles.detailMuted}>{tx("status")}</Text><Text style={lumoStyles.detailValue}>{orderStatusText(locale, selectedOrder.status)}</Text></View>
                  <View style={lumoStyles.detailLine}><Text style={lumoStyles.detailMuted}>Telegram</Text><Text style={lumoStyles.detailValue}>{orderStatusText(locale, selectedOrder.notification_status)}</Text></View>
                </View>

                {selectedOrder.status !== "completed" ? (
                  <Pressable onPress={() => void markCompleted()} disabled={busy} style={[lumoStyles.completeButton, busy && lumoStyles.disabled]}>
                    {busy ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="checkmark-circle-outline" size={18} color={colors.bg} />}
                    <Text style={lumoStyles.completeButtonText}>{tx("markCompleted")}</Text>
                  </Pressable>
                ) : (
                  <Pressable onPress={removeOrder} disabled={busy} style={[lumoStyles.deleteButton, busy && lumoStyles.disabled]}>
                    <Ionicons name="trash-outline" size={17} color={colors.like} />
                    <Text style={lumoStyles.deleteButtonText}>{tx("deleteOrder")}</Text>
                  </Pressable>
                )}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={inquiryDetailVisible} transparent animationType="slide" onRequestClose={() => setInquiryDetailVisible(false)}>
        <View style={lumoStyles.modalBackdrop}>
          <View style={lumoStyles.detailSheet}>
            <View style={lumoStyles.sheetHandle} />
            <View style={lumoStyles.sheetHeader}>
              <View>
                <Text style={lumoStyles.eyebrow}>{tx("portfolioRequestEyebrow")}</Text>
                <Text style={lumoStyles.sheetTitle}>{tx("inquiryTitle")}</Text>
              </View>
              <Pressable onPress={() => setInquiryDetailVisible(false)} style={lumoStyles.headerIcon}>
                <Ionicons name="close" size={19} color={colors.text} />
              </Pressable>
            </View>
            {selectedInquiry ? (
              <ScrollView contentContainerStyle={lumoStyles.detailContent} showsVerticalScrollIndicator={false}>
                <View style={lumoStyles.detailPanel}>
                  <Text style={lumoStyles.detailLabel}>{tx("contact")}</Text>
                  <Text style={lumoStyles.detailPrimary}>{selectedInquiry.full_name}</Text>
                  <Text style={lumoStyles.detailPhone}>{selectedInquiry.phone}</Text>
                  <View style={lumoStyles.detailLine}>
                    <Text style={lumoStyles.detailMuted}>{tx("status")}</Text>
                    <Text style={lumoStyles.detailValue}>{orderStatusText(locale, selectedInquiry.status)}</Text>
                  </View>
                  <View style={lumoStyles.detailLine}>
                    <Text style={lumoStyles.detailMuted}>{tx("language")}</Text>
                    <Text style={lumoStyles.detailValue}>{selectedInquiry.locale.toUpperCase()}</Text>
                  </View>
                  <View style={lumoStyles.detailLine}>
                    <Text style={lumoStyles.detailMuted}>{tx("received")}</Text>
                    <Text style={lumoStyles.detailValue}>{dateLabel(selectedInquiry.created_at, locale)}</Text>
                  </View>
                  <Pressable onPress={callInquiryPhone} style={lumoStyles.callCustomer}>
                    <Ionicons name="call-outline" size={16} color={colors.bg} />
                    <Text style={lumoStyles.callCustomerText}>{tx("callClient")}</Text>
                  </Pressable>
                </View>

                <View style={lumoStyles.detailPanel}>
                  <Text style={lumoStyles.detailLabel}>{tx("projectDescription")}</Text>
                  <Text style={lumoStyles.inquiryDescription}>{selectedInquiry.project_description}</Text>
                </View>

                {selectedInquiry.status === "new" ? (
                  <Pressable
                    onPress={() => void updateInquiry("contacted")}
                    disabled={inquiryBusy}
                    style={[lumoStyles.completeButton, inquiryBusy && lumoStyles.disabled]}
                  >
                    {inquiryBusy ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="chatbubble-ellipses-outline" size={17} color={colors.bg} />}
                    <Text style={lumoStyles.completeButtonText}>{tx("markContacted")}</Text>
                  </Pressable>
                ) : selectedInquiry.status === "contacted" ? (
                  <Pressable
                    onPress={() => void updateInquiry("completed")}
                    disabled={inquiryBusy}
                    style={[lumoStyles.completeButton, inquiryBusy && lumoStyles.disabled]}
                  >
                    {inquiryBusy ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="checkmark-circle-outline" size={18} color={colors.bg} />}
                    <Text style={lumoStyles.completeButtonText}>{tx("markCompleted")}</Text>
                  </Pressable>
                ) : null}

                <Pressable onPress={removeInquiry} disabled={inquiryBusy} style={[lumoStyles.deleteButton, inquiryBusy && lumoStyles.disabled]}>
                  <Ionicons name="trash-outline" size={17} color={colors.like} />
                  <Text style={lumoStyles.deleteButtonText}>{tx("deleteRequest")}</Text>
                </Pressable>
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingTop: 10 },
  header: { minHeight: 54, paddingHorizontal: 17, flexDirection: "row", alignItems: "center", gap: 11 },
  headerIcon: { width: 38, height: 38, borderRadius: 11, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.dim, fontSize: 8, fontWeight: "900", letterSpacing: 1.5 },
  title: { color: colors.text, fontSize: 19, fontWeight: "900", letterSpacing: -0.5 },
  muted: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: "center" },
  summaryRow: { flexDirection: "row", gap: 8, paddingHorizontal: 17, marginTop: 15 },
  summaryCard: { flex: 1, paddingVertical: 13, paddingHorizontal: 11, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 4 },
  summaryValue: { color: colors.text, fontSize: 20, fontWeight: "900" },
  summaryLabel: { color: colors.dim, fontSize: 7, fontWeight: "900", letterSpacing: 1 },
  telegramTestButton: { minHeight: 38, marginHorizontal: 17, marginTop: 11, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  telegramTestText: { color: colors.accentStrong, fontSize: 8, fontWeight: "900", letterSpacing: 0.8 },
  telegramTestSecondary: { minHeight: 33, marginTop: 6, backgroundColor: "transparent" },
  telegramTestSecondaryText: { color: colors.muted, fontSize: 7, fontWeight: "800", letterSpacing: 0.6 },
  tabs: { flexDirection: "row", marginHorizontal: 17, marginTop: 16, padding: 4, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 4 },
  tab: { flex: 1, minHeight: 39, paddingHorizontal: 10, borderRadius: 9, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7 },
  tabActive: { backgroundColor: colors.accent },
  tabText: { color: colors.muted, fontSize: 9, fontWeight: "900", letterSpacing: 0.7 },
  tabTextActive: { color: colors.bg },
  countPill: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  countText: { color: colors.accentStrong, fontSize: 8, fontWeight: "900" },
  listContent: { padding: 17, paddingTop: 13, paddingBottom: 35, gap: 10, flexGrow: 1 },
  orderCard: { padding: 14, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 7 },
  cardPressed: { opacity: 0.8 },
  orderTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  orderNumber: { color: colors.dim, fontSize: 8, fontWeight: "900", letterSpacing: 1.1 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7 },
  statusNew: { backgroundColor: "rgba(228,180,91,0.13)" },
  statusProcessing: { backgroundColor: "rgba(117,157,204,0.13)" },
  statusCompleted: { backgroundColor: "rgba(91,166,125,0.13)" },
  statusText: { color: colors.text, fontSize: 7, fontWeight: "900", letterSpacing: 0.6 },
  productName: { color: colors.text, fontSize: 13, fontWeight: "900" },
  customerName: { color: colors.muted, fontSize: 9 },
  inquiryPreview: { color: colors.muted, fontSize: 10, lineHeight: 16 },
  inquiryDescription: { color: colors.text, fontSize: 11, lineHeight: 19, flexShrink: 1 },
  orderBottom: { marginTop: 4, paddingTop: 9, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9 },
  orderDate: { color: colors.dim, fontSize: 8 },
  orderPrice: { color: colors.accentStrong, fontSize: 12, fontWeight: "900" },
  emptyState: { minHeight: 260, alignItems: "center", justifyContent: "center", padding: 24, borderRadius: 17, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", gap: 9 },
  emptyIcon: { width: 57, height: 57, borderRadius: 19, backgroundColor: colors.surfaceRaised, alignItems: "center", justifyContent: "center" },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: "900" },
  emptyText: { color: colors.muted, fontSize: 10, lineHeight: 16, textAlign: "center", maxWidth: 280 },
  errorPanel: { margin: 17, padding: 17, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 8, alignItems: "center" },
  errorTitle: { color: colors.text, fontSize: 13, fontWeight: "900" },
  retryButton: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.surfaceRaised, borderRadius: 9 },
  retryText: { color: colors.accentStrong, fontSize: 9, fontWeight: "900" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.7)" },
  detailSheet: { maxHeight: "90%", backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 17, paddingTop: 10, paddingBottom: 25 },
  sheetHandle: { alignSelf: "center", width: 38, height: 4, borderRadius: 2, backgroundColor: colors.dim, marginBottom: 12 },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sheetTitle: { color: colors.text, fontSize: 22, fontWeight: "900" },
  detailContent: { paddingBottom: 15, gap: 11 },
  detailProduct: { padding: 13, borderRadius: 13, backgroundColor: colors.surfaceRaised, gap: 6 },
  detailLabel: { color: colors.dim, fontSize: 8, fontWeight: "900", letterSpacing: 1.1 },
  detailProductName: { color: colors.text, fontSize: 14, fontWeight: "900" },
  detailMuted: { color: colors.muted, fontSize: 9, lineHeight: 15 },
  priceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 3, gap: 10 },
  totalPrice: { color: colors.accentStrong, fontSize: 15, fontWeight: "900" },
  detailPanel: { padding: 13, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 7 },
  detailPrimary: { color: colors.text, fontSize: 13, fontWeight: "900" },
  detailPhone: { color: colors.accentStrong, fontSize: 11, fontWeight: "800" },
  detailNote: { color: colors.muted, fontSize: 10, lineHeight: 16, fontStyle: "italic" },
  callCustomer: { alignSelf: "flex-start", minHeight: 36, paddingHorizontal: 12, borderRadius: 9, backgroundColor: colors.accent, flexDirection: "row", alignItems: "center", gap: 7, marginTop: 4 },
  callCustomerText: { color: colors.bg, fontSize: 8, fontWeight: "900", letterSpacing: 0.7 },
  detailLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  detailValue: { color: colors.text, fontSize: 9, fontWeight: "800" },
  completeButton: { minHeight: 44, borderRadius: 11, backgroundColor: colors.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4 },
  completeButtonText: { color: colors.bg, fontSize: 9, fontWeight: "900", letterSpacing: 0.7 },
  deleteButton: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: "rgba(220,95,95,0.32)", backgroundColor: "rgba(220,95,95,0.08)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4 },
  deleteButtonText: { color: colors.like, fontSize: 9, fontWeight: "900", letterSpacing: 0.7 },
  primaryButton: { minHeight: 39, paddingHorizontal: 13, borderRadius: 10, backgroundColor: colors.accent, justifyContent: "center", marginTop: 6 },
  primaryButtonText: { color: colors.bg, fontSize: 10, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 25, backgroundColor: colors.bg, gap: 11 },
});