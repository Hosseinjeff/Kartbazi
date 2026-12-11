// Online table — browser driver for a server room (Shelem or Hokm).
// The server owns the game: this file only renders the censored state it
// receives and sends the human's actions back over the WebSocket.
// Same 3D look, same two-tap play, same panels as the bot tables.
// Reconnect: a dropped socket rejoins the same seat with the saved token.
//
// Table UI (0.7.0 rebuild): player plates on 4 sides with avatar / coins /
// star level / gift + mic buttons, green-glow active player, push-to-talk,
// chat bar only on voice tables, prize chip, turn banner, waiting overlay
// with VS + 3-2-1 countdown, full-screen trump pick, and left drawers for
// quick chat / stickers / gifts. Defensive reads everywhere: Agent A's
// censored-state additions (per-player coins + level, cosmetics.avatar,
// mode, pot, rake, payout, gifts catalog) are used when present and the
// UI falls back gracefully when a field is absent.

import { cardId, sortHand, teamOf } from '../src/shelem.js';
import { sortHokmHand } from '../src/hokm.js';
import { mountAppearance } from './table-settings.js';
import { playTableSound, wireTableAudio } from './table-audio.js';
import {
  $,
  SUIT_FA,
  SUIT_SYMBOL,
  rankLabel,
  renderPlayerHand,
  renderBidChoices,
  trickWhoEl,
} from './table-ui.js';
import { VoiceChat } from './voice.js';
import { wsUrl, loadClientConfig } from './client-config.js';

// Voice TURN servers come from the server config (own coturn at deploy
// time; empty locally). Fetched once before the table starts, with a
// 2 s cap so a slow server never stalls the page.
const clientConfig = await loadClientConfig();

// Free gifts — mirrors the server list in src/social.js (keep in sync).
const GIFTS = [
  { id: 'flower', emoji: '🌹', fa: 'گل' },
  { id: 'trophy', emoji: '🏆', fa: 'جام' },
  { id: 'clap', emoji: '👏', fa: 'تشویق' },
  { id: 'heart', emoji: '❤️', fa: 'قلب' },
  { id: 'crown', emoji: '👑', fa: 'تاج' },
];

// Priced کلاسیک gifts — exact 18-item list from the rebuild contract.
// Used only until the server sends its own gift catalog (state.gifts);
// once the catalog arrives, the server list wins (its ids are the ones
// the server accepts).
const CLASSIC_PRICED = [
  { id: 'football', emoji: '⚽', fa: 'توپ فوتبال', price: 50 },
  { id: 'amfootball', emoji: '🏈', fa: 'توپ فوتبال آمریکایی', price: 75 },
  { id: 'redcar', emoji: '🚗', fa: 'ماشین قرمز', price: 100 },
  { id: 'headphones', emoji: '🎧', fa: 'هدفون', price: 150 },
  { id: 'tree', emoji: '🎄', fa: 'درخت کریسمس', price: 200 },
  { id: 'butterfly', emoji: '🦋', fa: 'پروانه', price: 300 },
  { id: 'fish', emoji: '🐟', fa: 'ماهی', price: 350 },
  { id: 'saturn', emoji: '🪐', fa: 'زحل', price: 600 },
  { id: 'rocket', emoji: '🚀', fa: 'موشک', price: 850 },
  { id: 'skateboard', emoji: '🛹', fa: 'اسکیت‌بورد', price: 1100 },
  { id: 'rose', emoji: '🌹', fa: 'رز', price: 1500 },
  { id: 'parrot', emoji: '🦜', fa: 'طوطی', price: 1900 },
  { id: 'extinguisher', emoji: '🧯', fa: 'کپسول آتش‌نشانی', price: 2400 },
  { id: 'cash', emoji: '💵', fa: 'دسته پول', price: 2900 },
  { id: 'trophy-gold', emoji: '🏆', fa: 'جام طلایی', price: 3500 },
  { id: 'medal', emoji: '🎖', fa: 'مدال', price: 4100 },
  { id: 'hookah', emoji: '💨', fa: 'قلیان', price: 5000 },
  { id: 'ashtray', emoji: '🚬', fa: 'زیرسیگاری', price: 6000 },
];

// Fallback خوراکی / اشیاء items (same rule: server catalog wins).
const FOOD_FALLBACK = [
  { id: 'cake', emoji: '🎂', fa: 'کیک', price: 500 },
  { id: 'pizza', emoji: '🍕', fa: 'پیتزا', price: 300 },
  { id: 'coffee', emoji: '☕', fa: 'قهوه', price: 200 },
  { id: 'icecream', emoji: '🍦', fa: 'بستنی', price: 250 },
  { id: 'burger', emoji: '🍔', fa: 'برگر', price: 400 },
  { id: 'chocolate', emoji: '🍫', fa: 'شکلات', price: 150 },
];
const OBJECT_FALLBACK = [
  { id: 'car', emoji: '🚗', fa: 'ماشین', price: 2000 },
  { id: 'watch', emoji: '⌚', fa: 'ساعت', price: 1500 },
  { id: 'phone', emoji: '📱', fa: 'گوشی', price: 2500 },
  { id: 'ring', emoji: '💍', fa: 'انگشتر', price: 3000 },
  { id: 'guitar', emoji: '🎸', fa: 'گیتار', price: 1800 },
  { id: 'crown-gold', emoji: '👑', fa: 'تاج طلایی', price: 1000 },
];

// Quick-chat phrases (بستهٔ چت). The عمومی tab is the exact list from
// the reference video; the other tabs are our own short phrases.
const CHAT_PACK = {
  'عمومی': ['سلام', 'ساکت', 'بعد بازی بیا اتاق چت!', 'عجب شانسی!', 'با شما نبودم', 'رحم کن', 'شرمنده', 'حواسم نبود', 'ای بابا', 'آخیش', 'نت ضعیفه', 'بیا دیگه'],
  'کل کل': ['دستت خوبه ها!', 'شانس آوردی', 'این دست مال منه', 'بازی بلدی؟', 'حاکم که شدی چی شد؟', 'دوباره بباز!'],
  'دوستانه': ['خوش گذشت', 'دستت درد نکنه', 'بازی خوبی بود', 'دفعه بعد جبران می‌کنم', 'ممنون', 'آفرین'],
  'حکم بازها': ['حکم بده', 'حکم خوب بده', 'حکمت چیه؟', 'خشت بده', 'پیک بده', 'دل بده'],
};

const STICKERS_FREE = ['😀', '😂', '😎', '😍', '😢', '😡', '👍', '🎉', '👏', '🙏', '😴', '🤔'];
const STICKERS_VIP = ['👑', '💎', '🔥', '🌟', '🦁', '🚀', '🎩', '💰'];

const AVATAR_EMOJI = {
  'avatar-classic': '👤',
  'avatar-king': '🤴',
  'avatar-queen': '👸',
  'avatar-lion': '🦁',
  'avatar-eagle': '🦅',
  'avatar-fox': '🦊',
  'avatar-panda': '🐼',
  'avatar-tiger': '🐯',
};

const SUITS = ['S', 'H', 'D', 'C'];
const params = new URLSearchParams(location.search);
let game = params.get('game') === 'hokm' ? 'hokm' : 'shelem';
let roomId = params.get('room') || '';
let joinCode = (params.get('code') || '').toUpperCase();

let ws = null;
let state = null; // latest server state
let mySeat = null;
let token = roomId ? localStorage.getItem(`pasur-token-${roomId}`) : null;
let selectedCardId = null;
let discardSelection = new Set();
let dealAnim = false;
let lastHandNo = null;
let lastTrickKey = null;
let renderGen = 0; // guards the collect-animation timeout
let baseStatus = '';
let errorText = null;
let reconnectAttempts = 0;
let reconnectTimer = null;

// -- table social: chat, gifts, moderation, voice -----------------------------
let blockedSeats = new Set(); // seats I blocked (from server state)
let mutedSeats = new Set(); // host-muted seats (from server state)
let amHost = false;
let sessionReplaced = false;
let clockOffset = 0;
let awaitingAction = false;
let armedGift = null; // { id, emoji, fa, price } armed, then tap a player
let pendingGiftTarget = null; // seat chosen from a plate gift button
let myMutedPeers = new Set(); // seats I muted for myself (voice.setPeerMuted)
let meSpeaking = false;
const voicePeers = new Set(); // seats with an active/pending peer connection
let prevStatus = null; // for the waiting -> playing countdown
let countdownRunning = false;
let trumpPickPending = false; // I just picked a trump: flash the suit
let trumpPickVisible = false;
let giftTab = 'کلاسیک';
let chatTab = 'عمومی';
let giftCatalogKey = '';

function faNum(n) {
  if (n === null || n === undefined || n === '') return '—';
  return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function isSilent() {
  return state && state.mode === 'silent';
}

function myCoins() {
  if (!state) return null;
  const me = state.players && state.players[mySeat];
  if (!me) return null;
  return typeof me.coins === 'number' ? me.coins : null;
}

function vipStickersUntil() {
  if (!state) return 0;
  if (typeof state.vipStickersUntil === 'number') return state.vipStickersUntil;
  if (state.cosmetics && typeof state.cosmetics.vipStickersUntil === 'number') {
    return state.cosmetics.vipStickersUntil;
  }
  try {
    return Number(localStorage.getItem('pasur-vip-stickers-until') || 0) || 0;
  } catch {
    return 0;
  }
}

function avatarFor(player, fallbackName) {
  if (!player) return '؟';
  const avatarId = state && state.cosmetics && state.cosmetics.avatar;
  if (player.seat === mySeat && avatarId && AVATAR_EMOJI[avatarId]) {
    return AVATAR_EMOJI[avatarId];
  }
  if (player.avatar && AVATAR_EMOJI[player.avatar]) return AVATAR_EMOJI[player.avatar];
  const name = (fallbackName || player.name || '').trim();
  return name ? name.charAt(0) : '؟';
}

// Gift catalog: the server's list (state.gifts) wins when present; the
// local contract lists are the fallback until Agent A lands.
function serverGiftCatalog() {
  if (state && Array.isArray(state.gifts) && state.gifts.length > 0) return state.gifts;
  return null;
}

function giftItemsForTab(tab) {
  const catalog = serverGiftCatalog();
  if (catalog) {
    // Server tabs are عمومی / خوراکی / اشیاء; عمومی maps to کلاسیک here.
    const want = tab === 'کلاسیک' ? ['کلاسیک', 'عمومی'] : [tab];
    return catalog
      .filter((g) => want.includes(g.tab))
      .map((g) => ({
        id: g.id,
        emoji: g.emoji || '🎁',
        fa: g.fa || g.id,
        price: typeof g.price === 'number' ? g.price : 0,
      }));
  }
  if (tab === 'کلاسیک') {
    return [
      ...GIFTS.map((g) => ({ id: g.id, emoji: g.emoji, fa: g.fa, price: 0 })),
      ...CLASSIC_PRICED,
    ];
  }
  if (tab === 'خوراکی') return FOOD_FALLBACK;
  return OBJECT_FALLBACK;
}

function giftEmojiFor(id) {
  const catalog = serverGiftCatalog();
  if (catalog) {
    const hit = catalog.find((g) => g.id === id);
    if (hit) return hit.emoji || '🎁';
  }
  const free = GIFTS.find((g) => g.id === id);
  if (free) return free.emoji;
  const priced = CLASSIC_PRICED.find((g) => g.id === id)
    || FOOD_FALLBACK.find((g) => g.id === id)
    || OBJECT_FALLBACK.find((g) => g.id === id);
  return priced ? priced.emoji : '🎁';
}

const voice = new VoiceChat({
  iceServers: clientConfig.iceServers,
  onSpeaking: (peerId, speaking) => {
    const seat = peerId === 'me' ? mySeat : peerId;
    if (seat === null || seat === undefined) return;
    if (peerId === 'me' && speaking === meSpeaking) return;
    if (peerId === 'me') meSpeaking = speaking;
    const el = $('seat' + displaySeat(seat));
    if (el) el.classList.toggle('speaking', speaking);
  },
  onPeerState: (peerId, st) => {
    if (st === 'closed') {
      voicePeers.delete(peerId);
      const el = $('seat' + displaySeat(peerId));
      if (el) el.classList.remove('speaking');
    }
  },
});

function sendVoiceSignal(to, kind, data) {
  send({ type: 'voice', to, payload: { kind, data } });
}

// Lower seat calls the higher seat (deterministic, no offer glare).
// Runs after every state while voice is on.
function syncVoicePeers() {
  if (!voice.active || !state || isSilent()) return;
  for (const seat of voice.peers.keys()) {
    const player = state.players[seat];
    if (!player?.connected || !player.voiceReady || blockedSeats.has(seat)) {
      voicePeers.delete(seat);
      voice.removePeer(seat);
    } else {
      voice.setPeerMuted(seat, myMutedPeers.has(seat) || mutedSeats.has(seat));
    }
  }
  if (mutedSeats.has(mySeat)) setPtt(false);
  for (const p of state.players) {
    if (!p?.voiceReady || p.isBot || p.seat === mySeat || !p.connected || blockedSeats.has(p.seat)) continue;
    if (p.seat > mySeat && !voicePeers.has(p.seat)) {
      voicePeers.add(p.seat);
      voice.connectTo(p.seat, sendVoiceSignal).then((ok) => {
        if (!ok) voicePeers.delete(p.seat);
      });
    }
  }
}

function chatLineEl(entry) {
  const line = document.createElement('div');
  line.className = 'chat-msg' + (entry.seat === mySeat ? ' mine' : '');
  const name = document.createElement('b');
  name.textContent = entry.seat === mySeat ? 'شما' : entry.name;
  line.appendChild(name);
  line.appendChild(document.createTextNode(`: ${entry.text}`));
  if (entry.seat !== undefined && entry.seat !== null && entry.seat !== mySeat) {
    const reportBtn = document.createElement('button');
    reportBtn.type = 'button';
    reportBtn.className = 'chat-report';
    reportBtn.textContent = '🚩 گزارش';
    reportBtn.title = 'گزارش این بازیکن';
    reportBtn.addEventListener('click', () => {
      send({ type: 'report', target: entry.seat, reason: 'گزارش از چت میز' });
    });
    line.appendChild(reportBtn);
  }
  return line;
}

function systemLineEl(text) {
  const line = document.createElement('div');
  line.className = 'chat-msg system';
  line.textContent = text;
  return line;
}

function appendChat(node) {
  const log = $('chatLog');
  if (!log) return;
  log.appendChild(node);
  while (log.children.length > 50) log.removeChild(log.firstChild);
  log.scrollTop = log.scrollHeight;
}

function showGift(toSeat, emoji, fromName) {
  const seatEl = $('seat' + displaySeat(toSeat));
  if (!seatEl) return;
  const float = document.createElement('span');
  float.className = 'gift-float';
  float.textContent = emoji;
  seatEl.appendChild(float);
  setTimeout(() => float.remove(), 2000);
  appendChat(systemLineEl(`${fromName} به ${nameFor(toSeat)} هدیه داد ${emoji}`));
}

function sendGiftTo(seat, gift) {
  if (seat === mySeat) {
    setStatus('نمی‌توانی به خودت هدیه بدهی.');
    return;
  }
  const coins = myCoins();
  if (gift.price > 0 && coins !== null && coins < gift.price) {
    setStatus(`سکه‌ات برای «${gift.fa}» کم است (${faNum(gift.price)} سکه لازم است).`);
    return;
  }
  send({ type: 'gift', to: seat, giftId: gift.id });
  armedGift = null;
  pendingGiftTarget = null;
  document.querySelectorAll('#giftRow button').forEach((b) => b.classList.remove('armed'));
  document.querySelectorAll('#giftGrid .gift-item').forEach((b) => b.classList.remove('armed'));
  closeGiftDrawer();
  setStatus('هدیه فرستاده شد.');
}

function armGift(gift) {
  armedGift = gift;
  document.querySelectorAll('#giftRow button').forEach((b) => b.classList.remove('armed'));
  document.querySelectorAll('#giftGrid .gift-item').forEach((b) => {
    b.classList.toggle('armed', b.dataset.gift === gift.id);
  });
  if (pendingGiftTarget !== null && pendingGiftTarget !== undefined) {
    sendGiftTo(pendingGiftTarget, gift);
    return;
  }
  const others = state
    ? state.players.filter((p) => p && !p.isBot && p.seat !== mySeat && p.connected)
    : [];
  if (others.length === 1) {
    sendGiftTo(others[0].seat, gift);
    return;
  }
  setStatus(`«${gift.fa}» انتخاب شد — حالا روی آواتار بازیکن بزن تا هدیه برود.`);
}

function renderPlayersRow() {
  const row = $('playersRow');
  if (!row) return;
  row.innerHTML = '';
  if (!state) return;
  for (const p of state.players) {
    if (!p || p.isBot || p.seat === mySeat) continue;
    const chip = document.createElement('span');
    chip.className = 'player-chip';
    chip.textContent = p.name + (mutedSeats.has(p.seat) ? ' 🔇' : '');
    chip.title = armedGift ? 'بزن تا هدیه را بفرستی' : p.name;
    chip.addEventListener('click', () => {
      if (!armedGift) return;
      sendGiftTo(p.seat, armedGift);
    });
    row.appendChild(chip);
    const blockBtn = document.createElement('button');
    blockBtn.type = 'button';
    blockBtn.className = 'mini';
    const isBlocked = blockedSeats.has(p.seat);
    blockBtn.textContent = isBlocked ? 'رفع بلاک' : 'بلاک';
    blockBtn.addEventListener('click', () => {
      send({ type: isBlocked ? 'unblock' : 'block', target: p.seat });
    });
    row.appendChild(blockBtn);
    if (amHost) {
      const muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = 'mini';
      muteBtn.textContent = mutedSeats.has(p.seat) ? '🔊 رفع بی‌صدا' : '🔇 بی‌صدا';
      muteBtn.addEventListener('click', () => {
        send({ type: 'hostMute', target: p.seat, muted: !mutedSeats.has(p.seat) });
      });
      row.appendChild(muteBtn);
    }
  }
  if (row.children.length === 0) {
    row.textContent = 'هنوز بازیکن واقعی دیگری سر میز نیست — صندلی‌های خالی را بات‌ها گرفته‌اند.';
  }
}

function myName() {
  return localStorage.getItem('pasur-name') || 'بازیکن';
}

function setStatus(text) {
  baseStatus = text;
  updateCountdowns();
}

function displaySeat(seat) {
  // Display index: 0 bottom (me), 1 right, 2 top (partner), 3 left.
  return (seat - mySeat + 4) % 4;
}

function seatOfDisplay(d) {
  return (mySeat + d) % 4;
}

function nameFor(seat) {
  if (!state) return '';
  const p = state.players[seat];
  if (!p) return '';
  let name = p.name;
  if (seat === mySeat) name = 'شما';
  else if (teamOf(seat) === teamOf(mySeat)) name += ' — هم‌تیمی';
  if (!p.isBot && !p.connected) name += ' (قطع شده)';
  if (state.game === 'hokm' && state.ruler === seat) name += ' 👑 حاکم';
  return name;
}

const FELT_CLASSES = ['felt-blue', 'felt-emerald', 'felt-crimson', 'felt-midnight', 'felt-gold'];

function setFelt() {
  const felt = $('felt');
  if (!felt) return;
  for (const cls of FELT_CLASSES) felt.classList.remove(cls);
  // The player's equipped shop felt wins; otherwise the table uses the
  // classic green felt, like the reference video (no class = green base).
  const equipped = state && state.cosmetics ? state.cosmetics.felt : 'felt-classic';
  if (equipped && equipped !== 'felt-classic') felt.classList.add(equipped);
  // The equipped card back shows on the 3D card backs via body[data-back].
  document.body.dataset.back = state && state.cosmetics ? state.cosmetics.back : 'back-classic';
  $('gameTagline').textContent = game === 'hokm' ? 'حکم — میز آنلاین' : 'شلم — میز آنلاین';
  document.title = `${game === 'hokm' ? 'حکم' : 'شلم'} — میز آنلاین`;
}

setFelt();

// -- rendering ---------------------------------------------------------------
function render() {
  if (!state) return;
  const s = state;
  renderGen += 1;

  // Social state from the server (host, mutes, my blocks).
  blockedSeats = new Set(s.blockedSeats || []);
  mutedSeats = new Set(s.mutedSeats || []);
  amHost = s.hostSeat === mySeat;
  renderPlayersRow();
  syncVoicePeers();

  if (s.game !== game) {
    game = s.game;
  }
  // Re-apply on every state: the equipped felt/back can change between
  // matches (the player may have bought something from the profile page).
  setFelt();
  if (s.code) $('roomNote').textContent = `کد اتاق: ${s.code} — کد را به دوستانتان بدهید.`;

  // Mode: silent tables hide every chat/voice UI; gifts stay.
  const silent = isSilent();
  document.body.classList.toggle('mode-silent', silent);
  document.body.classList.toggle('mode-voice', !silent);
  const modeBadge = $('modeBadge');
  if (modeBadge) modeBadge.textContent = silent ? 'میز سکوت 🤫' : 'میز ویس‌چت 🎙️';

  // Scores.
  const myTeam = teamOf(mySeat);
  const against = 1 - myTeam;
  if (s.status === 'waiting') {
    $('scores').textContent = 'مسابقه هنوز شروع نشده است';
    $('matchInfo').textContent = '';
    $('trump').textContent = '';
  } else if (s.game === 'shelem') {
    $('scores').textContent =
      `تیم شما: ${faNum(s.matchScores[myTeam])} امتیاز · حریف: ${faNum(s.matchScores[against])}`;
    $('matchInfo').textContent = `دست ${faNum(s.handNumber)} · هدف ۱۱۵ امتیاز`;
    $('trump').textContent = s.trump
      ? `حکم: ${SUIT_FA[s.trump]} ${SUIT_SYMBOL[s.trump]}`
      : 'حکم هنوز مشخص نشده است';
    if (s.currentBid !== null && s.currentBid !== undefined) {
      const bidderName = s.highestBidder === mySeat ? 'شما' : s.players[s.highestBidder]?.name;
      $('trump').textContent += ` · بالاترین پیشنهاد: ${faNum(s.currentBid)} (${bidderName})`;
    }
  } else {
    $('scores').textContent =
      `تیم شما: ${faNum(s.matchPoints[myTeam])} امتیاز · حریف: ${faNum(s.matchPoints[against])}`;
    $('matchInfo').textContent =
      `دست ${faNum(s.roundNumber)} · دست‌های برده: شما ${faNum(s.teamTricks[myTeam])}، حریف ${faNum(s.teamTricks[against])}`;
    const rulerName = s.ruler === null || s.ruler === undefined ? '—' : nameFor(s.ruler);
    $('trump').textContent = s.trump
      ? `حکم: ${SUIT_FA[s.trump]} ${SUIT_SYMBOL[s.trump]} — حاکم: ${rulerName}`
      : `حاکم: ${rulerName} — در حال انتخاب حکم…`;
  }

  // Deal animation: only for the render right after a new hand/round.
  const handNo = s.game === 'shelem' ? s.handNumber : s.roundNumber;
  if (lastHandNo !== null && handNo !== lastHandNo) dealAnim = true;
  lastHandNo = handNo;

  // Turn glow on the active seat.
  const activePlayer =
    s.phase === 'bidding' ? s.bidTurn
    : s.phase === 'trumpPick' ? s.ruler
    : s.phase === 'playing' ? s.currentPlayer
    : (s.phase === 'kitty' || s.phase === 'discard') ? s.bidder
    : null;

  // Seats: plates (avatar / coins / level), card backs, tricks won, names.
  for (let d = 0; d < 4; d++) {
    const seat = seatOfDisplay(d);
    const p = s.players ? s.players[seat] : null;
    const backs = $('cards' + d);
    if (backs) {
      backs.innerHTML = '';
      const count = d === 0 ? 0 : s.handCounts[seat]; // my cards are in the hand, not backs
      for (let i = 0; i < count; i++) {
        const b = document.createElement('div');
        b.className = 'card-back';
        const back = s.cosmetics && s.cosmetics.back;
        if (back && back !== 'back-classic') b.classList.add(back);
        if (dealAnim) {
          b.classList.add('deal-in');
          b.style.animationDelay = `${i * 45}ms`;
        }
        backs.appendChild(b);
      }
    }
    const nameEl = $('seatName' + d);
    if (nameEl) nameEl.textContent = nameFor(seat);
    const infoEl = $('info' + d);
    if (infoEl) infoEl.textContent = `دست‌های برده: ${s.tricksWon[seat]}`;
    // Plate avatar / coins / level (defensive: server may not send them yet).
    const avatarEl = $('avatar' + d);
    if (avatarEl) {
      avatarEl.innerHTML = '';
      const span = document.createElement('span');
      span.textContent = avatarFor(p, nameFor(seat));
      avatarEl.appendChild(span);
      const equippedAvatar = seat === mySeat && s.cosmetics && s.cosmetics.avatar
        && s.cosmetics.avatar !== 'avatar-classic';
      avatarEl.classList.toggle('avatar-equipped', Boolean(equippedAvatar));
    }
    const coinsEl = $('coins' + d);
    if (coinsEl) {
      let coins = p && typeof p.coins === 'number' ? p.coins : null;
      if (coins === null && p && p.isBot && typeof s.entryFee === 'number') {
        coins = s.entryFee; // bots show their entry-fee stake (display only)
      }
      coinsEl.textContent = coins !== null ? faNum(coins) : '';
    }
    const levelEl = $('level' + d);
    if (levelEl) {
      levelEl.textContent = p && typeof p.level === 'number' ? `★ ${faNum(p.level)}` : '';
    }
    const micBtn = $('mic' + d);
    if (micBtn) micBtn.classList.toggle('peer-muted', myMutedPeers.has(seat));
    const seatEl = $('seat' + d);
    if (seatEl) {
      seatEl.classList.toggle('active-turn', activePlayer !== null && seatOfDisplay(d) === activePlayer);
    }
  }

  renderTrumpBadge();
  renderPrize();
  renderTurnBanner(activePlayer);
  renderTrickCounter();
  renderWaiting();
  updateGiftBalances();
  updateStickerVip();

  // Trump flash: right after I pick, the giant suit flashes center-screen.
  if (trumpPickPending && s.trump) {
    trumpPickPending = false;
    const flash = $('trumpFlash');
    if (flash) {
      flash.textContent = SUIT_SYMBOL[s.trump];
      flash.hidden = false;
      setTimeout(() => { flash.hidden = true; }, 950);
    }
  }

  // Current trick / collect animation.
  renderTrick();

  // Human hand.
  const hand = s.game === 'hokm' ? sortHokmHand(s.hand) : sortHand(s.hand, s.trump);
  const inDiscard = s.phase === 'discard' && s.canDiscard;
  const inPlay = s.phase === 'playing' && s.currentPlayer === mySeat;
  renderPlayerHand($('hand0'), hand, {
    legal: inPlay ? s.legalCards : hand,
    selected: selectedCardId, discards: discardSelection,
    inPlay, inDiscard, deal: dealAnim, onCard: onHumanCardClick,
  });
  dealAnim = false;

  renderBidPanel();
  renderDiscardPanel();
  renderTrumpPanel();
  renderOverlay();
  setStatus(s.statusText || '');
  errorText = null; // a fresh state clears the last error

  // Waiting -> playing: run the 3-2-1 countdown once, then deal.
  if (prevStatus === 'waiting' && s.status === 'playing' && !countdownRunning) {
    runCountdown();
  }
  prevStatus = s.status;
}

function renderTrumpBadge() {
  const badge = $('trumpBadge');
  if (!badge) return;
  if (state.trump) {
    badge.hidden = false;
    badge.setAttribute('aria-label', `حکم ${SUIT_FA[state.trump]}`);
    const suitEl = $('trumpBadgeSuit');
    if (suitEl) suitEl.textContent = SUIT_SYMBOL[state.trump];
  } else {
    badge.hidden = true;
  }
}

function renderPrize() {
  const panel = $('prizePanel');
  if (!panel) return;
  const entryFee = typeof state.entryFee === 'number' ? state.entryFee : null;
  const pot = typeof state.pot === 'number' ? state.pot
    : (entryFee !== null ? entryFee * 4 : null);
  if (pot === null) {
    panel.hidden = true;
    return;
  }
  const rake = typeof state.rake === 'number' ? state.rake : Math.floor(pot * 0.10);
  const payout = typeof state.payout === 'number' ? state.payout : pot - rake;
  panel.hidden = false;
  $('prizePot').textContent = `${faNum(pot)} سکه`;
  $('prizeRake').textContent = `${faNum(rake)} سکه`;
  $('prizePayout').textContent = `${faNum(payout)} سکه`;
}

function renderTurnBanner(activePlayer) {
  const banner = $('turnBanner');
  if (banner) banner.hidden = activePlayer !== mySeat;
}

function renderTrickCounter() {
  const counter = $('trickCounter');
  if (!counter) return;
  if (!state.tricksWon || state.phase === 'waiting') {
    counter.hidden = true;
    return;
  }
  const partner = (mySeat + 2) % 4;
  const mine = (state.tricksWon[mySeat] || 0) + (state.tricksWon[partner] || 0);
  counter.hidden = false;
  $('trickCounterNum').textContent = faNum(mine);
}

function renderWaiting() {
  const overlay = $('waitingOverlay');
  if (!overlay) return;
  if (state.status !== 'waiting') {
    overlay.hidden = true;
    return;
  }
  overlay.hidden = false;
  $('waitingCode').textContent = state.code || '—';
  $('waitingStart').hidden = !amHost;
  $('waitingNote').textContent = amHost
    ? 'کد میز را برای دوستان بفرستید. بات‌ها صندلی‌های خالی را پر می‌کنند.'
    : 'منتظر شروع بازی توسط میزبان باشید.';
  const plates = $('waitingPlates');
  if (plates) {
    plates.innerHTML = '';
    for (let d = 0; d < 4; d++) {
      const seat = seatOfDisplay(d);
      const p = state.players ? state.players[seat] : null;
      const plate = document.createElement('div');
      plate.className = 'waiting-plate' + (p ? '' : ' empty');
      const av = document.createElement('div');
      av.className = 'plate-avatar';
      const avSpan = document.createElement('span');
      avSpan.textContent = p ? avatarFor(p, nameFor(seat)) : '؟';
      av.appendChild(avSpan);
      plate.appendChild(av);
      const name = document.createElement('div');
      name.className = 'waiting-name';
      name.textContent = p ? nameFor(seat) : 'در انتظار…';
      plate.appendChild(name);
      const meta = document.createElement('div');
      meta.className = 'waiting-meta';
      let coins = p && typeof p.coins === 'number' ? p.coins : null;
      if (coins === null && p && p.isBot && typeof state.entryFee === 'number') {
        coins = state.entryFee;
      }
      const level = p && typeof p.level === 'number' ? `★ ${faNum(p.level)}` : '';
      meta.textContent = p ? `${level}${level && coins !== null ? ' • ' : ''}${coins !== null ? `🪙 ${faNum(coins)}` : ''}` : '';
      plate.appendChild(meta);
      plates.appendChild(plate);
    }
  }
  const entry = $('waitingEntry');
  if (entry) entry.textContent = faNum(typeof state.entryFee === 'number' ? state.entryFee : 0);
}

function runCountdown() {
  const overlay = $('countdownOverlay');
  const num = $('countdownNum');
  if (!overlay || !num) return;
  countdownRunning = true;
  overlay.hidden = false;
  const steps = ['۳', '۲', '۱'];
  let i = 0;
  const tick = () => {
    if (i >= steps.length) {
      overlay.hidden = true;
      countdownRunning = false;
      return;
    }
    num.textContent = steps[i];
    num.classList.remove('countdown-num');
    void num.offsetWidth;
    num.classList.add('countdown-num');
    i += 1;
    setTimeout(tick, 650);
  };
  tick();
}

function renderTrick() {
  const trickEl = $('trick');
  // A just-completed trick: show it gliding to the winner once, then
  // clear the area. The server sends lastTrick on exactly one state,
  // and this client remembers its key so it never replays it.
  if (state.lastTrick) {
    const key = JSON.stringify(state.lastTrick.plays);
    if (key !== lastTrickKey) {
      lastTrickKey = key;
      playTableSound('trick');
      const gen = renderGen;
      trickEl.innerHTML = '';
      trickEl.classList.add('collecting', `collect-${displaySeat(state.lastTrick.winner)}`);
      for (const play of state.lastTrick.plays) {
        const who = trickWhoEl(play, nameFor(play.player));
        who.classList.add(`trick-who--${displaySeat(play.player)}`);
        trickEl.appendChild(who);
      }
      const seatEl = $('seat' + displaySeat(state.lastTrick.winner));
      seatEl.classList.add('trick-won');
      setTimeout(() => seatEl.classList.remove('trick-won'), 950);
      setTimeout(() => {
        // Only clear if no newer state has rendered since.
        if (gen === renderGen) {
          trickEl.classList.remove('collecting', 'collect-0', 'collect-1', 'collect-2', 'collect-3');
          trickEl.innerHTML = '';
        }
      }, 950);
    }
    return;
  }
  trickEl.classList.remove('collecting', 'collect-0', 'collect-1', 'collect-2', 'collect-3');
  trickEl.innerHTML = '';
  for (const play of state.currentTrick) {
    const who = trickWhoEl(play, nameFor(play.player));
    who.classList.add(`trick-who--${displaySeat(play.player)}`);
    trickEl.appendChild(who);
  }
}

function renderBidPanel() {
  const panel = $('bidPanel');
  const myBid = state.phase === 'bidding' && state.bidTurn === mySeat;
  renderBidChoices(panel, myBid ? state.legalBid : null, (amount) => sendAction({ type: 'bid', amount }));
}

function renderDiscardPanel() {
  const panel = $('discardPanel');
  panel.innerHTML = '';
  if (!state.canDiscard) return;
  const label = document.createElement('span');
  label.className = 'discard-count';
  label.textContent = `${faNum(discardSelection.size)} / ${faNum(4)}`;
  panel.appendChild(label);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'زمین';
  btn.classList.add('primary');
  btn.disabled = discardSelection.size !== 4;
  btn.addEventListener('click', () => {
    const cards = state.hand.filter((c) => discardSelection.has(cardId(c)));
    discardSelection = new Set();
    selectedCardId = null;
    sendAction({ type: 'discard', cards });
  });
  panel.appendChild(btn);
}

// Trump pick lives in the compact action bar above the hand: four suit
// buttons in one row. The full-screen overlay stays hidden (kept in the
// DOM only so older markup keeps working) and nothing is printed when the
// human may not pick trump right now.
function renderTrumpPanel() {
  const bar = $('trumpPanel');
  const overlay = $('trumpPickOverlay');
  if (overlay && !overlay.hidden) {
    overlay.hidden = true;
    trumpPickVisible = false;
  }
  if (!bar) return;
  bar.innerHTML = '';
  if (!state.canPickTrump) return;
  for (const suit of SUITS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', `حکم ${SUIT_FA[suit]}`);
    btn.textContent = SUIT_SYMBOL[suit];
    if (suit === 'H' || suit === 'D') btn.classList.add('red-suit');
    btn.addEventListener('click', () => {
      trumpPickPending = true;
      sendAction({ type: 'trump', suit });
    });
    bar.appendChild(btn);
  }
}

function renderOverlay() {
  const overlay = $('overlay');
  const card = $('overlayCard');
  const s = state;
  const finished = s.status === 'finished' || s.phase === 'matchDone';
  const betweenHands = s.phase === 'handDone' || s.phase === 'roundDone';
  if (!finished && !betweenHands) {
    overlay.classList.add('hidden');
    return;
  }
  const myTeam = teamOf(mySeat);
  const opponentTeam = 1 - myTeam;
  let personName = '';
  let html = '';
  if (s.game === 'shelem' && s.handResult) {
    const r = s.handResult;
    personName = nameFor(r.bidder);
    const yourTeamPoints = teamOf(mySeat) === 0 ? r.handPoints.team0 : r.handPoints.team1;
    const oppPoints = 165 - yourTeamPoints;
    html = `
      <h2>${finished ? 'پایان مسابقه' : 'پایان دست'}</h2>
      <p>پیشنهاددهنده: <bdi data-person></bdi> — پیشنهاد ${faNum(r.bid)}<br>
      تیم پیشنهاددهنده ${faNum(r.bidderPoints)} امتیاز گرفت و ${r.made ? 'به پیشنهادش رسید' : 'به پیشنهادش نرسید'}.</p>
      <p>امتیاز این دست — تیم شما: ${faNum(yourTeamPoints)} | تیم حریف: ${faNum(oppPoints)}</p>
      <p>امتیاز مسابقه — تیم شما: ${faNum(s.matchScores[myTeam])} | تیم حریف: ${faNum(s.matchScores[opponentTeam])}</p>`;
    if (finished) {
      html += `<p>${s.matchWinnerTeam === teamOf(mySeat) ? 'تیم شما برندهٔ مسابقه شد!' : 'تیم حریف برندهٔ مسابقه شد.'}</p>`;
    }
  } else if (s.game === 'hokm' && s.roundResult) {
    const r = s.roundResult;
    personName = nameFor(r.ruler);
    const winnerName = r.winnerTeam === teamOf(mySeat) ? 'تیم شما' : 'تیم حریف';
    const kotText = r.rulerKotted
      ? 'کت حاکم! تیم حاکم ۷-۰ باخت و ۳ امتیاز به تیم برنده رسید.'
      : r.kot
        ? 'کت! تیم برنده ۷-۰ برد و ۲ امتیاز گرفت.'
        : '';
    html = `
      <h2>${finished ? 'پایان مسابقه' : 'پایان دست'}</h2>
      <p>${winnerName} این دست را برد (تیم شما ${faNum(myTeam === 0 ? r.tricksTeam0 : r.tricksTeam1)}، حریف ${faNum(myTeam === 0 ? r.tricksTeam1 : r.tricksTeam0)}) و ${faNum(r.points)} امتیاز گرفت.</p>
      <p>${kotText}</p>
      <p>حکم این دست: ${SUIT_FA[r.trump]} ${SUIT_SYMBOL[r.trump]} — حاکم: <bdi data-person></bdi></p>
      <p>امتیاز مسابقه — تیم شما: ${faNum(s.matchPoints[myTeam])} | تیم حریف: ${faNum(s.matchPoints[opponentTeam])}</p>`;
    if (finished) {
      html += `<p>${s.matchWinnerTeam === teamOf(mySeat) ? 'تیم شما برندهٔ مسابقه شد!' : 'تیم حریف برندهٔ مسابقه شد.'}</p>`;
    }
  }
  if (!finished) html += `<p>دست بعد تا <span id="nextIn">…</span> ثانیهٔ دیگر شروع می‌شود.</p>`;
  card.innerHTML = html;
  const person = card.querySelector('[data-person]');
  if (person) person.textContent = personName;
  if (finished && s.entryFee > 0) {
    const link = document.createElement('a');
    link.className = 'club-button club-secondary';
    link.href = `lobby.html?game=${s.game}`;
    link.textContent = 'میز جدید';
    card.appendChild(link);
  } else if (finished && amHost) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.classList.add('primary');
    btn.textContent = 'مسابقهٔ جدید';
    btn.addEventListener('click', () => send({ type: 'rematch' }));
    card.appendChild(btn);
  }
  overlay.classList.remove('hidden');
}

function onHumanCardClick(card, inDiscard, inPlay, isLegal) {
  if (inDiscard) {
    const id = cardId(card);
    if (discardSelection.has(id)) discardSelection.delete(id);
    else if (discardSelection.size < 4) discardSelection.add(id);
    render();
    return;
  }
  if (!inPlay) return;
  if (!isLegal) {
    setStatus('این ورق را نمی‌توانید بازی کنید؛ باید از خالِ شروع‌شده پیروی کنید.');
    return;
  }
  const id = cardId(card);
  if (selectedCardId === id) {
    selectedCardId = null;
    sendAction({ type: 'play', card });
  } else {
    selectedCardId = id;
    render();
  }
}

// -- countdowns (turn timer / next hand) --------------------------------------
// The server sends turnDeadline for the acting seat. The ring around that
// seat's avatar fills the remaining time, and the status line says what the
// human has to do. Against bots there is no deadline and no ring.
function updateCountdowns() {
  const statusEl = $('statusMessage');
  const timerEl = $('statusTimer');
  let text = errorText || baseStatus;
  const now = performance.now() + clockOffset;
  const myTurn = state && state.currentPlayer === mySeat;
  let secs = null;
  if (state && state.turnDeadline && myTurn) {
    secs = Math.max(0, Math.ceil((state.turnDeadline - now) / 1000));
  }
  if (secs !== null && !errorText) text = myPrompt() || text;
  const timer = secs === null ? '' : `${faNum(secs)} ثانیه مانده`;
  if (statusEl.textContent !== text) statusEl.textContent = text;
  if (timerEl.textContent !== timer) timerEl.textContent = timer;

  // Ring on the acting seat when a human owes a move (there is a deadline);
  // bots have no deadline, so no ring ever appears for them.
  if (state) {
    for (const d of [0, 1, 2, 3]) {
      const av = $('avatar' + d);
      if (!av) continue;
      const acting = state.currentPlayer !== null && state.currentPlayer !== undefined
        && displaySeat(state.currentPlayer) === d;
      const own = acting && Boolean(state.turnDeadline);
      // The avatar clips its own overflow, so the ring hangs on the wrapper.
      const ringEl = av.parentElement || av;
      ringEl.classList.toggle('with-ring', own);
      if (own) {
        const left = Math.max(0, state.turnDeadline - now);
        ringEl.style.setProperty('--left', String(Math.min(1, left / (state.turnDuration || 30000))));
        ringEl.style.setProperty('--ring-dur', `${Math.max(1, Math.ceil(left / 1000))}s`);
      }
    }
  }

  const nextIn = document.getElementById('nextIn');
  if (nextIn && state && state.nextHandAt) {
    nextIn.textContent = faNum(Math.max(0, Math.ceil((state.nextHandAt - now) / 1000)));
  }
}

// One short Persian sentence for whatever the human has to do right now.
// The server sends the legal options only to the seat that must act, so a
// non-empty legalBid / canDiscard / canPickTrump identifies the step.
function myPrompt() {
  if (!state) return null;
  if (state.legalBid && state.legalBid.length > 0) {
    return 'نوبت شماست: پیشنهاد بدهید یا پاس بدهید';
  }
  if (state.canPickTrump) return 'نوبت شماست: حکم را انتخاب کنید';
  if (state.canDiscard) return 'نوبت شماست: چهار ورق را زمین بگذارید';
  return 'نوبت شماست: یک ورق بازی کنید';
}
setInterval(updateCountdowns, 1000);

// -- side panels: quick chat / stickers / gifts ------------------------------
function closeAllPanels() {
  closeChatPack();
  closeStickerDrawer();
  closeGiftDrawer();
  closePlayerActions();
  closeSettingsPanel();
  closeSocialPanel();
}

function openChatPack() {
  if (isSilent()) {
    setStatus('در میز سکوت نمی‌شود حرف زد یا چت کرد.');
    return;
  }
  closeStickerDrawer();
  closeGiftDrawer();
  closeSettingsPanel();
  renderChatPackTabs();
  $('chatPackModal').hidden = false;
}
function closeChatPack() {
  const m = $('chatPackModal');
  if (m) m.hidden = true;
}

function renderChatPackTabs() {
  const tabsEl = $('chatPackTabs');
  const listEl = $('chatPhrases');
  if (!tabsEl || !listEl) return;
  tabsEl.innerHTML = '';
  for (const tab of Object.keys(CHAT_PACK)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = tab;
    btn.classList.toggle('active', tab === chatTab);
    btn.addEventListener('click', () => {
      chatTab = tab;
      renderChatPackTabs();
    });
    tabsEl.appendChild(btn);
  }
  listEl.innerHTML = '';
  for (const phrase of CHAT_PACK[chatTab]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = phrase;
    btn.addEventListener('click', () => {
      send({ type: 'chat', text: phrase });
      closeChatPack();
      setStatus('پیام فرستاده شد.');
    });
    listEl.appendChild(btn);
  }
}

function openStickerDrawer() {
  if (isSilent()) {
    setStatus('در میز سکوت نمی‌شود حرف زد یا چت کرد.');
    return;
  }
  closeChatPack();
  closeGiftDrawer();
  closeSettingsPanel();
  closeSocialPanel();
  renderStickers();
  $('stickerBackdrop').hidden = false;
  $('stickerDrawer').hidden = false;
  $('stickerBtn').setAttribute('aria-expanded', 'true');
  $('stickerClose').focus({ preventScroll: true });
}
function closeStickerDrawer() {
  const d = $('stickerDrawer');
  const b = $('stickerBackdrop');
  const btn = $('stickerBtn');
  const restoreFocus = d?.contains(document.activeElement);
  if (d) d.hidden = true;
  if (b) b.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) btn?.focus({ preventScroll: true });
}

function renderStickers() {
  const freeEl = $('stickerFree');
  if (!freeEl) return;
  freeEl.innerHTML = '';
  for (const emoji of STICKERS_FREE) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sticker-btn';
    btn.textContent = emoji;
    btn.addEventListener('click', () => {
      send({ type: 'chat', text: emoji });
      closeStickerDrawer();
      setStatus('شکلک فرستاده شد.');
    });
    freeEl.appendChild(btn);
  }
  const vipEl = $('stickerVip');
  if (vipEl) {
    vipEl.innerHTML = '';
    for (const emoji of STICKERS_VIP) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sticker-btn';
      btn.textContent = emoji;
      btn.addEventListener('click', () => {
        send({ type: 'chat', text: emoji });
        closeStickerDrawer();
        setStatus('شکلک VIP فرستاده شد.');
      });
      vipEl.appendChild(btn);
    }
  }
  updateStickerVip();
}

function updateStickerVip() {
  const wrap = $('stickerVipWrap');
  if (!wrap) return;
  // VIP row shows only while the player's sticker pack is unexpired.
  wrap.hidden = !(vipStickersUntil() > Date.now());
  const bal = $('stickerBalance');
  if (bal) {
    const coins = myCoins();
    bal.textContent = coins !== null ? faNum(coins) : '—';
  }
}

function openGiftDrawer(targetSeat = null) {
  pendingGiftTarget = targetSeat;
  closeChatPack();
  closeStickerDrawer();
  closeSettingsPanel();
  closeSocialPanel();
  renderGiftTabs();
  $('giftBackdrop').hidden = false;
  $('giftDrawer').hidden = false;
  updateGiftBalances();
}
function closeGiftDrawer() {
  const d = $('giftDrawer');
  const b = $('giftBackdrop');
  if (d) d.hidden = true;
  if (b) b.hidden = true;
  pendingGiftTarget = null;
}

function updateGiftBalances() {
  const coins = myCoins();
  for (const id of ['giftBalance']) {
    const el = $(id);
    if (el) el.textContent = coins !== null ? faNum(coins) : '—';
  }
}

function renderGiftTabs() {
  const tabsEl = $('giftTabs');
  const gridEl = $('giftGrid');
  if (!tabsEl || !gridEl) return;
  const tabs = ['کلاسیک', 'خوراکی', 'اشیاء'];
  tabsEl.innerHTML = '';
  for (const tab of tabs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = tab;
    btn.classList.toggle('active', tab === giftTab);
    btn.addEventListener('click', () => {
      giftTab = tab;
      renderGiftTabs();
    });
    tabsEl.appendChild(btn);
  }
  const hint = $('giftHint');
  if (hint) {
    hint.textContent = pendingGiftTarget !== null
      ? `هدیه برای ${nameFor(pendingGiftTarget)} — یک هدیه را بزن تا همان‌جا برود.`
      : 'یک هدیه را بزن، بعد روی آواتار بازیکن بزن تا هدیه برود.';
  }
  gridEl.innerHTML = '';
  const coins = myCoins();
  const items = giftItemsForTab(giftTab);
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'drawer-note';
    empty.textContent = 'در این دسته هنوز هدیه‌ای نیست.';
    gridEl.appendChild(empty);
    return;
  }
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gift-item';
    btn.dataset.gift = item.id;
    const emoji = document.createElement('span');
    emoji.textContent = item.emoji;
    btn.appendChild(emoji);
    const name = document.createElement('small');
    name.textContent = item.fa;
    btn.appendChild(name);
    const price = document.createElement('span');
    price.className = 'gift-price' + (item.price === 0 ? ' free' : '');
    price.textContent = item.price === 0 ? 'رایگان' : `🪙 ${faNum(item.price)}`;
    btn.appendChild(price);
    if (item.price > 0 && coins !== null && coins < item.price) {
      btn.disabled = true;
      btn.title = 'سکه‌ات کم است';
    }
    btn.classList.toggle('armed', armedGift !== null && armedGift.id === item.id);
    btn.addEventListener('click', () => armGift(item));
    gridEl.appendChild(btn);
  }
}

// -- per-player actions (mute for me / report / block / host-mute) ------------
let actionsSeat = null;
function openPlayerActions(seat) {
  actionsSeat = seat;
  const modal = $('playerActions');
  if (!modal) return;
  $('paName').textContent = nameFor(seat);
  const muteBtn = $('paMute');
  muteBtn.textContent = myMutedPeers.has(seat) ? '🔊 صدایش را باز کن' : '🔇 بی‌صدا برای من';
  const blockBtn = $('paBlock');
  blockBtn.textContent = blockedSeats.has(seat) ? 'رفع بلاک' : '🚫 بلاک';
  const hostBtn = $('paHostMute');
  hostBtn.hidden = !amHost;
  hostBtn.textContent = mutedSeats.has(seat) ? '🔊 رفع بی‌صدا توسط میزبان' : '🔇 بی‌صدا کردن توسط میزبان';
  modal.hidden = false;
}
function closePlayerActions() {
  const modal = $('playerActions');
  if (modal) modal.hidden = true;
  actionsSeat = null;
}

// -- WebSocket ------------------------------------------------------------------
function send(obj) {
  if (sessionReplaced || ws?.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(obj));
  return true;
}

function sendAction(action) {
  if (awaitingAction) return false;
  if (!send({ type: 'action', action })) {
    setStatus('ارتباط با میز قطع است؛ در حال اتصال دوباره…');
    return false;
  }
  awaitingAction = true;
  selectedCardId = null;
  return true;
}

function connect() {
  let joined = false;
  setStatus('در حال اتصال به میز…');
  ws = new WebSocket(wsUrl());
  ws.addEventListener('open', () => {
    if (token && roomId) {
      ws.send(JSON.stringify({ type: 'rejoin', roomId, token }));
    } else if (joinCode) {
      ws.send(JSON.stringify({ type: 'joinCode', code: joinCode, name: myName() }));
    } else if (roomId) {
      ws.send(JSON.stringify({ type: 'join', roomId, name: myName() }));
    } else {
      setStatus('میز مشخص نیست؛ به فهرست میزها برگردید.');
    }
  });
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === 'joined') {
      joined = true;
      $('felt').inert = false;
      reconnectAttempts = 0;
      mySeat = msg.seat;
      token = msg.token;
      roomId = msg.roomId;
      if (msg.game) game = msg.game;
      localStorage.setItem(`pasur-token-${roomId}`, token);
      setFelt();
      if (voice.active) send({ type: 'voiceReady', ready: true });
    } else if (msg.type === 'state') {
      awaitingAction = false;
      state = msg;
      clockOffset = (msg.serverTime || Date.now()) - performance.now();
      if (mySeat === null) mySeat = msg.seat;
      // The gift catalog may have arrived/changed: re-render the drawer.
      const key = JSON.stringify(msg.gifts || []);
      if (key !== giftCatalogKey) {
        giftCatalogKey = key;
        const drawer = $('giftDrawer');
        if (drawer && !drawer.hidden) renderGiftTabs();
      }
      render();
    } else if (msg.type === 'chat') {
      appendChat(chatLineEl(msg));
    } else if (msg.type === 'chatHistory') {
      for (const m of msg.messages || []) appendChat(chatLineEl(m));
    } else if (msg.type === 'gift') {
      const fromName = msg.from === mySeat ? 'شما' : state?.players[msg.from]?.name || 'بازیکن';
      showGift(msg.to, msg.emoji || giftEmojiFor(msg.giftId), fromName);
    } else if (msg.type === 'moderation') {
      const targetName = msg.seat === mySeat ? 'شما' : state?.players[msg.seat]?.name || 'بازیکن';
      appendChat(systemLineEl(
        msg.action === 'muted'
          ? `${targetName} توسط میزبان بی‌صدا شد.`
          : `${targetName} دوباره می‌تواند حرف بزند.`,
      ));
    } else if (msg.type === 'reportResult') {
      setStatus('گزارشت ثبت شد؛ بررسی می‌کنیم.');
    } else if (msg.type === 'blockResult') {
      if (msg.blocked) blockedSeats.add(msg.target);
      else blockedSeats.delete(msg.target);
      renderPlayersRow();
      setStatus(msg.blocked ? 'این بازیکن بلاک شد.' : 'بلاک برداشته شد.');
    } else if (msg.type === 'voice') {
      if (!blockedSeats.has(msg.from)) {
        voice.handleSignal(msg.from, msg.kind, msg.data, sendVoiceSignal).then(() => {
          voice.setPeerMuted(msg.from, myMutedPeers.has(msg.from) || mutedSeats.has(msg.from));
        });
      }
    } else if (msg.type === 'error') {
      awaitingAction = false;
      errorText = msg.message;
      if (!joined) $('felt').inert = true;
      updateCountdowns();
    } else if (msg.type === 'sessionReplaced') {
      sessionReplaced = true;
      state = null;
      errorText = '';
      $('felt').inert = true;
      voice.disable();
      setStatus('این صندلی در زبانهٔ دیگری فعال شد.');
      ws.close();
    } else if (msg.type === 'left') {
      if (roomId) localStorage.removeItem(`pasur-token-${roomId}`);
      location.href = 'lobby.html';
    }
  });
  ws.addEventListener('close', () => {
    if (sessionReplaced) return;
    state = null;
    awaitingAction = false;
    errorText = '';
    $('felt').inert = true;
    setPtt(false);
    for (const id of voice.peers.keys()) voice.removePeer(id);
    voicePeers.clear();
    // Reconnect with the saved token; the room keeps the seat and a bot
    // plays for us meanwhile.
    reconnectAttempts += 1;
    if (reconnectAttempts > 30) {
      setStatus('اتصال قطع شد؛ صفحه را تازه کنید یا به فهرست میزها برگردید.');
      return;
    }
    setStatus('اتصال قطع شد — در حال اتصال دوباره…');
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 2000);
  });
  ws.addEventListener('error', () => {
    // 'close' follows and retries.
  });
}

$('leaveBtn').addEventListener('click', () => {
  if (roomId) localStorage.removeItem(`pasur-token-${roomId}`);
  voice.disable();
  send({ type: 'leave' });
  setTimeout(() => {
    location.href = 'lobby.html';
  }, 300);
});

// -- chat ---------------------------------------------------------------
function sendChatText() {
  if (isSilent()) {
    setStatus('در میز سکوت نمی‌شود حرف زد یا چت کرد.');
    return;
  }
  const input = $('chatInput');
  const text = input.value.trim();
  if (!text) return;
  send({ type: 'chat', text });
  input.value = '';
  input.focus();
}
$('chatSendBtn').addEventListener('click', sendChatText);
$('chatInput').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') sendChatText();
});

// -- voice --------------------------------------------------------------
let selfMuted = false;
function toggleSelfMute() {
  selfMuted = !selfMuted;
  voice.setSelfMuted(selfMuted);
  $('selfMuteBtn').textContent = selfMuted ? '🔊 رفع بی‌صدایی خودم' : '🔇 بی‌صدا کردن خودم';
  if (selfMuted) setPtt(false);
}
$('voiceBtn').addEventListener('click', async () => {
  if (isSilent()) {
    setStatus('در میز سکوت نمی‌شود حرف زد یا چت کرد.');
    return;
  }
  const btn = $('voiceBtn');
  if (voice.active) {
    setPtt(false);
    voice.disable();
    voicePeers.clear();
    send({ type: 'voiceReady', ready: false });
    btn.textContent = '🎙️ روشن کردن صدا';
    $('pttBtn').disabled = true;
    $('selfMuteBtn').disabled = true;
    return;
  }
  btn.disabled = true;
  const ok = await voice.enable();
  btn.disabled = false;
  if (!ok) {
    setStatus('دسترسی به میکروفون ممکن نشد؛ اجازهٔ مرورگر را بررسی کنید.');
    return;
  }
  if (sessionReplaced) {
    voice.disable();
    return;
  }
  btn.textContent = '🎙️ خاموش کردن صدا';
  $('pttBtn').disabled = false;
  $('selfMuteBtn').disabled = false;
  $('voiceHint').textContent = 'دکمهٔ «نگه دار» را نگه دار تا حرف بزنی؛ بقیه صدایت را می‌شنوند.';
  send({ type: 'voiceReady', ready: true });
});

const pttBtn = $('pttBtn');
const setPtt = (on) => {
  on = Boolean(on && voice.active && !selfMuted && !mutedSeats.has(mySeat));
  voice.setTalking(on);
  pttBtn.classList.toggle('talking', on);
  pttBtn.textContent = on ? '🎙️ در حال حرف زدن…' : 'نگه دار تا حرف بزنی';
};
pttBtn.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  ev.preventDefault();
  setPtt(true);
});
for (const evName of ['pointerup', 'pointercancel', 'pointerleave']) {
  pttBtn.addEventListener(evName, () => setPtt(false));
}
pttBtn.addEventListener('contextmenu', (ev) => ev.preventDefault());
pttBtn.addEventListener('keydown', (event) => {
  if (event.code === 'Space' || event.code === 'Enter') {
    event.preventDefault();
    setPtt(true);
  }
});
pttBtn.addEventListener('keyup', () => setPtt(false));
pttBtn.addEventListener('blur', () => setPtt(false));
window.addEventListener('blur', () => setPtt(false));
window.addEventListener('pagehide', () => voice.disable());

$('selfMuteBtn').addEventListener('click', toggleSelfMute);

// -- gifts (free row) ---------------------------------------------------
document.querySelectorAll('#giftRow button[data-gift]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const giftId = btn.dataset.gift;
    const gift = GIFTS.find((g) => g.id === giftId) || { id: giftId, emoji: '🎁', fa: giftId, price: 0 };
    armGift({ ...gift, price: 0 });
  });
});

// -- plates: mic / gift buttons / tap for actions ------------------------
for (let d = 0; d < 4; d++) {
  const seatEl = $('seat' + d);
  if (!seatEl) continue;
  const micBtn = $('mic' + d);
  if (micBtn) {
    micBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const seat = seatOfDisplay(d);
      if (seat === mySeat) {
        toggleSelfMute();
        return;
      }
      openPlayerActions(seat);
    });
  }
  const giftBtn = $('plateGift' + d);
  if (giftBtn) {
    giftBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const seat = seatOfDisplay(d);
      if (seat === mySeat) {
        openGiftDrawer(null);
        return;
      }
      openGiftDrawer(seat);
    });
  }
  seatEl.addEventListener('click', () => {
    const seat = seatOfDisplay(d);
    if (seat === mySeat) return;
    if (armedGift) {
      sendGiftTo(seat, armedGift);
      return;
    }
    openPlayerActions(seat);
  });
}

// -- corner icon controls: chat panel, music + settings ----------------------
function closeSettingsPanel() {
  const panel = $('settingsPanel');
  const btn = $('settingsBtn');
  if (panel) panel.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
  closeTableMenu();
}

function closeTableMenu() {
  const menu = $('tableMenu');
  const btn = $('tableMenuBtn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function openTableMenu() {
  const menu = $('tableMenu');
  const btn = $('tableMenuBtn');
  if (!menu) return;
  const open = menu.hidden;
  closeAllPanels();
  menu.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

function openSocialPanel() {
  const panel = $('socialPanel');
  const btn = $('chatPanelBtn');
  if (!panel) return;
  const open = panel.hidden;
  closeAllPanels();
  if (open) {
    panel.hidden = false;
    btn?.setAttribute('aria-expanded', 'true');
    $('socialClose').focus({ preventScroll: true });
  }
}

function closeSocialPanel() {
  const panel = $('socialPanel');
  const btn = $('chatPanelBtn');
  const restoreFocus = panel?.contains(document.activeElement);
  if (panel) panel.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) btn?.focus({ preventScroll: true });
}

function wireCornerControls() {
  mountAppearance($('appearanceBtn'));
  const musicToggle = $('musicToggle');
  const sfxToggle = $('sfxToggle');
  const musicBtn = $('musicBtn');
  wireTableAudio(musicBtn, musicToggle, sfxToggle);

  const settingsBtn = $('settingsBtn');
  const settingsPanel = $('settingsPanel');
  if (settingsBtn && settingsPanel) {
    settingsBtn.addEventListener('click', () => {
      const open = settingsPanel.hidden;
      closeAllPanels();
      settingsPanel.hidden = !open;
      settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  const menuBtn = $('tableMenuBtn');
  if (menuBtn) menuBtn.addEventListener('click', openTableMenu);
  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!target || typeof target.closest !== 'function') return;
    const settingsPanel = $('settingsPanel');
    if (settingsPanel && !settingsPanel.hidden
      && !settingsPanel.contains(target) && target !== settingsBtn && target !== musicBtn) {
      closeSettingsPanel();
    }
    const menu = $('tableMenu');
    const menuBtn = $('tableMenuBtn');
    if (menu && !menu.hidden && !menu.contains(target) && target !== menuBtn) closeTableMenu();
  });
}
wireCornerControls();

// -- side-panel buttons ---------------------------------------------------
const chatPanelBtn = $('chatPanelBtn');
if (chatPanelBtn) chatPanelBtn.addEventListener('click', openSocialPanel);
const socialCloseBtn = $('socialClose');
if (socialCloseBtn) socialCloseBtn.addEventListener('click', closeSocialPanel);
const chatPackBtn = $('chatPackBtn');
if (chatPackBtn) chatPackBtn.addEventListener('click', openChatPack);
$('chatPackClose').addEventListener('click', closeChatPack);
$('chatPackModal').addEventListener('click', (ev) => {
  if (ev.target === $('chatPackModal')) closeChatPack();
});
$('stickerBtn').addEventListener('click', openStickerDrawer);
$('stickerClose').addEventListener('click', closeStickerDrawer);
$('stickerClose2').addEventListener('click', closeStickerDrawer);
$('stickerBackdrop').addEventListener('click', closeStickerDrawer);
$('stickerBuyBtn').addEventListener('click', () => {
  setStatus('بستهٔ شکلک VIP (۱۰۰۰ سکه، ۷ روز) را از فروشگاه در صفحهٔ پروفایل بخرید.');
});
$('giftBtn').addEventListener('click', () => openGiftDrawer(null));
$('giftClose').addEventListener('click', closeGiftDrawer);
$('giftClose2').addEventListener('click', closeGiftDrawer);
$('giftBackdrop').addEventListener('click', closeGiftDrawer);
$('prizeToggle').addEventListener('click', (event) => {
  const collapsed = $('prizePanel').classList.toggle('collapsed');
  event.currentTarget.setAttribute('aria-expanded', String(!collapsed));
  $('prizeChevron').textContent = collapsed ? '▾' : '▴';
});

// -- per-player actions modal ---------------------------------------------
$('paMute').addEventListener('click', () => {
  if (actionsSeat === null) return;
  const muted = !myMutedPeers.has(actionsSeat);
  if (muted) myMutedPeers.add(actionsSeat);
  else myMutedPeers.delete(actionsSeat);
  voice.setPeerMuted(actionsSeat, muted);
  const micBtn = $('mic' + displaySeat(actionsSeat));
  if (micBtn) micBtn.classList.toggle('peer-muted', muted);
  openPlayerActions(actionsSeat); // refresh labels
  setStatus(muted ? 'صدای این بازیکن برای تو قطع شد.' : 'صدای این بازیکن برگشت.');
});
$('paReport').addEventListener('click', () => {
  if (actionsSeat === null) return;
  send({ type: 'report', target: actionsSeat, reason: 'گزارش از میز' });
  closePlayerActions();
});
$('paBlock').addEventListener('click', () => {
  if (actionsSeat === null) return;
  const isBlocked = blockedSeats.has(actionsSeat);
  send({ type: isBlocked ? 'unblock' : 'block', target: actionsSeat });
  closePlayerActions();
});
$('paHostMute').addEventListener('click', () => {
  if (actionsSeat === null) return;
  send({ type: 'hostMute', target: actionsSeat, muted: !mutedSeats.has(actionsSeat) });
  closePlayerActions();
});
$('paClose').addEventListener('click', closePlayerActions);
$('playerActions').addEventListener('click', (ev) => {
  if (ev.target === $('playerActions')) closePlayerActions();
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') closeAllPanels();
});

connect();

$('waitingStart').addEventListener('click', () => send({ type: 'start' }));
