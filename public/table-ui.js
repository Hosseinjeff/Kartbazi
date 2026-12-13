import { wireTableArt } from './icons.js';
// Shared table UI helpers — cards, suits, Persian labels (no game logic).
// Used by both the Shelem driver (app.js) and the Hokm driver
// (hokm-app.js) so the two tables share one 3D card language.
// Browser-only: uses document at call time, never at import time.

import { MAX_BID, cardId } from '../src/shelem.js';
import { printCard, suitMark } from './playing-cards.js';
import { collectCards, fanOut, landCard, rememberHand, settleHand } from './table-motion.js';
import { mountAppearance } from './table-settings.js';
import { playTableSound, wireTableAudio } from './table-audio.js';

export const SUIT_FA = { S: 'پیک', H: 'دل', D: 'خشت', C: 'گشنیز' };
export const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };

// ارقام فارسی (مثل ویدیو: ۲۵۰ به‌جای 250) برای چیپ‌های عددی روی میز.
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export function faDigits(value) {
  return String(value).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}
export function paintTally(side, total) {
  const token = $(side);
  token.textContent = faDigits(total);
  const marker = side === 'trickCounterNum' ? $('trickCounter') : token;
  marker.dataset.zero = String(!total);

  // Show the latest tricks at the edge of the felt. A server notice that
  // repeats the same score must never restart the arrival animation.
  const pile = $(side === 'teamThem' ? 'pileThem' : 'pileUs');
  if (pile.dataset.total === String(total)) return;
  pile.dataset.total = String(total);
  pile.innerHTML = '';
  for (let i = Math.max(1, total - 2); i <= total; i++) {
    const back = document.createElement('span');
    back.textContent = faDigits(i);
    pile.appendChild(back);
  }
}

export function paintSuitChoice(button, suit) {
  button.innerHTML = `<svg aria-hidden="true" viewBox="-12 -12 24 24">${suitMark(suit, 0, 0)}</svg>`;
  button.setAttribute('aria-label', `حکم ${SUIT_FA[suit]}`);
  if (RED_SUITS.has(suit)) button.classList.add('red-suit');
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
  return faDigits(rank);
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
  el.innerHTML =
    `<span class="paper" aria-hidden="true">${printCard(card, rankShort(card.rank))}</span>` +
    '<span class="reverse" aria-hidden="true"></span>';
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
  wireTableArt();
  mountAppearance($('appearanceBtn'), { practice: true });
  try {
    const gear=JSON.parse(localStorage.getItem('kb-gear-'+(window.frameElement?'practice':'real')));
    if(gear){
      document.body.dataset.back=gear.back;
      if(gear.felt!=='felt-classic') $('felt').classList.add(gear.felt);
      const portrait=$('seat0').querySelector('.plate-avatar');
      portrait.dataset.look=gear.avatar;
      portrait.classList.toggle('vip',gear.vip>Date.now());
    }
  } catch {}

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

// Preserve landed cards across repeated renders, focus changes and network
// notices. Seat direction is always relative to the viewer.
export function paintTrick(plays, nameFor, display = seat => seat, winner = null) {
  const trick = $('trick');
  const current = Array.from(trick.children);
  const samePrefix = current.length <= plays.length && current.every((who, i) =>
    who.dataset.card === cardId(plays[i].card) && who.dataset.seat === String(display(plays[i].player)));
  if (!samePrefix) trick.innerHTML = '';
  trick.classList.toggle('collecting', winner !== null);
  plays.forEach((play, index) => {
    if (samePrefix && index < current.length) return;
    const seat = display(play.player);
    const id = cardId(play.card);
    const who = document.createElement('div');
    who.className = 'played';
    who.dataset.card = id;
    who.dataset.seat = String(seat);
    who.setAttribute('aria-label', nameFor(play.player));
    who.setAttribute('role', 'group');
    who.appendChild(cardEl(play.card));
    trick.appendChild(who);
    if (index === plays.length - 1) landCard(who, seat, id);
  });
  if (winner !== null) collectCards(trick, display(winner));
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
  if (!deal) rememberHand(handEl);

  const active = document.activeElement;
  const focusedCard = active?.parentElement === handEl ? active.dataset.card : null;
  handEl.innerHTML = '';
  let nextFocus = null;
  cards.forEach((card) => {
    const id = cardId(card);
    const isLegal = inDiscard || legalIds.has(id);
    const element = cardEl(card, {
      selectable: inPlay || inDiscard,
      legal: isLegal,
      selected: selected === id || (inDiscard && discards.has(id)),
      markLegal: inPlay && isLegal,
    });
    if (inDiscard || inPlay) {
      element.addEventListener('click', () => {
        if (isLegal) playTableSound('card');
        if (inPlay && selected === id) rememberHand(handEl);
        onCard(card, inDiscard, inPlay, isLegal);
      });
    }
    handEl.appendChild(element);
    if (focusedCard === id && !element.disabled) nextFocus = element;
  });
  fanOut(handEl, true);
  if (!deal) settleHand(handEl);
  nextFocus?.focus?.({ preventScroll: true });

  const hint = $('handHint');
  if (hint) {
    hint.textContent = inDiscard
      ? 'چهار ورق را برای زمین انتخاب کنید.'
      : inPlay
        ? selected ? 'برای بازی دوباره همین ورق را بزنید' : 'یک ورق را انتخاب کنید'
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
