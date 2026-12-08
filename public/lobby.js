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
const pendingSends = [];

function renderWallet() {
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
    while (pendingSends.length > 0) ws.send(pendingSends.shift());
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
      if (msg.coinsNotice) setStatus(msg.coinsNotice);
      renderWallet();
    } else if (msg.type === 'dailyResult') {
      if (msg.granted) setStatus(`+${fa(msg.amount)} سکهٔ روزانه گرفتی! (روز ${fa(msg.streak)} از ۷)`);
      else setStatus('سکهٔ روزانهٔ امروز را گرفته‌ای؛ فردا دوباره بیا.');
    } else if (msg.type === 'adResult') {
      if (msg.granted) setStatus(`+${fa(msg.coins)} سکه از تبلیغ گرفتی! (${fa(msg.remaining)} بار دیگر امروز)`);
      else setStatus('تبلیغ امروز تمام شد؛ فردا دوباره بیا.');
    } else if (msg.type === 'error') {
      setStatus(msg.message);
    }
  });
  ws.addEventListener('close', () => {
    wsReady = false;
    // Reconnect quietly; create/join clicks queue until it is back.
    setTimeout(connect, 2000);
  });
  ws.addEventListener('error', () => {
    // 'close' follows and retries.
  });
}

function send(obj) {
  const text = JSON.stringify(obj);
  if (wsReady && ws && ws.readyState === WebSocket.OPEN) ws.send(text);
  else pendingSends.push(text);
}

async function refreshRooms() {
  try {
    const res = await fetch('/api/rooms');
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
    row.className = 'room-row';
    const info = document.createElement('div');
    info.className = 'room-info';
    const players = room.players.length > 0 ? room.players.join('، ') : 'هنوز کسی نیست';
    const feeText = room.entryFee > 0 ? ` — ورودی: ${fa(room.entryFee)} سکه` : ' — رایگان';
    info.innerHTML =
      `<strong>${room.gameFa}</strong> — ${players} ` +
      `<span class="room-seats">(${room.humanCount} بازیکن، ${room.openSeats} صندلی خالی)${feeText}</span>`;
    const btn = document.createElement('button');
    btn.type = 'button';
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
    private: $('createPrivate').checked,
    entryFee: fee,
    name: playerName(),
  });
});

$('joinCodeBtn').addEventListener('click', () => {
  const code = $('joinCode').value.trim().toUpperCase();
  if (code.length !== 5) {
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
  dailyBtn.disabled = true;
  send({ type: 'daily' });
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
      send({ type: 'adWatch' });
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
  send({ type: 'identify', playerId: playerId(), name: playerName() });
});

connect();
refreshRooms();
setInterval(refreshRooms, 5000);
renderWallet();
