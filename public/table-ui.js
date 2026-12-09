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
