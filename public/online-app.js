// Online table — browser driver for a server room (Shelem or Hokm).
// The server owns the game: this file only renders the censored state it
// receives and sends the human's actions back over the WebSocket.
// Same 3D look, same two-tap play, same panels as the bot tables.
// Reconnect: a dropped socket rejoins the same seat with the saved token.

import { cardId, sortHand, teamOf } from '../src/shelem.js';
import {
  $,
  SUIT_FA,
  SUIT_SYMBOL,
  avatarText,
  cardEl,
  faNum,
  rankLabel,
  renderTrumpBadge,
  suitMark,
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
let armedGift = null; // gift id armed from the gift row, then tap a player
let meSpeaking = false;
const voicePeers = new Set(); // seats with an active/pending peer connection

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
  if (!voice.active || !state) return;
  for (const p of state.players) {
    if (p.isBot || p.seat === mySeat || !p.connected) continue;
    if (p.seat > mySeat && !voicePeers.has(p.seat)) {
      voicePeers.add(p.seat);
      voice.connectTo(p.seat, sendVoiceSignal).then((ok) => {
        if (!ok) voicePeers.delete(p.seat);
      });
    }
  }
  for (const seat of [...voicePeers]) {
    const p = state.players[seat];
    if (!p || p.isBot || !p.connected) {
      voicePeers.delete(seat);
      voice.removePeer(seat);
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

function renderPlayersRow() {
  const row = $('playersRow');
  row.innerHTML = '';
  if (!state) return;
  for (const p of state.players) {
    if (p.isBot || p.seat === mySeat) continue;
    const chip = document.createElement('span');
    chip.className = 'player-chip';
    chip.textContent = p.name + (mutedSeats.has(p.seat) ? ' 🔇' : '');
    chip.title = armedGift ? 'بزن تا هدیه را بفرستی' : p.name;
    chip.addEventListener('click', () => {
      if (!armedGift) return;
      send({ type: 'gift', to: p.seat, giftId: armedGift });
      armedGift = null;
      document.querySelectorAll('#giftRow button').forEach((b) => b.classList.remove('armed'));
      setStatus('هدیه فرستاده شد.');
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
  for (const cls of FELT_CLASSES) felt.classList.remove(cls);
  // The player's equipped shop felt wins; otherwise Hokm keeps its blue
  // felt and Shelem its green one.
  const equipped = state && state.cosmetics ? state.cosmetics.felt : 'felt-classic';
  if (equipped && equipped !== 'felt-classic') felt.classList.add(equipped);
  else if (game === 'hokm') felt.classList.add('felt-blue');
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

  // Scores.
  if (s.game === 'shelem') {
    $('scores').innerHTML =
      `<span class="score-side">شما</span><b>${faNum(s.matchScores[0])}</b>` +
      `<span class="dash">—</span><b>${faNum(s.matchScores[1])}</b>` +
      `<span class="score-side">حریف</span>`;
    $('matchInfo').textContent = `دست ${faNum(s.handNumber)} · تا ۱۱۵`;
    renderTrumpBadge(
      $('trump'),
      s.trump,
      s.currentBid !== null && s.currentBid !== undefined
        ? `بالاترین پیشنهاد ${faNum(s.currentBid)} از ${s.highestBidder === mySeat ? 'شما' : s.players[s.highestBidder]?.name}`
        : null,
    );
  } else {
    $('scores').innerHTML =
      `<span class="score-side">شما</span><b>${faNum(s.matchPoints[0])}</b>` +
      `<span class="dash">—</span><b>${faNum(s.matchPoints[1])}</b>` +
      `<span class="score-side">حریف</span>`;
    $('matchInfo').textContent =
      `دست ${faNum(s.roundNumber)} · ${faNum(s.teamTricks[0])}–${faNum(s.teamTricks[1])} · تا ۷`;
    const rulerName = s.ruler === null || s.ruler === undefined ? '—' : nameFor(s.ruler);
    renderTrumpBadge(
      $('trump'),
      s.trump,
      s.trump ? `حاکم: ${rulerName}` : `حاکم: ${rulerName} — در حال انتخاب حکم…`,
    );
  }

  // Deal animation: only for the render right after a new hand/round.
  const handNo = s.game === 'shelem' ? s.handNumber : s.roundNumber;
  if (lastHandNo !== null && handNo !== lastHandNo) dealAnim = true;
  lastHandNo = handNo;

  // Seats: card backs + tricks won + names.
  for (let d = 0; d < 4; d++) {
    const seat = seatOfDisplay(d);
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
    const avatarEl = $('avatar' + d);
    if (avatarEl) avatarEl.textContent = avatarText(nameFor(seat));
    const infoEl = $('info' + d);
    if (infoEl) {
      infoEl.textContent =
        `${faNum(s.handCounts[seat])} ورق · ${faNum(s.tricksWon[seat])} دست`;
    }
  }

  // Turn glow on the active seat.
  const activePlayer =
    s.phase === 'bidding' ? s.bidTurn
    : s.phase === 'trumpPick' ? s.ruler
    : s.phase === 'playing' ? s.currentPlayer
    : (s.phase === 'kitty' || s.phase === 'discard') ? s.bidder
    : null;
  for (let d = 0; d < 4; d++) {
    $('seat' + d).classList.toggle('active-turn', activePlayer !== null && seatOfDisplay(d) === activePlayer);
  }

  // Current trick / collect animation.
  renderTrick();

  // Human hand.
  const handEl = $('hand0');
  handEl.innerHTML = '';
  const hand = sortHand(s.hand, s.trump);
  const inDiscard = s.phase === 'discard' && s.canDiscard;
  const inPlay = s.phase === 'playing' && s.currentPlayer === mySeat;
  const legal = inPlay ? s.legalCards : hand;
  hand.forEach((card, idx) => {
    const isLegal = legal.some((c) => cardId(c) === cardId(card));
    const el = cardEl(card, {
      selectable: inDiscard || inPlay,
      legal: inDiscard || isLegal,
      selected:
        selectedCardId === cardId(card) ||
        (inDiscard && discardSelection.has(cardId(card))),
      markLegal: inPlay && isLegal,
    });
    const offset = idx - (hand.length - 1) / 2;
    el.style.setProperty('--fan', `${(offset * 1.8).toFixed(1)}deg`);
    el.style.setProperty('--fany', `${Math.min(offset * offset * 0.5, 18).toFixed(1)}px`);
    if (dealAnim) {
      el.classList.add('deal-in');
      el.style.animationDelay = `${idx * 55}ms`;
    }
    el.addEventListener('click', () => onHumanCardClick(card, inDiscard, inPlay, isLegal));
    handEl.appendChild(el);
  });
  dealAnim = false;

  renderBidPanel();
  renderDiscardPanel();
  renderTrumpPanel();
  renderOverlay();
  setStatus(s.statusText || '');
  errorText = null; // a fresh state clears the last error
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
      const gen = renderGen;
      trickEl.innerHTML = '';
      trickEl.classList.add('collecting', `collect-${displaySeat(state.lastTrick.winner)}`);
      for (const play of state.lastTrick.plays) {
        trickEl.appendChild(trickWhoEl(play, nameFor(play.player)));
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
    trickEl.appendChild(trickWhoEl(play, nameFor(play.player)));
  }
}

function renderBidPanel() {
  const panel = $('bidPanel');
  panel.innerHTML = '';
  if (!(state.phase === 'bidding' && state.bidTurn === mySeat)) return;
  const passBtn = document.createElement('button');
  passBtn.type = 'button';
  passBtn.textContent = 'پاس';
  passBtn.addEventListener('click', () => sendAction({ type: 'bid', amount: null }));
  panel.appendChild(passBtn);
  for (const amount of state.legalBid) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = amount === 165 ? 'شلم! ۱۶۵' : faNum(amount);
    btn.title = `پیشنهاد ${faNum(amount)}`;
    if (amount === 165) btn.classList.add('primary');
    btn.addEventListener('click', () => sendAction({ type: 'bid', amount }));
    panel.appendChild(btn);
  }
}

function renderDiscardPanel() {
  const panel = $('discardPanel');
  panel.innerHTML = '';
  if (!state.canDiscard) return;
  const label = document.createElement('span');
  label.textContent = `۴ ورق برای زمین انتخاب کنید (${discardSelection.size} از ۴) — امتیاز ورق‌های زمین به تیم شما می‌رسد.`;
  panel.appendChild(label);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'تأیید دور ریختن';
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

function renderTrumpPanel() {
  const panel = $('trumpPanel');
  panel.innerHTML = '';
  if (!state.canPickTrump) return;
  const label = document.createElement('span');
  label.textContent = 'شما حاکم هستید — حکم را انتخاب کنید:';
  panel.appendChild(label);
  for (const suit of SUITS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `<span class="pip">${suitMark(suit)}</span>${SUIT_FA[suit]}`;
    if (suit === 'H' || suit === 'D') btn.classList.add('red-suit');
    btn.addEventListener('click', () => sendAction({ type: 'trump', suit }));
    panel.appendChild(btn);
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
  let html = '';
  if (s.game === 'shelem' && s.handResult) {
    const r = s.handResult;
    const bidderName = r.bidder === mySeat ? 'شما' : s.players[r.bidder]?.name;
    const yourTeamPoints = teamOf(mySeat) === 0 ? r.handPoints.team0 : r.handPoints.team1;
    const oppPoints = 165 - yourTeamPoints;
    html = `
      <h2>${finished ? 'پایان مسابقه' : 'پایان دست'}</h2>
      <p>پیشنهاددهنده: ${bidderName} — پیشنهاد ${r.bid}<br>
      تیم پیشنهاددهنده ${r.bidderPoints} امتیاز گرفت و ${r.made ? 'به پیشنهادش رسید' : 'به پیشنهادش نرسید'}.</p>
      <p>امتیاز این دست — تیم شما: ${yourTeamPoints} | تیم حریف: ${oppPoints}</p>
      <p>امتیاز مسابقه — تیم شما: ${s.matchScores[0]} | تیم حریف: ${s.matchScores[1]}</p>`;
    if (finished) {
      html += `<p>${s.matchWinnerTeam === teamOf(mySeat) ? 'تیم شما برندهٔ مسابقه شد!' : 'تیم حریف برندهٔ مسابقه شد.'}</p>`;
    }
  } else if (s.game === 'hokm' && s.roundResult) {
    const r = s.roundResult;
    const winnerName = r.winnerTeam === teamOf(mySeat) ? 'تیم شما' : 'تیم حریف';
    const kotText = r.rulerKotted
      ? 'کت حاکم! تیم حاکم ۷-۰ باخت و ۳ امتیاز به تیم برنده رسید.'
      : r.kot
        ? 'کت! تیم برنده ۷-۰ برد و ۲ امتیاز گرفت.'
        : '';
    html = `
      <h2>${finished ? 'پایان مسابقه' : 'پایان دست'}</h2>
      <p>${winnerName} این دست را برد (${r.tricksTeam0} - ${r.tricksTeam1} دست) و ${r.points} امتیاز گرفت.</p>
      <p>${kotText}</p>
      <p>حکم این دست: ${SUIT_FA[r.trump]} ${SUIT_SYMBOL[r.trump]} — حاکم: ${nameFor(r.ruler)}</p>
      <p>امتیاز مسابقه — تیم شما: ${s.matchPoints[0]} | تیم حریف: ${s.matchPoints[1]}</p>`;
    if (finished) {
      html += `<p>${s.matchWinnerTeam === teamOf(mySeat) ? 'تیم شما برندهٔ مسابقه شد!' : 'تیم حریف برندهٔ مسابقه شد.'}</p>`;
    }
  }
  if (!finished) html += `<p>دست بعد تا <span id="nextIn">…</span> ثانیهٔ دیگر شروع می‌شود.</p>`;
  card.innerHTML = html;
  if (finished) {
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
function updateCountdowns() {
  const statusEl = $('status');
  let text = errorText || baseStatus;
  if (state && state.turnDeadline && state.currentPlayer === mySeat && state.phase === 'playing') {
    const secs = Math.max(0, Math.ceil((state.turnDeadline - Date.now()) / 1000));
    text += ` — ${secs} ثانیه مانده`;
  }
  if (statusEl) statusEl.textContent = text;
  const nextIn = document.getElementById('nextIn');
  if (nextIn && state && state.nextHandAt) {
    nextIn.textContent = String(Math.max(0, Math.ceil((state.nextHandAt - Date.now()) / 1000)));
  }
}
setInterval(updateCountdowns, 1000);

// -- WebSocket ------------------------------------------------------------------
function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function sendAction(action) {
  selectedCardId = null;
  send({ type: 'action', action });
}

function connect() {
  setStatus('در حال اتصال به میز…');
  ws = new WebSocket(wsUrl());
  ws.addEventListener('open', () => {
    reconnectAttempts = 0;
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
      mySeat = msg.seat;
      token = msg.token;
      roomId = msg.roomId;
      if (msg.game) game = msg.game;
      localStorage.setItem(`pasur-token-${roomId}`, token);
      setFelt();
    } else if (msg.type === 'state') {
      state = msg;
      if (mySeat === null) mySeat = msg.seat;
      render();
    } else if (msg.type === 'chat') {
      appendChat(chatLineEl(msg));
    } else if (msg.type === 'chatHistory') {
      for (const m of msg.messages || []) appendChat(chatLineEl(m));
    } else if (msg.type === 'gift') {
      const gift = GIFTS.find((g) => g.id === msg.giftId);
      const fromName = msg.from === mySeat ? 'شما' : state?.players[msg.from]?.name || 'بازیکن';
      showGift(msg.to, msg.emoji || gift?.emoji || '🎁', fromName);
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
      voice.handleSignal(msg.from, msg.kind, msg.data, sendVoiceSignal);
    } else if (msg.type === 'error') {
      errorText = msg.message;
      updateCountdowns();
    } else if (msg.type === 'left') {
      location.href = 'lobby.html';
    }
  });
  ws.addEventListener('close', () => {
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
  send({ type: 'leave' });
  setTimeout(() => {
    location.href = 'lobby.html';
  }, 300);
});

// -- chat ---------------------------------------------------------------
function sendChatText() {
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
$('voiceBtn').addEventListener('click', async () => {
  const btn = $('voiceBtn');
  btn.disabled = true;
  const ok = await voice.enable();
  btn.disabled = false;
  if (!ok) {
    setStatus('دسترسی به میکروفون ممکن نشد؛ اجازهٔ مرورگر را بررسی کنید.');
    return;
  }
  btn.textContent = '🎙️ صدا روشن است';
  btn.disabled = true; // stays on for this table session
  $('pttBtn').disabled = false;
  $('selfMuteBtn').disabled = false;
  $('voiceHint').textContent = 'دکمهٔ «نگه دار» را نگه دار تا حرف بزنی؛ بقیه صدایت را می‌شنوند.';
  syncVoicePeers();
});

const pttBtn = $('pttBtn');
const setPtt = (on) => {
  voice.setTalking(on);
  pttBtn.classList.toggle('talking', on);
  pttBtn.textContent = on ? '🎙️ در حال حرف زدن…' : 'نگه دار تا حرف بزنی';
};
pttBtn.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  setPtt(true);
});
for (const evName of ['pointerup', 'pointercancel', 'pointerleave']) {
  pttBtn.addEventListener(evName, () => setPtt(false));
}
pttBtn.addEventListener('contextmenu', (ev) => ev.preventDefault());

$('selfMuteBtn').addEventListener('click', () => {
  selfMuted = !selfMuted;
  voice.setSelfMuted(selfMuted);
  $('selfMuteBtn').textContent = selfMuted ? '🔊 رفع بی‌صدایی خودم' : '🔇 بی‌صدا کردن خودم';
  if (selfMuted) setPtt(false);
});

// -- gifts --------------------------------------------------------------
document.querySelectorAll('#giftRow button[data-gift]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const giftId = btn.dataset.gift;
    const others = state
      ? state.players.filter((p) => !p.isBot && p.seat !== mySeat && p.connected)
      : [];
    if (others.length === 1) {
      send({ type: 'gift', to: others[0].seat, giftId });
      return;
    }
    armedGift = giftId;
    document.querySelectorAll('#giftRow button').forEach((b) => b.classList.remove('armed'));
    btn.classList.add('armed');
    setStatus('هدیه انتخاب شد — حالا روی نام بازیکن در پایین بزن تا هدیه برود.');
  });
});

connect();

// A start button for the table creator: the lobby only seats players;
// the table starts when any seated player presses شروع (shown while
// the table is waiting and the human count is > 0).
const startBtn = document.createElement('button');
startBtn.type = 'button';
startBtn.textContent = 'شروع بازی (بات‌ها صندلی‌های خالی را می‌گیرند)';
startBtn.classList.add('primary');
startBtn.addEventListener('click', () => send({ type: 'start' }));
// The button lives under the status line and is shown only while waiting.
const statusWrap = document.querySelector('.status');
if (statusWrap) {
  const wrap = document.createElement('div');
  wrap.id = 'startWrap';
  wrap.style.marginTop = '8px';
  wrap.appendChild(startBtn);
  statusWrap.after(wrap);
  const refreshStartBtn = () => {
    const show = state && state.status === 'waiting' && state.players.some((p) => !p.isBot);
    wrap.style.display = show ? '' : 'none';
  };
  setInterval(refreshStartBtn, 500);
}
