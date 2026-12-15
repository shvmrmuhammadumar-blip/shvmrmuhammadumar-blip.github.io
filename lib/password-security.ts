import { create as createSha1 } from 'node-forge/lib/sha1';

const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const REQUEST_TIMEOUT_MS = 12_000;
const SHA1_HEX_PATTERN = /^[A-F0-9]{40}$/i;
const RANGE_ENTRY_PATTERN = /^([A-F0-9]{35}):(\d+)$/i;

export class PasswordSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PasswordSecurityError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

const LEAKED_PASSWORD_MESSAGE =
  'This password has appeared in known data breaches. Choose a different password.';
const CHECK_UNAVAILABLE_MESSAGE =
  "We couldn't verify this password's security right now. Check your connection and try again.";

function sha1Hex(value: string): string {
  const digest = createSha1();
  digest.update(value, 'utf8');
  return digest.digest().toHex().toUpperCase();
}

/**
 * Rejects passwords found in HIBP's Pwned Passwords corpus.
 * Only the first five SHA-1 hash characters are sent to HIBP (k-anonymity).
 * The raw password and full hash stay on the device.
 */
export async function assertPasswordNotLeaked(password: string): Promise<void> {
  if (typeof password !== 'string' || password.length === 0) {
    throw new PasswordSecurityError(CHECK_UNAVAILABLE_MESSAGE);
  }

  const hash = sha1Hex(password);
  if (!SHA1_HEX_PATTERN.test(hash)) {
    throw new PasswordSecurityError(CHECK_UNAVAILABLE_MESSAGE);
  }

  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timeout = setTimeout(() => controller?.abort(), REQUEST_TIMEOUT_MS);

  let responseText: string;
  try {
    const response = await fetch(`${HIBP_RANGE_URL}${prefix}`, {
      method: 'GET',
      headers: {
        Accept: 'text/plain',
        'Add-Padding': 'true',
      },
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response.ok) {
      throw new Error('Password range request failed.');
    }

    responseText = await response.text();
  } catch {
    throw new PasswordSecurityError(CHECK_UNAVAILABLE_MESSAGE);
  } finally {
    clearTimeout(timeout);
  }

  let validEntries = 0;
  for (const line of responseText.split(/\r?\n/)) {
    const match = RANGE_ENTRY_PATTERN.exec(line.trim());
    if (!match) continue;

    const count = Number(match[2]);
    if (!Number.isSafeInteger(count) || count < 0) continue;
    validEntries += 1;

    if (match[1].toUpperCase() === suffix && count > 0) {
      throw new PasswordSecurityError(LEAKED_PASSWORD_MESSAGE);
    }
  }

  if (validEntries === 0) {
    throw new PasswordSecurityError(CHECK_UNAVAILABLE_MESSAGE);
  }
}
