// Profile page — coins, level, stats, achievements, daily reward,
// rewarded-ad placeholder and the cosmetics shop. Same WebSocket
// protocol as the lobby (identify / daily / shopBuy / shopEquip /
// adWatch); the server sends a fresh 'profile' after every change.

import { wsUrl } from './client-config.js';

import { $ } from './table-ui.js';

function fa(n) {
  return Number(n).toLocaleString('fa-IR');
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

const statusEl = $('profileStatus');
const nameInput = $('profileName');
const coinsEl = $('profileCoins');
const levelEl = $('profileLevel');
const xpEl = $('profileXp');
const xpFill = $('xpFill');
const statGames = $('statGames');
const statWins = $('statWins');
const statLosses = $('statLosses');
const dailyBtn = $('dailyBtn');
const dailyInfoEl = $('dailyInfo');
const adBtn = $('adBtn');
const adSlotEl = $('adSlot');
const adCountEl = $('adCount');
const achGrid = $('achGrid');
const shopBacks = $('shopBacks');
const shopFelts = $('shopFelts');

nameInput.value = localStorage.getItem('pasur-name') || '';

let profile = null;
let ws = null;

function setStatus(text) {
  statusEl.textContent = text;
}

function render() {
  if (!profile) return;
  nameInput.value = profile.name;
  coinsEl.textContent = fa(profile.coins);
  levelEl.textContent = fa(profile.level);
  xpEl.textContent = `${fa(profile.xpIntoLevel)} از ${fa(profile.xpPerLevel)}`;
  xpFill.style.width = `${Math.round((profile.xpIntoLevel / profile.xpPerLevel) * 100)}%`;
  statGames.textContent = fa(profile.gamesPlayed);
  statWins.textContent = fa(profile.wins);
  statLosses.textContent = fa(profile.losses);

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

  achGrid.innerHTML = '';
  for (const a of profile.achievements) {
    const el = document.createElement('div');
    el.className = 'ach' + (a.unlocked ? '' : ' locked');
    el.innerHTML =
      `<span class="ach-name">${a.unlocked ? '🏆 ' : '🔒 '}${a.name}</span>` +
      `<span class="ach-desc">${a.desc}</span>` +
      `<span class="ach-state">${a.unlocked ? 'باز شد' : 'قفل'}</span>`;
    achGrid.appendChild(el);
  }

  renderShop(shopBacks, 'back');
  renderShop(shopFelts, 'felt');
}

function renderShop(container, kind) {
  container.innerHTML = '';
  const owned = profile.shop.owned;
  const equipped = kind === 'back' ? profile.shop.back : profile.shop.felt;
  for (const item of profile.shop.catalog.filter((i) => i.kind === kind)) {
    const el = document.createElement('div');
    const isOwned = owned.includes(item.id);
    const isEquipped = equipped === item.id;
    el.className = 'shop-item' + (isEquipped ? ' equipped' : '');
    const preview = document.createElement('div');
    preview.className = `shop-preview ${item.id}`;
    const name = document.createElement('span');
    name.className = 'shop-name';
    name.textContent = item.name;
    const desc = document.createElement('span');
    desc.className = 'shop-desc';
    desc.textContent = item.desc;
    const price = document.createElement('span');
    price.className = 'price';
    price.textContent = item.price === 0 ? 'رایگان' : `${fa(item.price)} سکه`;
    const btn = document.createElement('button');
    btn.type = 'button';
    if (isEquipped) {
      btn.textContent = 'پوشیده شده';
      btn.disabled = true;
    } else if (isOwned) {
      btn.textContent = 'پوشیدن';
      btn.addEventListener('click', () => send({ type: 'shopEquip', itemId: item.id }));
    } else {
      btn.textContent = `خرید (${fa(item.price)} سکه)`;
      btn.disabled = profile.coins < item.price;
      btn.addEventListener('click', () => send({ type: 'shopBuy', itemId: item.id }));
    }
    el.append(preview, name, desc, price, btn);
    container.appendChild(el);
  }
}

function connect() {
  ws = new WebSocket(wsUrl());
  ws.addEventListener('open', () => {
    setStatus('');
    send({ type: 'identify', playerId: playerId(), name: nameInput.value.trim() || 'بازیکن' });
  });
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === 'profile') {
      profile = msg.profile;
      if (msg.coinsNotice) setStatus(msg.coinsNotice);
      render();
    } else if (msg.type === 'dailyResult') {
      if (msg.granted) setStatus(`+${fa(msg.amount)} سکهٔ روزانه گرفتی! (روز ${fa(msg.streak)} از ۷)`);
      else setStatus('سکهٔ روزانهٔ امروز را گرفته‌ای؛ فردا دوباره بیا.');
    } else if (msg.type === 'shopResult') {
      if (msg.action === 'buy') {
        setStatus(msg.bought ? 'آیتم خریده شد و پوشیده شد.' : 'این آیتم را قبلاً خریده‌ای.');
      } else {
        setStatus('ظاهر عوض شد.');
      }
    } else if (msg.type === 'adResult') {
      if (msg.granted) setStatus(`+${fa(msg.coins)} سکه از تبلیغ گرفتی! (${fa(msg.remaining)} بار دیگر امروز)`);
      else setStatus('تبلیغ امروز تمام شد؛ فردا دوباره بیا.');
    } else if (msg.type === 'error') {
      setStatus(msg.message);
    }
  });
  ws.addEventListener('close', () => {
    setTimeout(connect, 2000);
  });
  ws.addEventListener('error', () => {
    // 'close' follows and retries.
  });
}

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

$('saveNameBtn').addEventListener('click', () => {
  const name = nameInput.value.trim().slice(0, 24);
  if (!name) {
    setStatus('نام نمی‌تواند خالی باشد.');
    return;
  }
  localStorage.setItem('pasur-name', name);
  send({ type: 'identify', playerId: playerId(), name });
  setStatus('نام ذخیره شد.');
});

dailyBtn.addEventListener('click', () => {
  dailyBtn.disabled = true;
  send({ type: 'daily' });
});

// Rewarded-ad placeholder (same as the lobby): clearly marked, 5 s.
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
  render();
});

connect();
