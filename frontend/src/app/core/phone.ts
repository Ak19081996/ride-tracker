/**
 * Cleans a typed phone number the same way the Java backend does:
 * keeps a leading + and the digits. Returns null for empty input and
 * undefined when the number doesn't look right (7–15 digits).
 */
export function normalizePhone(raw: string | null | undefined): string | null | undefined {
  const s = (raw ?? '').trim();
  if (!s) return null;
  if (!/^\+?[0-9 ()\-.]+$/.test(s)) return undefined;
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return undefined;
  return (s.startsWith('+') ? '+' : '') + digits;
}

/** "+919847012345" → "+91 98470 12345", "9847012345" → "98470 12345". */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const m = /^(\+91)?(\d{5})(\d{5})$/.exec(phone);
  if (m) return [m[1], m[2], m[3]].filter(Boolean).join(' ');
  return phone;
}
