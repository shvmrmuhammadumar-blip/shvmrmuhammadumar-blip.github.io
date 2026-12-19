import type { Locale } from "./preferences";

const copy = {
  loading: {
    uz: "Buyurtmalar yuklanmoqda…",
    en: "Loading orders…",
    ru: "Загрузка заказов…",
  },
  accessRestricted: {
    uz: "Kirish cheklangan",
    en: "Access restricted",
    ru: "Доступ ограничен",
  },
  rolesOnly: {
    uz: "Buyurtmalarni faqat LUMO egalari, administratorlari va dasturchilari boshqara oladi.",
    en: "Order management is available to LUMO Owners, Admins and Developers.",
    ru: "Управление заказами доступно владельцам, администраторам и разработчикам LUMO.",
  },
  goBack: { uz: "Orqaga", en: "Go back", ru: "Назад" },
  headerTitle: { uz: "Buyurtmalar boshqaruvi", en: "Order management", ru: "Управление заказами" },
  refreshOrders: { uz: "Buyurtmalarni yangilash", en: "Refresh orders", ru: "Обновить заказы" },
  newOrders: { uz: "YANGI BUYURTMALAR", en: "NEW ORDERS", ru: "НОВЫЕ ЗАКАЗЫ" },
  orders: { uz: "BUYURTMALAR", en: "ORDERS", ru: "ЗАКАЗЫ" },
  completed: { uz: "BAJARILGAN", en: "COMPLETED", ru: "ЗАВЕРШЕНО" },
  setupInProgress: { uz: "BOT BUYRUQLARI O‘RNATILMOQDA…", en: "INSTALLING BOT COMMANDS…", ru: "УСТАНОВКА КОМАНД БОТА…" },
  setupTelegram: { uz: "TELEGRAM TUGMALARINI O‘RNATISH / YANGILASH", en: "INSTALL / REFRESH TELEGRAM BUTTONS", ru: "УСТАНОВИТЬ / ОБНОВИТЬ КНОПКИ TELEGRAM" },
  testInProgress: { uz: "TEKSHIRILMOQDA…", en: "CHECKING…", ru: "ПРОВЕРКА…" },
  testTelegram: { uz: "TELEGRAM XABARINI SINASH", en: "TEST TELEGRAM NOTIFICATION", ru: "ПРОВЕРИТЬ УВЕДОМЛЕНИЕ TELEGRAM" },
  tabNew: { uz: "YANGI", en: "NEW", ru: "НОВЫЕ" },
  tabOrders: { uz: "BUYURTMALAR", en: "ORDERS", ru: "ЗАКАЗЫ" },
  tabPortfolio: { uz: "PORTFOLIO", en: "PORTFOLIO", ru: "ПОРТФОЛИО" },
  loadFailed: { uz: "Buyurtmalarni yuklab bo‘lmadi", en: "Could not load orders", ru: "Не удалось загрузить заказы" },
  retry: { uz: "Qayta urinish", en: "Try again", ru: "Повторить" },
  portfolioRequest: { uz: "PORTFOLIO SO‘ROVI", en: "PORTFOLIO REQUEST", ru: "ЗАПРОС ИЗ ПОРТФОЛИО" },
  website: { uz: "SAYT", en: "WEBSITE", ru: "САЙТ" },
  noPortfolioRequests: { uz: "Hozircha portfolio so‘rovlari yo‘q", en: "No portfolio requests yet", ru: "Пока нет заявок из портфолио" },
  portfolioEmpty: { uz: "Portfolio saytingizdan yuborilgan sayt va hamkorlik so‘rovlari shu yerda ko‘rinadi.", en: "Website and collaboration inquiries from your portfolio will appear here.", ru: "Заявки на сайты и сотрудничество из вашего портфолио будут отображаться здесь." },
  orderNumber: { uz: "BUYURTMA №", en: "ORDER #", ru: "ЗАКАЗ №" },
  noNewOrders: { uz: "Yangi buyurtmalar yo‘q", en: "No new orders yet", ru: "Новых заказов пока нет" },
  noOrders: { uz: "Hozircha buyurtmalar yo‘q", en: "No orders yet", ru: "Заказов пока нет" },
  newOrdersEmpty: { uz: "Yangi mijoz buyurtmalari avtomatik ravishda shu yerda ko‘rinadi.", en: "New customer orders will appear here automatically.", ru: "Новые заказы клиентов будут автоматически появляться здесь." },
  openedOrdersEmpty: { uz: "Ochilgan buyurtmalaringiz shu yerda ro‘yxatga olinadi.", en: "Orders you have opened will be listed here.", ru: "Открытые вами заказы будут отображаться здесь." },
  product: { uz: "MAHSULOT", en: "PRODUCT", ru: "ТОВАР" },
  noSku: { uz: "SKU yo‘q", en: "No SKU", ru: "Без SKU" },
  standardOption: { uz: "Standart variant", en: "Standard option", ru: "Стандартный вариант" },
  customer: { uz: "MIJOZ", en: "CUSTOMER", ru: "КЛИЕНТ" },
  callCustomer: { uz: "MIJOZGA QO‘NG‘IROQ", en: "CALL CUSTOMER", ru: "ПОЗВОНИТЬ КЛИЕНТУ" },
  orderDetails: { uz: "BUYURTMA TAFSILOTLARI", en: "ORDER DETAILS", ru: "ДЕТАЛИ ЗАКАЗА" },
  placed: { uz: "Yuborilgan", en: "Placed", ru: "Создан" },
  status: { uz: "Holat", en: "Status", ru: "Статус" },
  telegram: { uz: "Telegram", en: "Telegram", ru: "Telegram" },
  markCompleted: { uz: "BAJARILDI DEB BELGILASH", en: "MARK AS COMPLETED", ru: "ОТМЕТИТЬ КАК ВЫПОЛНЕННЫЙ" },
  deleteOrder: { uz: "BUYURTMANI O‘CHIRISH", en: "DELETE ORDER", ru: "УДАЛИТЬ ЗАКАЗ" },
  officialOrderEyebrow: { uz: "LUMO / BUYURTMA", en: "LUMO / ORDER", ru: "LUMO / ЗАКАЗ" },
  portfolioRequestEyebrow: { uz: "PORTFOLIO / SO‘ROV", en: "PORTFOLIO / REQUEST", ru: "ПОРТФОЛИО / ЗАЯВКА" },
  inquiryTitle: { uz: "Loyiha so‘rovi", en: "Project inquiry", ru: "Заявка на проект" },
  contact: { uz: "ALOQA", en: "CONTACT", ru: "КОНТАКТЫ" },
  language: { uz: "TIL", en: "LANGUAGE", ru: "ЯЗЫК" },
  received: { uz: "Qabul qilingan", en: "Received", ru: "Получено" },
  callClient: { uz: "MIJOZGA QO‘NG‘IROQ", en: "CALL CLIENT", ru: "ПОЗВОНИТЬ КЛИЕНТУ" },
  projectDescription: { uz: "LOYIHA TAVSIFI", en: "PROJECT DESCRIPTION", ru: "ОПИСАНИЕ ПРОЕКТА" },
  markContacted: { uz: "BOG‘LANILDI DEB BELGILASH", en: "MARK AS CONTACTED", ru: "ОТМЕТИТЬ КАК ОБРАБОТАННУЮ" },
  deleteRequest: { uz: "SO‘ROVNI O‘CHIRISH", en: "DELETE REQUEST", ru: "УДАЛИТЬ ЗАЯВКУ" },
  requestUpdateFailed: { uz: "So‘rov holatini yangilab bo‘lmadi", en: "Request update failed", ru: "Не удалось обновить заявку" },
  updateRequestTryAgain: { uz: "So‘rovni yangilab bo‘lmadi. Qayta urinib ko‘ring.", en: "Could not update this request. Please try again.", ru: "Не удалось обновить заявку. Попробуйте ещё раз." },
  deleteRequestTitle: { uz: "Portfolio so‘rovi o‘chirilsinmi?", en: "Delete portfolio request?", ru: "Удалить заявку из портфолио?" },
  deleteRequestBody: { uz: "Bu amal LUMO’dagi so‘rovni butunlay o‘chiradi. Uni ortga qaytarib bo‘lmaydi.", en: "This permanently deletes the inquiry from LUMO. This action cannot be undone.", ru: "Заявка будет безвозвратно удалена из LUMO. Это действие нельзя отменить." },
  cancel: { uz: "Bekor qilish", en: "Cancel", ru: "Отмена" },
  delete: { uz: "O‘chirish", en: "Delete", ru: "Удалить" },
  deletePermanently: { uz: "Butunlay o‘chirish", en: "Delete permanently", ru: "Удалить навсегда" },
  deleteFailed: { uz: "O‘chirib bo‘lmadi", en: "Delete failed", ru: "Не удалось удалить" },
  deleteRequestFailed: { uz: "So‘rovni o‘chirib bo‘lmadi. Qayta urinib ko‘ring.", en: "Could not delete this request. Please try again.", ru: "Не удалось удалить заявку. Попробуйте ещё раз." },
  deleteOrderTitle: { uz: "Buyurtma o‘chirilsinmi?", en: "Delete order?", ru: "Удалить заказ?" },
  deleteOrderBody: { uz: "Bu amal buyurtmani LUMO bazasidan butunlay o‘chiradi. Uni ortga qaytarib bo‘lmaydi.", en: "This permanently deletes the order from the LUMO database. This action cannot be undone.", ru: "Заказ будет безвозвратно удалён из базы LUMO. Это действие нельзя отменить." },
  updateOrderFailed: { uz: "Buyurtmani yangilab bo‘lmadi", en: "Could not update order", ru: "Не удалось обновить заказ" },
  completeOrderFailed: { uz: "Buyurtmani yakunlab bo‘lmadi. Qayta urinib ko‘ring.", en: "Could not complete this order. Please try again.", ru: "Не удалось завершить заказ. Попробуйте ещё раз." },
  deleteOrderFailed: { uz: "Buyurtmani o‘chirib bo‘lmadi. Qayta urinib ko‘ring.", en: "Could not delete this order. Please try again.", ru: "Не удалось удалить заказ. Попробуйте ещё раз." },
  callFailed: { uz: "Qo‘ng‘iroqni boshlash imkoni bo‘lmadi. Qurilmada qo‘ng‘iroq ilovasi borligini tekshiring.", en: "Could not start a call. Check that this device has a calling app configured.", ru: "Не удалось начать звонок. Проверьте, настроено ли на устройстве приложение для звонков." },
  botReady: { uz: "LUMO bot tayyor", en: "LUMO bot is ready", ru: "Бот LUMO готов" },
  botButtonsInstalled: { uz: "Buyurtmalar uchun uchta doimiy tugma va Telegram buyruqlari o‘rnatildi.", en: "The three persistent order buttons and Telegram commands have been installed.", ru: "Установлены три постоянные кнопки заказов и команды Telegram." },
  botSetupFailed: { uz: "Botni sozlab bo‘lmadi", en: "Bot setup failed", ru: "Не удалось настроить бота" },
  botSetupError: { uz: "Telegram botini sozlab bo‘lmadi.", en: "Could not configure the Telegram bot.", ru: "Не удалось настроить Telegram-бота." },
  telegramConnected: { uz: "Telegram ulandi", en: "Telegram connected", ru: "Telegram подключён" },
  telegramDelivered: { uz: "LUMO sinov xabari Telegram chatiga yuborildi.", en: "LUMO test notification was delivered to your Telegram chat.", ru: "Тестовое уведомление LUMO отправлено в ваш чат Telegram." },
  telegramTestFailed: { uz: "Telegram sinovi amalga oshmadi", en: "Telegram test failed", ru: "Не удалось проверить Telegram" },
  telegramTestError: { uz: "Sinov xabarini yuborib bo‘lmadi.", en: "Could not send a test message.", ru: "Не удалось отправить тестовое сообщение." },
} as const satisfies Record<string, Record<Locale, string>>;

export type OrdersCopyKey = keyof typeof copy;

export function orderText(locale: Locale, key: OrdersCopyKey): string {
  return copy[key][locale];
}

export function orderStatusText(locale: Locale, status: string): string {
  const key = status.toLowerCase();
  if (key === "new") {
    return locale === "uz" ? "YANGI" : locale === "ru" ? "НОВЫЙ" : "NEW";
  }
  if (key === "processing" || key === "contacted") {
    return locale === "uz" ? "JARAYONDA" : locale === "ru" ? "В РАБОТЕ" : key.toUpperCase();
  }
  if (key === "completed") {
    return orderText(locale, "completed");
  }
  if (key === "sent" || key === "delivered") {
    return locale === "uz" ? "YUBORILDI" : locale === "ru" ? "ОТПРАВЛЕНО" : "SENT";
  }
  if (key === "pending" || key === "queued") {
    return locale === "uz" ? "KUTILMOQDA" : locale === "ru" ? "ОЖИДАЕТ" : "PENDING";
  }
  if (key === "failed" || key === "error") {
    return locale === "uz" ? "XATOLIK" : locale === "ru" ? "ОШИБКА" : "FAILED";
  }
  return status.toUpperCase();
}
