// Profile page — coins, diamonds, level, stats, achievements, daily
// reward, rewarded-ad placeholder and the cosmetics shop (six sections).
// Same WebSocket protocol as the lobby (identify / daily / shopBuy /
// shopEquip / adWatch); the server sends a fresh 'profile' after every
// change. Shop renders from profile.shop.catalog (server-driven); if the
// server has no items of a kind yet, that section honestly says so.
// Diamonds, boosts and sticker packs are handled defensively — they
// appear only when the server sends them.

import { wsUrl } from './client-config.js';

import { $ } from './table-ui.js';

function fa(n) {
  return Number(n || 0).toLocaleString('fa-IR');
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
const diamondsEl = $('profileDiamonds');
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
const shopAvatars = $('shopAvatars');
const shopCoins = $('shopCoins');
const shopBoosts = $('shopBoosts');
const shopStickers = $('shopStickers');

nameInput.value = localStorage.getItem('pasur-name') || '';

let profile = null;
let ws = null;

function setStatus(text) {
  statusEl.textContent = text;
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

function render() {
  if (!profile) return;
  renderTopbar();
  $('profileNameTitle').textContent = profile.name;
  $('profileAvatar').textContent = (profile.name.trim()[0] || 'ب').toUpperCase();
  nameInput.value = profile.name;
  coinsEl.textContent = fa(profile.coins);
  diamondsEl.textContent = fa(profile.diamonds ?? 0);
  levelEl.textContent = fa(profile.level);
  xpEl.textContent = `${fa(profile.xpIntoLevel)} از ${fa(profile.xpPerLevel)}`;
  xpFill.style.width = `${Math.round((profile.xpIntoLevel / profile.xpPerLevel) * 100)}%`;
  statGames.textContent = fa(profile.gamesPlayed);
  statWins.textContent = fa(profile.wins);
  statLosses.textContent = fa(profile.losses);

  // تقویت تجربهٔ فعال (سرور آن را زیر profile.shop.boost می‌فرستد).
  const boostEl = $('profileBoost');
  const activeBoost = profile.shop && profile.shop.boost;
  if (activeBoost && activeBoost.matchesLeft > 0) {
    boostEl.hidden = false;
    boostEl.textContent =
      `⚡ تقویت تجربه ×${fa(activeBoost.mult || 2)} برای ${fa(activeBoost.matchesLeft)} مسابقهٔ دیگر فعال است.`;
  } else {
    boostEl.hidden = true;
    boostEl.textContent = '';
  }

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
  for (const a of profile.achievements || []) {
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
  renderShop(shopAvatars, 'avatar');
  renderShop(shopCoins, 'coins');
  renderShop(shopBoosts, 'boost');
  renderShop(shopStickers, 'sticker');
}

// آیتم لاکچری: خیلی گران — ۲۵٬۰۰۰ سکه به بالا یا ۲۵ الماس به بالا.
function isLuxury(item) {
  const currency = item.currency || 'coins';
  if (currency === 'diamonds') return item.price >= 25;
  return item.price >= 25000;
}

function priceText(item) {
  if (item.price === 0) return 'رایگان';
  if ((item.currency || 'coins') === 'diamonds') return `${fa(item.price)} الماس`;
  return `${fa(item.price)} سکه`;
}

function balanceFor(item) {
  return (item.currency || 'coins') === 'diamonds' ? (profile.diamonds ?? 0) : profile.coins;
}

// آواتارهای سرور ایموجی ندارند؛ شناسه را به ایموجی نگاشت می‌کنیم.
const AVATAR_EMOJI = {
  'avatar-classic': '🙂',
  'avatar-fox': '🦊',
  'avatar-lion': '🦁',
  'avatar-royal': '👑',
  'avatar-crown': '💎',
};

function renderShop(container, kind) {
  container.innerHTML = '';
  const shop = profile.shop || { owned: [], catalog: [] };
  const owned = shop.owned || [];
  const catalog = shop.catalog || [];
  const items = catalog.filter((i) => i.kind === kind);
  if (kind === 'sticker' && shop.vipStickersUntil && shop.vipStickersUntil > Date.now()) {
    const daysLeft = Math.ceil((shop.vipStickersUntil - Date.now()) / (24 * 60 * 60 * 1000));
    const note = document.createElement('p');
    note.className = 'boost-line';
    note.textContent = `😀 بستهٔ شکلک VIP تو تا ${fa(daysLeft)} روز دیگر فعال است.`;
    container.appendChild(note);
  }
  if (items.length === 0) {
    container.innerHTML = '<p class="shop-empty">به‌زودی — برای این بخش هنوز آیتمی اضافه نشده است.</p>';
    return;
  }
  const equipped = kind === 'back' ? shop.back : kind === 'felt' ? shop.felt : kind === 'avatar' ? (shop.avatar || 'avatar-classic') : null;
  for (const item of items) {
    const el = document.createElement('div');
    const isOwned = owned.includes(item.id);
    const isEquipped = equipped !== null && equipped === item.id;
    el.className = 'shop-item' + (isEquipped ? ' equipped' : '');
    const preview = document.createElement('div');
    if (kind === 'avatar') {
      preview.className = 'shop-preview avatar-preview';
      preview.textContent = item.emoji || AVATAR_EMOJI[item.id] || '🙂';
    } else if (kind === 'coins') {
      preview.className = 'shop-preview coin-preview';
    } else if (kind === 'boost') {
      preview.className = 'shop-preview boost-preview';
    } else if (kind === 'sticker') {
      preview.className = 'shop-preview sticker-preview';
    } else {
      preview.className = `shop-preview ${item.id}`;
    }
    if (isLuxury(item)) {
      const badge = document.createElement('span');
      badge.className = 'luxury-badge';
      badge.textContent = '★ لاکچری';
      el.appendChild(badge);
    }
    const name = document.createElement('span');
    name.className = 'shop-name';
    name.textContent = item.name;
    const desc = document.createElement('span');
    desc.className = 'shop-desc';
    let descText = item.desc || '';
    if (kind === 'boost' && item.matches && item.mult) {
      descText += ` (×${fa(item.mult)} تجربه برای ${fa(item.matches)} مسابقه)`;
    }
    if (kind === 'sticker' && item.days) {
      descText += ` (${fa(item.days)} روز)`;
    }
    desc.textContent = descText;
    const price = document.createElement('span');
    price.className = 'price' + ((item.currency || 'coins') === 'diamonds' ? ' diamond-price' : item.price > 0 ? ' green-price' : '');
    price.textContent = priceText(item);
    const btn = document.createElement('button');
    btn.type = 'button';
    if (kind === 'coins') {
      // بستهٔ سکه قابل خرید مکرر است؛ هیچ‌وقت «خریده‌شده» نمی‌شود.
      btn.textContent = `خرید (${priceText(item)})`;
      btn.className = 'btn-green';
      btn.disabled = balanceFor(item) < item.price;
      btn.addEventListener('click', () => send({ type: 'shopBuy', itemId: item.id }));
    } else if (kind === 'boost' || kind === 'sticker') {
      btn.textContent = `خرید (${priceText(item)})`;
      btn.className = 'btn-green';
      btn.disabled = balanceFor(item) < item.price;
      btn.addEventListener('click', () => send({ type: 'shopBuy', itemId: item.id }));
    } else if (isEquipped) {
      btn.textContent = 'انتخاب شده';
      btn.disabled = true;
    } else if (isOwned) {
      btn.textContent = 'انتخاب';
      btn.addEventListener('click', () => send({ type: 'shopEquip', itemId: item.id }));
    } else {
      btn.textContent = `خرید (${priceText(item)})`;
      btn.className = 'btn-green';
      btn.disabled = balanceFor(item) < item.price;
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
      if (msg.granted) {
        const dia = msg.diamonds ? ` و +${fa(msg.diamonds)} الماس` : '';
        setStatus(`+${fa(msg.amount)} سکهٔ روزانه گرفتی! (روز ${fa(msg.streak)} از ۷)${dia}`);
      } else setStatus('سکهٔ روزانهٔ امروز را گرفته‌ای؛ فردا دوباره بیا.');
    } else if (msg.type === 'shopResult') {
      if (msg.action === 'buy') {
        if (!msg.bought) {
          setStatus('این آیتم را قبلاً خریده‌ای.');
        } else if (msg.item && msg.item.kind === 'coins') {
          setStatus(`+${fa(msg.item.coins || 0)} سکه گرفتی!`);
        } else if (msg.item && msg.item.kind === 'boost') {
          setStatus('تقویت تجربه فعال شد.');
        } else if (msg.item && msg.item.kind === 'sticker') {
          setStatus('بستهٔ شکلک VIP فعال شد.');
        } else {
          setStatus('آیتم خریده شد و پوشیده شد.');
        }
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
  renderTopbar();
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

renderTopbar();
connect();
