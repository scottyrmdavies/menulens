// Unlock-code check, shared by the Netlify and Vercel functions.
//
// A code is valid if EITHER
//  1. it appears in UNLOCK_CODES (comma-separated, exact match; keep this list
//     short because Netlify caps total env size at 4 KB), OR
//  2. it is a signed code: ML-AAAAA-BBBBB-CCCCC-DDDDD where the last ten
//     characters are the first 50 bits of HMAC-SHA256(UNLOCK_SECRET, first ten).
//     This lets a long list of codes (e.g. the list uploaded to Payhip as
//     pre-generated license keys) be checked with one small secret and no
//     database.
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';

// Crockford base32 without I, L, O, U: no look-alike characters for buyers.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function toBase32(bytes, length) {
  let bits = 0;
  let acc = 0;
  let out = '';
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 5 && out.length < length) {
      out += ALPHABET[(acc >>> (bits - 5)) & 31];
      bits -= 5;
    }
    acc &= (1 << bits) - 1;
  }
  return out.slice(0, length);
}

function sign(body, secret) {
  const mac = createHmac('sha256', secret).update(`menulens:${body}`).digest();
  return toBase32(mac, 10);
}

function group(text) {
  return text.match(/.{5}/g).join('-');
}

export function makeCode(secret) {
  const body = toBase32(randomBytes(7), 10);
  return `ML-${group(body + sign(body, secret))}`;
}

function normalize(input) {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/\s+/g, '').toUpperCase();
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function isValidCode(input, env = process.env) {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (raw.length < 6 || raw.length > 100) return false;

  const listed = (env.UNLOCK_CODES || '').split(',').map((c) => c.trim()).filter(Boolean);
  if (listed.some((c) => safeEqual(c, raw))) return true;

  const secret = env.UNLOCK_SECRET;
  if (!secret) return false;
  const code = normalize(raw);
  const match = /^ML-?([0-9A-Z]{5})-?([0-9A-Z]{5})-?([0-9A-Z]{5})-?([0-9A-Z]{5})$/.exec(code);
  if (!match) return false;
  const body = match[1] + match[2];
  return safeEqual(match[3] + match[4], sign(body, secret));
}
