// Shared table UI helpers — cards, suits, Persian labels (no game logic).
// Used by both the Shelem driver (app.js) and the Hokm driver
// (hokm-app.js) so the two tables share one 3D card language.
// Browser-only: uses document at call time, never at import time.

import { MAX_BID, cardId } from '../src/shelem.js';
import { mountAppearance } from './table-settings.js';
import { playTableSound, wireTableAudio } from './table-audio.js';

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
  return faDigits(rank);
}

export function rankShort(rank) {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

export const $ = (id) => document.getElementById(id);
export function sleep(ms) {
  const reduceMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return new Promise((resolve) => setTimeout(resolve, reduceMotion ? Math.min(ms, 180) : ms));
}

// One playing card with the 3D flip structure (front face + patterned
// back face inside one inner). Options:
//   selectable — the card can be clicked (human's turn)
//   legal      — the card is a legal move (illegal cards are dimmed)
//   selected   — the card is lifted/selected (two-tap play)
//   markLegal  — outline legal cards with gold (only while playing)
export function cardEl(card, { selectable = false, legal = true, selected = false, markLegal = false } = {}) {
  const el = document.createElement(selectable ? 'button' : 'div');
  el.className = 'card' + (RED_SUITS.has(card.suit) ? ' red' : '');
  if (card.rank === 14) el.classList.add('ace');
  if (card.rank >= 11 && card.rank <= 13) el.classList.add('face');
  if (!legal) el.classList.add('disabled');
  if (selected) el.classList.add('selected');
  if (markLegal && legal) el.classList.add('legal');
  el.setAttribute?.('aria-label', `${rankLabel(card.rank)} ${SUIT_FA[card.suit]}`);
  if (selectable) {
    el.type = 'button';
    el.disabled = !legal;
    el.setAttribute?.('aria-pressed', String(selected));
  }
  const isFace = card.rank >= 11 && card.rank <= 13;
  const center = isFace
    ? `<span class="face-medallion">${rankShort(card.rank)}</span><span class="pip">${SUIT_SYMBOL[card.suit]}</span>`
    : `<span class="pip">${SUIT_SYMBOL[card.suit]}</span>`;
  el.innerHTML =
    `<span class="card-inner" aria-hidden="true">` +
    `<span class="card-face card-front">` +
    `<span class="corner tl">${rankShort(card.rank)}<span class="suit">${SUIT_SYMBOL[card.suit]}</span></span>` +
    `<span class="card-center">${center}<span class="fa-label">${rankLabel(card.rank)} ${SUIT_FA[card.suit]}</span></span>` +
    `<span class="corner br">${rankShort(card.rank)}<span class="suit">${SUIT_SYMBOL[card.suit]}</span></span>` +
    `</span>` +
    `<span class="card-face card-back-face"></span>` +
    `</span>`;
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

  if (typeof document.addEventListener !== 'function' || !menuBtn) return;

  if (!menu) return;
  mountAppearance($('appearanceBtn'), { practice: true });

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

  wireTableAudio(musicBtn, musicToggle, sfxToggle);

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
  const step = Math.min(cardWidth + 3, Math.max(13,
    (handWidth - 12 - cardWidth - suitGapCount * gapSize) / (cards.length - 1),
  ));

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

// Keep the same buttons when a server notice changes without a new hand.
const shownHands = new WeakMap();
export function renderPlayerHand(handEl, cards, {
  legal, selected, discards, inPlay, inDiscard, deal, onCard,
}) {
  const legalIds = new Set(legal.map(cardId));
  const signature = JSON.stringify([cards.map(cardId), [...legalIds], selected, [...discards], inPlay, inDiscard]);
  if (!deal && shownHands.get(handEl) === signature) return;
  shownHands.set(handEl, signature);
  handEl.dataset.packed = String(cards.length > 8);
  handEl.style.setProperty('--hand-columns', Math.max(1, Math.ceil(cards.length / 2)));

  const active = document.activeElement;
  const focusedCard = active?.parentElement === handEl ? active.dataset.card : null;
  handEl.innerHTML = '';
  let previousSuit = null;
  let nextFocus = null;
  cards.forEach((card, index) => {
    const id = cardId(card);
    const isLegal = inDiscard || legalIds.has(id);
    const element = cardEl(card, {
      selectable: inPlay || inDiscard,
      legal: isLegal,
      selected: selected === id || (inDiscard && discards.has(id)),
      markLegal: inPlay && isLegal,
    });
    if (previousSuit && previousSuit !== card.suit) element.classList.add('suit-gap');
    previousSuit = card.suit;
    if (deal) {
      element.classList.add('deal-in');
      element.style.animationDelay = `${index * 35}ms`;
    }
    if (inDiscard || inPlay) {
      element.addEventListener('click', () => {
        if (isLegal) playTableSound('card');
        onCard(card, inDiscard, inPlay, isLegal);
      });
    }
    handEl.appendChild(element);
    if (focusedCard === id && !element.disabled) nextFocus = element;
  });
  spreadHandCards(handEl);
  nextFocus?.focus?.({ preventScroll: true });

  const hint = $('handHint');
  if (hint) {
    hint.textContent = inDiscard
      ? 'چهار ورق را انتخاب کنید و «زمین» را بزنید.'
      : inPlay
        ? selected ? 'برای بازی، دوباره همان ورق را بزنید.' : 'یک ورق مجاز را انتخاب کنید.'
        : '';
  }
}

const bidOptions = new WeakMap();
export function renderBidChoices(panel, amounts, onBid) {
  const signature = amounts?.join(',');
  if (bidOptions.has(panel) && bidOptions.get(panel) === signature) return;
  bidOptions.set(panel, signature);
  panel.innerHTML = '';
  if (!amounts) return;

  const button = (label, action) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.addEventListener('click', action);
    panel.appendChild(element);
    return element;
  };
  button('پاس', () => onBid(null));
  const ordinary = amounts.filter((amount) => amount < MAX_BID);
  if (ordinary.length) {
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'مقدار پیشنهاد');
    for (const amount of ordinary) {
      const option = document.createElement('option');
      option.value = amount;
      option.textContent = faDigits(amount);
      select.appendChild(option);
    }
    panel.appendChild(select);
    button('ثبت', () => onBid(Number(select.value)));
  }
  if (amounts.includes(MAX_BID)) {
    button(`شلم ${faDigits(MAX_BID)}`, () => onBid(MAX_BID)).classList.add('primary');
  }
}
