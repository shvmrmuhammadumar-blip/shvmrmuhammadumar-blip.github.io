export type UserFacingErrorContext =
  | 'auth'
  | 'load'
  | 'save'
  | 'upload'
  | 'send'
  | 'delete'
  | 'permission'
  | 'generic';

export type UserFacingErrorLocale = 'uz' | 'en' | 'ru';

type UserFacingErrorOptions = {
  context?: UserFacingErrorContext;
  fallback?: string;
  locale?: UserFacingErrorLocale;
  operation?: string;
};

let activeLocale: UserFacingErrorLocale = 'uz';

const copy: Record<UserFacingErrorLocale, Record<string, string>> = {
  uz: {
    connection: 'Internetga ulanishda muammo. Internetingizni tekshirib, qayta urinib ko‘ring.',
    server: 'LUMO serveri hozir javob bermayapti. Birozdan keyin qayta urinib ko‘ring.',
    invalidCredentials: 'Email yoki parol noto‘g‘ri.',
    confirmEmail: 'Davom etishdan oldin email manzilingizni tasdiqlang.',
    rateLimit: 'Juda ko‘p urinish bo‘ldi. Biroz kutib, qayta urinib ko‘ring.',
    session: 'Seansingiz muddati tugagan. Hisobingizga qayta kiring.',
    permission: 'Bu amalni bajarish uchun ruxsatingiz yetarli emas.',
    fileTooLarge: 'Fayl hajmi juda katta. Kichikroq fayl tanlang.',
    storage: 'Saqlash joyi yetarli emas. Joy bo‘shatib, qayta urinib ko‘ring.',
    duplicate: 'Bu ma’lumot allaqachon ishlatilgan. Boshqasini tanlang.',
    weakPassword: 'Parol talablarga javob bermaydi. Kuchliroq parol kiriting.',
    auth: 'Hisobga kirib bo‘lmadi. Ma’lumotlaringizni tekshirib, qayta urinib ko‘ring.',
    load: 'Ma’lumotlarni yuklab bo‘lmadi. Qayta urinib ko‘ring.',
    save: 'O‘zgarishlarni saqlab bo‘lmadi. Qayta urinib ko‘ring.',
    upload: 'Faylni yuklab bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring.',
    send: 'Xabar yuborilmadi. Internetni tekshirib, qayta urinib ko‘ring.',
    delete: 'Elementni o‘chirib bo‘lmadi. Qayta urinib ko‘ring.',
    generic: 'Kutilmagan xatolik yuz berdi. Qayta urinib ko‘ring.',
  },
  en: {
    connection: 'Connection problem. Check your internet connection and try again.',
    server: 'LUMO is temporarily unavailable. Please try again shortly.',
    invalidCredentials: 'The email or password is incorrect.',
    confirmEmail: 'Please confirm your email address before continuing.',
    rateLimit: 'Too many attempts. Wait a moment and try again.',
    session: 'Your session has expired. Sign in again.',
    permission: 'You do not have permission to do this.',
    fileTooLarge: 'This file is too large. Choose a smaller file.',
    storage: 'There is not enough storage space. Free up space and try again.',
    duplicate: 'This information is already in use. Choose something else.',
    weakPassword: 'Your password does not meet the requirements. Choose a stronger password.',
    auth: 'Sign-in failed. Check your details and try again.',
    load: 'This information could not be loaded. Please try again.',
    save: 'Your changes could not be saved. Please try again.',
    upload: 'The file could not be uploaded. Check your connection and try again.',
    send: 'Your message could not be sent. Check your connection and try again.',
    delete: 'This item could not be deleted. Please try again.',
    generic: 'Something went wrong. Please try again.',
  },
  ru: {
    connection: 'Проблема с подключением. Проверьте интернет и попробуйте ещё раз.',
    server: 'Сервис LUMO временно недоступен. Попробуйте немного позже.',
    invalidCredentials: 'Неверный адрес электронной почты или пароль.',
    confirmEmail: 'Подтвердите адрес электронной почты, чтобы продолжить.',
    rateLimit: 'Слишком много попыток. Подождите немного и попробуйте снова.',
    session: 'Срок действия сеанса истёк. Войдите в аккаунт снова.',
    permission: 'У вас недостаточно прав для этого действия.',
    fileTooLarge: 'Файл слишком большой. Выберите файл меньшего размера.',
    storage: 'Недостаточно места для хранения. Освободите место и попробуйте снова.',
    duplicate: 'Эти данные уже используются. Выберите другие.',
    weakPassword: 'Пароль не соответствует требованиям. Выберите более надёжный пароль.',
    auth: 'Не удалось войти. Проверьте данные и попробуйте снова.',
    load: 'Не удалось загрузить данные. Попробуйте ещё раз.',
    save: 'Не удалось сохранить изменения. Попробуйте ещё раз.',
    upload: 'Не удалось загрузить файл. Проверьте подключение и попробуйте снова.',
    send: 'Не удалось отправить сообщение. Проверьте подключение и попробуйте снова.',
    delete: 'Не удалось удалить элемент. Попробуйте ещё раз.',
    generic: 'Произошла ошибка. Попробуйте ещё раз.',
  },
};

const contextKey: Record<UserFacingErrorContext, string> = {
  auth: 'auth',
  load: 'load',
  save: 'save',
  upload: 'upload',
  send: 'send',
  delete: 'delete',
  permission: 'permission',
  generic: 'generic',
};

export function setUserFacingErrorLocale(locale: UserFacingErrorLocale) {
  activeLocale = locale;
}

function readError(error: unknown) {
  if (typeof error === 'string') return { message: error, code: '', status: '' };
  if (!error || typeof error !== 'object') return { message: '', code: '', status: '' };

  const value = error as Record<string, unknown>;
  return {
    message: typeof value.message === 'string' ? value.message : '',
    code: typeof value.code === 'string' || typeof value.code === 'number' ? String(value.code) : '',
    status: typeof value.status === 'string' || typeof value.status === 'number' ? String(value.status) : '',
  };
}

export function getUserFacingError(error: unknown, options: UserFacingErrorOptions = {}): string {
  const locale = options.locale ?? activeLocale;
  const words = copy[locale] ?? copy.en;
  const context = options.context ?? 'generic';
  const { message, code, status } = readError(error);
  const source = `${message} ${code} ${status}`.trim();
  const value = source.toLowerCase();
  const logTechnicalError = () => {
    console.error('[LUMO]', options.operation ?? context, error);
  };

  let key: string | null = null;

  if (/too many requests|rate.?limit|over.?request.?rate|429|too many attempts/.test(value)) key = 'rateLimit';
  else if (/email.*not confirmed|email not verified|email_not_confirmed|confirm.*email/.test(value)) key = 'confirmEmail';
  else if (/invalid login credentials|invalid_credentials|invalid email or password|wrong password|invalid password/.test(value)) key = 'invalidCredentials';
  else if (/already registered|user already exists|duplicate key|unique constraint|23505/.test(value)) key = 'duplicate';
  else if (/password.*(weak|short|at least|minimum)|weak_password|password should/.test(value)) key = 'weakPassword';
  else if (/failed to fetch|network request failed|networkerror|load failed|fetch failed|offline|internet disconnected|connection refused|connection reset|econn|enotfound|eai_again|dns|socket hang up|timed? out|timeout|unreachable/.test(value)) key = 'connection';
  else if (/jwt expired|token expired|refresh token|session.*expired|invalid jwt|\b401\b|unauthorized/.test(value)) key = 'session';
  else if (/row.level security|permission denied|not authorized|forbidden|access denied|\b403\b/.test(value)) key = 'permission';
  else if (/payload too large|file too large|maximum file size|entity too large|\b413\b|file size limit/.test(value)) key = 'fileTooLarge';
  else if (/storage.*(full|quota)|quota exceeded|insufficient storage|no space left/.test(value)) key = 'storage';
  else if (/\b(500|502|503|504)\b|internal server error|service unavailable|bad gateway|gateway timeout/.test(value)) key = 'server';

  if (key) {
    logTechnicalError();
    return words[key];
  }

  const looksTechnical =
    !message ||
    /supabase|postgrest|postgres|sqlstate|row.level security|violates|constraint|schema cache|typeerror|referenceerror|syntaxerror|authapierror|storageapierror|functionshttp|\bhttps?:\/\/|\bstatus\s*code\b|\bcode\s*[:=]|\b(error|exception)\s*:/i.test(message) ||
    !!code ||
    !!status;

  if (looksTechnical) {
    logTechnicalError();
    return options.fallback ?? words[contextKey[context]];
  }

  return message.trim();
}
