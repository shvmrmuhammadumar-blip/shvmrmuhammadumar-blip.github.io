const PROFILE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getLumoProfileIdFromQr(rawValue) {
  if (typeof rawValue !== 'string') return null;
  const value = rawValue.trim();
  if (!value) return null;

  try {
    const url = new URL(value);
    const protocol = url.protocol.toLowerCase();
    if (protocol !== 'lumo:' && protocol !== 'https:' && protocol !== 'http:') {
      return null;
    }

    const host = url.hostname.toLowerCase();
    const hostBasedId = protocol === 'lumo:' && host === 'user'
      ? url.pathname.match(/^\/([0-9a-f-]{36})\/?$/i)?.[1]
      : null;
    const pathBasedId = url.pathname.match(/^\/user\/([0-9a-f-]{36})\/?$/i)?.[1];
    const id = hostBasedId ?? pathBasedId ?? null;

    return id && PROFILE_UUID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

module.exports = { getLumoProfileIdFromQr };
