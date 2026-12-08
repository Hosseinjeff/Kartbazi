// Shared social rules for the table: chat limits, profanity filter,
// free cosmetic gifts, and moderation constants.
// Pure module — no I/O, no sockets — so the filter is unit-testable.
// The client mirrors the gift list in public/online-app.js (keep in sync).

// Chat: at most 200 characters, at most one message per 2 seconds.
export const CHAT_MAX_LEN = 200;
export const CHAT_RATE_MS = 2000;
// Gifts: at most one gift per 5 seconds per player.
export const GIFT_RATE_MS = 5000;
// Voice signalling payloads are small JSON (SDP/ICE); 16 KB is plenty.
export const VOICE_PAYLOAD_MAX_LEN = 16 * 1024;

// Free cosmetic gifts — never coins, never convertible to anything.
// id is what travels over the wire; emoji is what the table shows.
export const GIFTS = [
  { id: 'flower', emoji: '🌹', fa: 'گل' },
  { id: 'trophy', emoji: '🏆', fa: 'جام' },
  { id: 'clap', emoji: '👏', fa: 'تشویق' },
  { id: 'heart', emoji: '❤️', fa: 'قلب' },
  { id: 'crown', emoji: '👑', fa: 'تاج' },
];

export function isGiftId(id) {
  return GIFTS.some((g) => g.id === id);
}

export function giftById(id) {
  return GIFTS.find((g) => g.id === id) || null;
}

// A small list of Persian (and a few English) bad words. The filter
// replaces whole words only — it never mangles a longer innocent word.
// Both spaced and joined forms are listed where players use both.
const BAD_WORDS = [
  'کس',
  'کص',
  'کیر',
  'کیرم',
  'کون',
  'جنده',
  'مادرجنده',
  'مادر جنده',
  'حرومزاده',
  'حروم‌زاده',
  'بی‌ناموس',
  'بیناموس',
  'بی‌ ناموس',
  'لاشی',
  'خارکسه',
  'خارکصه',
  'کسخل',
  'کس‌خل',
  'کون‌لق',
  'fuck',
  'shit',
  'bitch',
  'asshole',
];

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Word boundary for Persian text: start/end, whitespace, ZWNJ, or
// punctuation. A plain \b does not work for Persian letters. Lookarounds
// keep the boundary characters out of the match, so two bad words next
// to each other are both caught and the replacement is just '***'.
const BOUNDARY_BEFORE = String.raw`(?<=^|[\s‌.,!؟،؛:()«»"'/\-])`;
const BOUNDARY_AFTER = String.raw`(?=$|[\s‌.,!؟،؛:()«»"'/\-])`;

const BAD_PATTERNS = [...BAD_WORDS]
  // Longest first, so «کون‌لق» matches before the shorter «کون».
  .sort((a, b) => b.length - a.length)
  .map(
    (w) => new RegExp(`${BOUNDARY_BEFORE}${escapeRegExp(w)}${BOUNDARY_AFTER}`, 'gi'),
  );

// Replace every bad word with ***. Returns { text, filtered }.
export function filterProfanity(text) {
  let out = String(text);
  let filtered = false;
  for (const re of BAD_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(out)) {
      filtered = true;
      re.lastIndex = 0;
      out = out.replace(re, '***');
    }
  }
  return { text: out, filtered };
}
