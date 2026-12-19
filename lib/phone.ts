/**
 * Prepare a user-entered phone number for a tel: URL.
 * Keep a leading international "+" and remove spaces, brackets and separators.
 */
export function normalizePhoneForCall(value: string): string {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  return (trimmed.startsWith("+") ? "+" : "") + digits;
}
