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
// Priced gifts (tabs کلاسیک / خوراکی / اشیاء) charge the SENDER coins;
// the coins go nowhere (a sink) and the recipient receives nothing.
// id is what travels over the wire; emoji is what the table shows.
// The 18 priced کلاسیک items are the exact list from the rebuild
// contract (football 50 … ashtray 6000); the خوراکی/اشیاء items are
// extra cosmetic gifts in the same spirit.
export const GIFTS = [
  // Free classics (price 0).
  { id: 'flower', emoji: '🌹', fa: 'گل', tab: 'کلاسیک', price: 0 },
  { id: 'trophy', emoji: '🏆', fa: 'جام', tab: 'کلاسیک', price: 0 },
  { id: 'clap', emoji: '👏', fa: 'تشویق', tab: 'کلاسیک', price: 0 },
  { id: 'heart', emoji: '❤️', fa: 'قلب', tab: 'کلاسیک', price: 0 },
  { id: 'crown', emoji: '👑', fa: 'تاج', tab: 'کلاسیک', price: 0 },
  // Priced classics.
  { id: 'football', emoji: '⚽', fa: 'توپ فوتبال', tab: 'کلاسیک', price: 50 },
  { id: 'american-football', emoji: '🏈', fa: 'توپ آمریکایی', tab: 'کلاسیک', price: 75 },
  { id: 'red-car', emoji: '🚗', fa: 'ماشین قرمز', tab: 'کلاسیک', price: 100 },
  { id: 'headphones', emoji: '🎧', fa: 'هدفون', tab: 'کلاسیک', price: 150 },
  { id: 'christmas-tree', emoji: '🎄', fa: 'درخت کریسمس', tab: 'کلاسیک', price: 200 },
  { id: 'butterfly', emoji: '🦋', fa: 'پروانه', tab: 'کلاسیک', price: 300 },
  { id: 'fish', emoji: '🐟', fa: 'ماهی', tab: 'کلاسیک', price: 350 },
  { id: 'saturn', emoji: '🪐', fa: 'زحل', tab: 'کلاسیک', price: 600 },
  { id: 'rocket', emoji: '🚀', fa: 'موشک', tab: 'کلاسیک', price: 850 },
  { id: 'skateboard', emoji: '🛹', fa: 'اسکیت‌بورد', tab: 'کلاسیک', price: 1100 },
  { id: 'rose', emoji: '🌹', fa: 'رز', tab: 'کلاسیک', price: 1500 },
  { id: 'parrot', emoji: '🦜', fa: 'طوطی', tab: 'کلاسیک', price: 1900 },
  { id: 'fire-extinguisher', emoji: '🧯', fa: 'کپسول آتش‌نشانی', tab: 'کلاسیک', price: 2400 },
  { id: 'cash-stack', emoji: '💵', fa: 'پول نقد', tab: 'کلاسیک', price: 2900 },
  { id: 'trophy-gold', emoji: '🏆', fa: 'جام طلایی', tab: 'کلاسیک', price: 3500 },
  { id: 'medal', emoji: '🎖', fa: 'مدال', tab: 'کلاسیک', price: 4100 },
  { id: 'hookah', emoji: '💨', fa: 'قلیان', tab: 'کلاسیک', price: 5000 },
  { id: 'ashtray', emoji: '🚬', fa: 'زیرسیگاری', tab: 'کلاسیک', price: 6000 },
  // Food (خوراکی).
  { id: 'cake', emoji: '🎂', fa: 'کیک', tab: 'خوراکی', price: 500 },
  { id: 'coffee', emoji: '☕', fa: 'قهوه', tab: 'خوراکی', price: 250 },
  { id: 'icecream', emoji: '🍦', fa: 'بستنی', tab: 'خوراکی', price: 400 },
  { id: 'pizza', emoji: '🍕', fa: 'پیتزا', tab: 'خوراکی', price: 700 },
  { id: 'strawberry', emoji: '🍓', fa: 'توت‌فرنگی', tab: 'خوراکی', price: 350 },
  { id: 'burger', emoji: '🍔', fa: 'برگر', tab: 'خوراکی', price: 800 },
  // Objects (اشیاء).
  { id: 'watch', emoji: '⌚', fa: 'ساعت', tab: 'اشیاء', price: 1200 },
  { id: 'sunglasses', emoji: '🕶', fa: 'عینک آفتابی', tab: 'اشیاء', price: 900 },
  { id: 'guitar', emoji: '🎸', fa: 'گیتار', tab: 'اشیاء', price: 2500 },
  { id: 'book', emoji: '📚', fa: 'کتاب', tab: 'اشیاء', price: 600 },
  { id: 'camera', emoji: '📷', fa: 'دوربین', tab: 'اشیاء', price: 1800 },
  { id: 'golden-key', emoji: '🔑', fa: 'کلید طلایی', tab: 'اشیاء', price: 2200 },
];

// The gift catalog as sent to the client (censored room state).
export function giftCatalog() {
  return GIFTS.map((g) => ({ id: g.id, emoji: g.emoji, fa: g.fa, tab: g.tab, price: g.price }));
}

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

export const STICKERS_VIP = ['crown','trophy-gold','golden-key','medal','rocket','guitar','red-car','camera'];
