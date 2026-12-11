// Lobby page — list open tables, create a table, join by code.
// The lobby opens one WebSocket to /ws for create/join; the table list
// itself is plain HTTP (GET /api/rooms, refreshed every 5 s).
// On 'joined' the browser moves to the online table page; the token is
// saved so a refresh or a dropped connection rejoins the same seat.
// Accounts: the browser keeps a persistent guest player id in
// localStorage and identifies on connect; the wallet bar shows coins,
// the daily reward and the rewarded-ad placeholder (clearly marked).

import { wsUrl } from './client-config.js';

import { $ } from './table-ui.js';

const nameInput = $('playerName');
const statusEl = $('lobbyStatus');
const roomListEl = $('roomList');
const coinsEl = $('walletCoins');
const dailyBtn = $('dailyBtn');
const dailyInfoEl = $('dailyInfo');
const adBtn = $('adBtn');
const adSlotEl = $('adSlot');
const adCountEl = $('adCount');

// ۱۰٪ حق میز از جایزه کم می‌شود (قرارداد 0.7.0).
const RAKE_RATE = 0.10;

// جایزهٔ میز: ۴ بازیکن ورودی می‌دهند، ۱۰٪ حق میز کم می‌شود.
function potPreview(entryFee) {
  const pot = 4 * entryFee;
  return pot - Math.floor(pot * RAKE_RATE);
}

function modeFa(mode) {
  return mode === 'silent' ? 'سکوت' : 'ویس‌چت';
}

function renderTopbar() {
  const name = (profile && profile.name) || (nameInput.value.trim() || 'بازیکن');
  $('topName').textContent = name;
  $('topAvatar').textContent = (name.trim()[0] || 'ب').toUpperCase();
  $('topLevel').textContent = fa(profile ? profile.level : 1);
  if (profile && typeof profile.xpIntoLevel === 'number' && profile.xpPerLevel) {
    $('topXpFill').style.width = `${Math.round((profile.xpIntoLevel / profile.xpPerLevel) * 100)}%`;
    $('topXpText').textContent = `${fa(profile.xpIntoLevel)} / ${fa(profile.xpPerLevel)}`;
  }
  $('topCoins').textContent = profile ? fa(profile.coins) : '…';
  $('topDiamonds').textContent = profile ? fa(profile.diamonds ?? 0) : '…';
  $('topVip').classList.toggle('active', !!(profile && profile.vip));
}

// پیش‌انتخاب بازی و حالت از ?game=&mode= (از کارت‌های خانه می‌آید).
const urlParams = new URLSearchParams(location.search);
const urlGame = urlParams.get('game');
if (urlGame === 'shelem' || urlGame === 'hokm') $('createGame').value = urlGame;
const urlMode = urlParams.get('mode');
if (urlMode === 'silent' || urlMode === 'voice') $('createMode').value = urlMode;

function fa(n) {
  return Number(n).toLocaleString('fa-IR');
}

function playerName() {
  const name = nameInput.value.trim().slice(0, 24);
  if (name) localStorage.setItem('pasur-name', name);
  return name || 'بازیکن';
}

function playerId() {
  let id = localStorage.getItem('pasur-player-id');
  if (!id) {
    id = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem('pasur-player-id', id);
  }
  return id;
}

function setStatus(text) {
  statusEl.textContent = text;
}

nameInput.value = localStorage.getItem('pasur-name') || '';

let profile = null;
let ws = null;
let wsReady = false;

function renderWallet() {
  renderTopbar();
  if (!profile) {
    coinsEl.textContent = '…';
    dailyBtn.disabled = true;
    dailyInfoEl.textContent = '';
    adBtn.disabled = true;
    return;
  }
  coinsEl.textContent = fa(profile.coins);
  if (profile.daily && profile.daily.canClaim) {
    dailyBtn.disabled = false;
    dailyBtn.textContent = `گرفتن سکهٔ روزانه (${fa(profile.daily.nextAmount)})`;
    dailyInfoEl.textContent = `روز ${fa(profile.daily.day)} از ۷ — رشتهٔ ${fa(profile.daily.streak)} روز`;
  } else {
    dailyBtn.disabled = true;
    dailyBtn.textContent = 'سکهٔ روزانه گرفته شد';
    dailyInfoEl.textContent = profile.daily ? `رشتهٔ ${fa(profile.daily.streak)} روز` : '';
  }
  if (profile.ads) {
    adBtn.disabled = profile.ads.remaining <= 0;
    adBtn.textContent = profile.ads.remaining > 0
      ? `تماشای تبلیغ (۱۰۰ سکه، ${fa(profile.ads.remaining)} بار مانده)`
      : 'تبلیغ امروز تمام شد';
  }
}

function connect() {
  ws = new WebSocket(wsUrl());
  ws.addEventListener('open', () => {
    wsReady = true;
    setStatus('');
    send({ type: 'identify', playerId: playerId(), name: playerName() });
  });
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === 'joined') {
      localStorage.setItem(`pasur-token-${msg.roomId}`, msg.token);
      location.href = `table-online.html?game=${encodeURIComponent(msg.game || '')}&room=${encodeURIComponent(msg.roomId)}`;
    } else if (msg.type === 'profile') {
      profile = msg.profile;
      localStorage.setItem('pasur-player-id', profile.id);
      if (msg.coinsNotice) setStatus(msg.coinsNotice);
      renderWallet();
    } else if (msg.type === 'dailyResult') {
      if (msg.granted) {
        const dia = msg.diamonds ? ` و +${fa(msg.diamonds)} الماس` : '';
        setStatus(`+${fa(msg.amount)} سکهٔ روزانه گرفتی! (روز ${fa(msg.streak)} از ۷)${dia}`);
      } else setStatus('سکهٔ روزانهٔ امروز را گرفته‌ای؛ فردا دوباره بیا.');
    } else if (msg.type === 'adResult') {
      if (msg.granted) setStatus(`+${fa(msg.coins)} سکه از تبلیغ گرفتی! (${fa(msg.remaining)} بار دیگر امروز)`);
      else setStatus('تبلیغ امروز تمام شد؛ فردا دوباره بیا.');
    } else if (msg.type === 'error') {
      setStatus(msg.message);
    }
  });
  ws.addEventListener('close', () => {
    wsReady = false;
    setStatus('اتصال قطع شد؛ در حال اتصال دوباره…');
    setTimeout(connect, 2000);
  });
  ws.addEventListener('error', () => {
    // 'close' follows and retries.
  });
}

function send(obj) {
  const text = JSON.stringify(obj);
  if (!wsReady || ws?.readyState !== WebSocket.OPEN) {
    setStatus('ارتباط با لابی برقرار نیست؛ پس از اتصال دوباره امتحان کنید.');
    return false;
  }
  ws.send(text);
  return true;
}

async function refreshRooms() {
  try {
    const res = await fetch('/api/rooms');
    if (!res.ok) throw new Error('room list unavailable');
    const rooms = await res.json();
    renderRooms(rooms);
  } catch {
    roomListEl.innerHTML = '<p>نتوانستم فهرست میزها را بگیرم؛ اتصال را بررسی کنید.</p>';
  }
}

function renderRooms(rooms) {
  roomListEl.innerHTML = '';
  if (rooms.length === 0) {
    roomListEl.innerHTML = '<p>میز بازی نیست — یکی بسازید.</p>';
    return;
  }
  for (const room of rooms) {
    const row = document.createElement('div');
    row.className = 'room-row available';
    const info = document.createElement('div');
    info.className = 'room-info';
    const players = room.players.length > 0 ? room.players.join('، ') : 'هنوز کسی نیست';
    const fee = Number(room.entryFee) || 0;
    const feeText = fee > 0 ? ` — ورودی: ${fa(fee)} سکه` : ' — رایگان';
    const game = document.createElement('strong');
    game.textContent = room.gameFa;
    const mode = room.mode === 'silent' ? 'silent' : 'voice';
    const modeBadge = document.createElement('span');
    modeBadge.className = `mode-badge ${mode}`;
    modeBadge.textContent = room.modeFa || modeFa(mode);
    const seats = document.createElement('div');
    seats.className = 'room-seats';
    seats.textContent = `${fa(room.humanCount)} بازیکن، ${fa(room.openSeats)} صندلی خالی${feeText}`;
    info.append(game, modeBadge, document.createTextNode(` — ${players}`), seats);
    if (fee > 0) {
      const payout = document.createElement('span');
      payout.className = 'room-pot';
      payout.textContent = `جایزهٔ میز با چهار بازیکن: ${fa(potPreview(fee))} سکه`;
      info.appendChild(payout);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-green';
    btn.textContent = 'پیوستن';
    btn.addEventListener('click', () => {
      if (room.entryFee > 0 && profile && profile.coins < room.entryFee) {
        setStatus('سکهٔ شما برای این میز کافی نیست. سکهٔ روزانه بگیرید یا با ربات رایگان بازی کنید.');
        return;
      }
      setStatus('در حال پیوستن…');
      send({ type: 'join', roomId: room.id, name: playerName() });
    });
    row.append(info, btn);
    roomListEl.appendChild(row);
  }
}

$('createBtn').addEventListener('click', () => {
  const fee = Number($('createFee').value) || 0;
  if (fee > 0 && profile && profile.coins < fee) {
    setStatus('سکهٔ شما برای این میز کافی نیست. سکهٔ روزانه بگیرید یا با ربات رایگان بازی کنید.');
    return;
  }
  setStatus('در حال ساختن میز…');
  send({
    type: 'create',
    game: $('createGame').value,
    mode: $('createMode').value,
    private: $('createPrivate').checked,
    entryFee: fee,
    botLevel: $('createBotLevel').value,
    name: playerName(),
  });
});

$('joinCodeBtn').addEventListener('click', () => {
  const code = $('joinCode').value.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z]{5}$/.test(code)) {
    setStatus('کد اتاق باید ۵ حرف باشد.');
    return;
  }
  setStatus('در حال پیوستن…');
  send({ type: 'joinCode', code, name: playerName() });
});

$('joinCode').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') $('joinCodeBtn').click();
});

// Daily reward.
dailyBtn.addEventListener('click', () => {
  if (send({ type: 'daily' })) dailyBtn.disabled = true;
});

// Rewarded-ad placeholder: a clearly-marked simulated watch. The real
// ad network plugs in here later (same 'adWatch' message, same economy).
let adTimer = null;
adBtn.addEventListener('click', () => {
  if (!profile || !profile.ads || profile.ads.remaining <= 0) return;
  adSlotEl.hidden = false;
  adBtn.disabled = true;
  let left = 5;
  adCountEl.textContent = fa(left);
  adTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(adTimer);
      adTimer = null;
      adSlotEl.hidden = true;
      if (!send({ type: 'adWatch' })) renderWallet();
      return;
    }
    adCountEl.textContent = fa(left);
  }, 1000);
});

$('adCancelBtn').addEventListener('click', () => {
  if (adTimer) {
    clearInterval(adTimer);
    adTimer = null;
  }
  adSlotEl.hidden = true;
  renderWallet();
});

nameInput.addEventListener('change', () => {
  renderTopbar();
  send({ type: 'identify', playerId: playerId(), name: playerName() });
});

connect();
refreshRooms();
setInterval(refreshRooms, 5000);
renderWallet();
