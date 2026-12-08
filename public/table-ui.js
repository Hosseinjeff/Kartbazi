// Shared table UI helpers — cards, suits, Persian labels (no game logic).
// Used by both the Shelem driver (app.js) and the Hokm driver
// (hokm-app.js) so the two tables share one 3D card language.
// Browser-only: uses document at call time, never at import time.

import { cardId } from '../src/shelem.js';

export const SUIT_FA = { S: 'پیک', H: 'دل', D: 'خشت', C: 'گشنیز' };
export const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RED_SUITS = new Set(['H', 'D']);
export const BOT_NAMES = { 1: 'بات ۱', 2: 'بات ۲ (هم‌تیمی)', 3: 'بات ۳' };

// Suit marks as inline SVG: the Unicode glyphs render differently on every
// Android build (some emoji, some thin outline), so the table draws its own.
// They scale with the parent's font-size, so the existing CSS still sizes them.
const SUIT_PATH = {
  S: 'M12 2.4c-3 3-6.4 5.9-6.4 9.2a3.6 3.6 0 0 0 6 2.5c-.2 1.8-.9 3-2.3 3.6h5.4c-1.4-.6-2.1-1.8-2.3-3.6a3.6 3.6 0 0 0 6-2.5c0-3.3-3.4-6.2-6.4-9.2Z',
  H: 'M12 21s-8.4-5.1-8.4-10.3A4.6 4.6 0 0 1 12 7.6a4.6 4.6 0 0 1 8.4 3.1C20.4 15.9 12 21 12 21Z',
  D: 'M12 2.2 18.6 12 12 21.8 5.4 12Z',
  C: 'M12 2.4a3.9 3.9 0 0 0-3 6.4A3.9 3.9 0 1 0 9.9 16h.4c-.2 1.6-.9 2.7-2.2 3.3h7.8c-1.3-.6-2-1.7-2.2-3.3h.4a3.9 3.9 0 1 0 .9-7.2 3.9 3.9 0 0 0-3-6.4Z',
};

export function suitMark(suit) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
    `<path fill="currentColor" d="${SUIT_PATH[suit]}"/></svg>`;
}

// One letter for the seat avatar: 'شما' → 'ش', 'بات ۲' → 'ب', 'علی — هم‌تیمی' → 'ع'.
export function avatarText(name) {
  const first = String(name || '').trim().charAt(0);
  return first || '؟';
}

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

// Latin digits → Persian digits, so numbers read as Persian text.
export function faNum(value) {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

// The trump badge above the table: suit mark + Persian suit name + an
// optional note (highest bid, the Hokm ruler). Shared by all three drivers.
export function renderTrumpBadge(el, suit, note) {
  if (!el) return;
  if (!suit) {
    el.classList.remove('is-red');
    el.innerHTML = `<span>حکم</span><b>—</b>` +
      (note ? `<span class="trump-note">${note}</span>` : '');
    return;
  }
  el.classList.toggle('is-red', RED_SUITS.has(suit));
  el.innerHTML = `<span>حکم</span><span class="pip">${suitMark(suit)}</span>` +
    `<b>${SUIT_FA[suit]}</b>` +
    (note ? `<span class="trump-note">${note}</span>` : '');
}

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
    ? `<span class="face-medallion">${rankShort(card.rank)}</span><span class="pip">${suitMark(card.suit)}</span>`
    : `<span class="pip">${suitMark(card.suit)}</span>`;
  el.innerHTML =
    `<div class="card-inner">` +
    `<div class="card-face card-front">` +
    `<span class="corner tl">${rankShort(card.rank)}<span class="suit">${suitMark(card.suit)}</span></span>` +
    `<span class="card-center">${center}<span class="fa-label">${rankLabel(card.rank)} ${SUIT_FA[card.suit]}</span></span>` +
    `<span class="corner br">${rankShort(card.rank)}<span class="suit">${suitMark(card.suit)}</span></span>` +
    `</div>` +
    `<div class="card-face card-back-face"></div>` +
    `</div>`;
  el.dataset.card = cardId(card);
  // Readable name for screen readers; the DOM stub in the UI smoke test has
  // no setAttribute, so this stays optional.
  if (el.setAttribute) {
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', `${rankLabel(card.rank)} ${SUIT_FA[card.suit]}`);
  }
  return el;
}

// One played card in the middle of the table, with the player's name
// under it. `label` is the display name ('شما' or a bot name).
export function trickWhoEl(play, label) {
  const who = document.createElement('div');
  who.className = 'trick-who';
  who.appendChild(cardEl(play.card));
  const name = document.createElement('div');
  name.textContent = label;
  who.appendChild(name);
  return who;
}
