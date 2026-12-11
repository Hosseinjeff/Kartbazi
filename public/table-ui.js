// Shared table UI helpers — cards, suits, Persian labels (no game logic).
// Used by both the Shelem driver (app.js) and the Hokm driver
// (hokm-app.js) so the two tables share one 3D card language.
// Browser-only: uses document at call time, never at import time.

import { cardId } from '../src/shelem.js';

export const SUIT_FA = { S: 'پیک', H: 'دل', D: 'خشت', C: 'گشنیز' };
export const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };

// ارقام فارسی (مثل ویدیو: ۲۵۰ به‌جای 250) برای چیپ‌های عددی روی میز.
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export function faDigits(value) {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}
export const RED_SUITS = new Set(['H', 'D']);
export const BOT_NAMES = { 1: 'بات ۱', 2: 'بات ۲ (هم‌تیمی)', 3: 'بات ۳' };

export function rankLabel(rank) {
  if (rank === 14) return 'آس';
  if (rank === 13) return 'شاه';
  if (rank === 12) return 'بی‌بی';
  if (rank === 11) return 'سرباز';
  return String(rank);
}

export function rankShort(rank) {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

export const $ = (id) => document.getElementById(id);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One playing card with the 3D flip structure (front face + patterned
// back face inside one inner). Options:
//   selectable — the card can be clicked (human's turn)
//   legal      — the card is a legal move (illegal cards are dimmed)
//   selected   — the card is lifted/selected (two-tap play)
//   markLegal  — outline legal cards with gold (only while playing)
export function cardEl(card, { selectable = false, legal = true, selected = false, markLegal = false } = {}) {
  const el = document.createElement('div');
  el.className = 'card' + (RED_SUITS.has(card.suit) ? ' red' : '');
  if (card.rank === 14) el.classList.add('ace');
  if (card.rank >= 11 && card.rank <= 13) el.classList.add('face');
  if (!legal) el.classList.add('disabled');
  if (selected) el.classList.add('selected');
  if (markLegal && legal) el.classList.add('legal');
  void selectable; // clickability is wired by the caller, not by the card
  const isFace = card.rank >= 11 && card.rank <= 13;
  const center = isFace
    ? `<span class="face-medallion">${rankShort(card.rank)}</span><span class="pip">${SUIT_SYMBOL[card.suit]}</span>`
    : `<span class="pip">${SUIT_SYMBOL[card.suit]}</span>`;
  el.innerHTML =
    `<div class="card-inner">` +
    `<div class="card-face card-front">` +
    `<span class="corner tl">${rankShort(card.rank)}<span class="suit">${SUIT_SYMBOL[card.suit]}</span></span>` +
    `<span class="card-center">${center}<span class="fa-label">${rankLabel(card.rank)} ${SUIT_FA[card.suit]}</span></span>` +
    `<span class="corner br">${rankShort(card.rank)}<span class="suit">${SUIT_SYMBOL[card.suit]}</span></span>` +
    `</div>` +
    `<div class="card-face card-back-face"></div>` +
    `</div>`;
  el.dataset.card = cardId(card);
  return el;
}

// Corner controls shared by both bot tables: the hamburger menu on one top
// corner and the music / settings icons stacked on the other. Every panel
// starts closed and only a user gesture opens it; closing one panel closes
// the other, so nothing is ever left covering the table.
let cornersWired = false;
export function wireCornerControls({ onNewMatch } = {}) {
  if (cornersWired) return;
  cornersWired = true;

  const menuBtn = $('tableMenuBtn');
  const menu = $('tableMenu');
  const settingsBtn = $('settingsBtn');
  const settingsPanel = $('settingsPanel');
  const musicBtn = $('musicBtn');
  const musicToggle = $('musicToggle');
  const sfxToggle = $('sfxToggle');

  const readFlag = (key) => {
    try {
      return localStorage.getItem(key) !== 'off';
    } catch {
      return true;
    }
  };
  const writeFlag = (key, on) => {
    try {
      localStorage.setItem(key, on ? 'on' : 'off');
    } catch {
      // storage can be blocked; the switch still works for this session
    }
  };

  if (typeof document.addEventListener !== 'function' || !menuBtn) return;

  if (!menu) return;

  const closeMenu = () => {
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
  };
  const closeSettings = () => {
    if (!settingsPanel) return;
    settingsPanel.hidden = true;
    if (settingsBtn) settingsBtn.setAttribute('aria-expanded', 'false');
  };

  menuBtn.addEventListener('click', () => {
    const open = menu.hidden;
    closeSettings();
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  if (settingsBtn && settingsPanel) {
    settingsBtn.addEventListener('click', () => {
      const open = settingsPanel.hidden;
      closeMenu();
      settingsPanel.hidden = !open;
      settingsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  const fresh = $('menuNewMatch');
  if (fresh) fresh.addEventListener('click', () => {
    closeMenu();
    if (onNewMatch) onNewMatch();
  });
  const home = $('menuHome');
  if (home) home.addEventListener('click', closeMenu);

  if (musicToggle) musicToggle.checked = readFlag('pasur-music');
  if (sfxToggle) sfxToggle.checked = readFlag('pasur-sfx');

  const paintMusic = () => {
    if (!musicBtn) return;
    const on = musicToggle ? musicToggle.checked : readFlag('pasur-music');
    musicBtn.textContent = on ? '🎵' : '🔇';
    musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', on ? 'خاموش کردن موسیقی' : 'روشن کردن موسیقی');
  };
  paintMusic();

  if (musicToggle) {
    musicToggle.addEventListener('change', () => {
      writeFlag('pasur-music', musicToggle.checked);
      paintMusic();
    });
  }
  if (sfxToggle) {
    sfxToggle.addEventListener('change', () => writeFlag('pasur-sfx', sfxToggle.checked));
  }
  if (musicBtn && musicToggle) {
    musicBtn.addEventListener('click', () => {
      musicToggle.checked = !musicToggle.checked;
      writeFlag('pasur-music', musicToggle.checked);
      paintMusic();
    });
  }

  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!target || typeof target.closest !== 'function') return;
    if (menu && !menu.hidden && !menu.contains(target) && target !== menuBtn) closeMenu();
    if (settingsPanel && !settingsPanel.hidden
      && !settingsPanel.contains(target) && target !== settingsBtn && target !== musicBtn) {
      closeSettings();
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    closeMenu();
    closeSettings();
  });
}

// Spread the human's cards across the available hand width without hiding
// the rank corner. Suit breaks are preserved as small extra gaps.
const spreadHands = new WeakSet();
export function spreadHandCards(handEl) {
  const cards = Array.from(handEl.children || []);
  if (cards.length < 2) return;

  if (!spreadHands.has(handEl) && typeof window !== 'undefined') {
    spreadHands.add(handEl);
    let resizeFrame = 0;
    window.addEventListener('resize', () => {
      if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = 0;
        spreadHandCards(handEl);
      });
    }, { passive: true });
  }

  const viewportWidth = typeof window === 'undefined' ? 360 : window.innerWidth;
  const fallbackCardWidth = viewportWidth <= 640
    ? 52
    : Math.min(72, Math.max(52, viewportWidth * 0.068));
  const cardWidth = cards[0].offsetWidth || fallbackCardWidth;
  const handWidth = handEl.clientWidth || Math.max(240, viewportWidth - 24);
  const gapSize = 6;
  const suitGapCount = cards.slice(1).filter((card) =>
    Boolean(card.classList && card.classList.contains && card.classList.contains('suit-gap')),
  ).length;
  const step = Math.max(15, (handWidth - 8 - cardWidth - suitGapCount * gapSize) / (cards.length - 1));

  cards.forEach((card, index) => {
    const suitGap = card.classList && card.classList.contains && card.classList.contains('suit-gap')
      ? gapSize
      : 0;
    card.style.marginInlineStart = index === 0
      ? '0px'
      : `${(step + suitGap - cardWidth).toFixed(2)}px`;
  });
}

// One played card in the middle of the table, with the player's name
// under it. `label` is the display name ('شما' or a bot name). The
// wrapper carries from-<seat> so the arrive animation can glide the card
// in from that seat's side of the table (like the video).
export function trickWhoEl(play, label) {
  const who = document.createElement('div');
  who.className = 'trick-who from-' + play.player;
  who.appendChild(cardEl(play.card));
  const name = document.createElement('div');
  name.textContent = label;
  who.appendChild(name);
  return who;
}
