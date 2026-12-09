// Hokm table vs bots — browser UI (Persian, RTL).
// Imports the same dependency-free engine and bots as the Node tests.
// Mirrors app.js (Shelem): two-tap card play, trick-collect animation,
// round/match result overlay. Blue felt distinguishes Hokm from Shelem.
import { HokmGame, sortHokmHand } from '../src/hokm.js';
import { cardId, trickWinner } from '../src/shelem.js';
import { hokmBotMove } from '../src/hokmBot.js';
import {
  $,
  BOT_NAMES,
  SUIT_FA,
  SUIT_SYMBOL,
  cardEl,
  faDigits,
  sleep,
  trickWhoEl,
} from './table-ui.js';

const SUITS = ['S', 'H', 'D', 'C'];

function nameFor(player) {
  if (player === 0) return 'شما';
  return BOT_NAMES[player];
}

let game = new HokmGame();
let runId = 0;
let selectedCardId = null; // two-tap play: first tap selects, second tap plays
let dealAnim = false; // true only for the single render right after a deal
let pendingCollect = null; // completed trick waiting for its collect animation
let statusTimer = null; // clears a transient banner message
let giftWired = false; // plate gift buttons are wired once
let menuWired = false; // hamburger menu is wired once
let prevTrump = null; // tracks trump so the badge can flash when it is set

// Turn banner (like the video's gold «نوبت شماست!»): sticky while it is
// the human's turn, otherwise a short transient note that fades away.
// No sentences are kept on screen — numbers live in chips.
function setStatus(text, sticky = false) {
  const el = $('status');
  el.textContent = text;
  if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
  if (!sticky && text) {
    const shown = text;
    statusTimer = setTimeout(() => {
      if ($('status').textContent === shown) $('status').textContent = '';
    }, 2600);
  }
}

// Hamburger menu (like the video's ☰ top-right): home + new match.
function wireTableMenu() {
  if (menuWired) return;
  menuWired = true;
  const btn = $('tableMenuBtn');
  const menu = $('tableMenu');
  if (!btn || !menu) return;
  btn.addEventListener('click', () => { menu.hidden = !menu.hidden; });
  const fresh = $('menuNewMatch');
  if (fresh) fresh.addEventListener('click', () => {
    menu.hidden = true;
    $('newMatchBtn').click();
  });
  const home = $('menuHome');
  if (home) home.addEventListener('click', () => { menu.hidden = true; });
}

// Free cosmetic gift float on a seat plate (no coins, no economy).
function wireGiftButtons() {
  if (giftWired) return;
  giftWired = true;
  const gifts = ['🎁', '🌹', '👏', '❤️', '👑'];
  let next = 0;
  for (const p of [0, 1, 2, 3]) {
    const btn = $('plateGift' + p);
    if (!btn) continue;
    btn.addEventListener('click', () => {
      const seat = $('seat' + p);
      const float = document.createElement('div');
      float.className = 'gift-float';
      float.textContent = gifts[next++ % gifts.length];
      seat.appendChild(float);
      setTimeout(() => float.remove(), 2100);
    });
  }
}

function render() {
  wireGiftButtons();
  wireTableMenu();
  const s = game.snapshot();
  // Chips, not sentences (like the video): score, round + tricks.
  $('scores').textContent =
    `🏆 ${faDigits(s.matchPoints[0])} – ${faDigits(s.matchPoints[1])}`;
  $('matchInfo').textContent =
    `🃏 دست ${faDigits(s.roundNumber)} • 🂠 ${faDigits(s.teamTricks[0])}–${faDigits(s.teamTricks[1])}`;
  const rulerName = s.ruler === null ? '—' : nameFor(s.ruler);
  // Trump badge on the felt's left edge: suit symbol, or ؟ until chosen.
  $('trumpBadgeSuit').textContent = s.trump ? SUIT_SYMBOL[s.trump] : '؟';
  $('trumpBadge').classList.toggle('has-trump', s.trump !== null);
  // Trump flash: the moment trump is set, the badge pops gold (like the
  // video's ruler moment) — once per hand, not on every render.
  if (s.trump && prevTrump === null) {
    const badge = $('trumpBadge');
    badge.classList.remove('trump-flash');
    void badge.offsetWidth; // restart the animation
    badge.classList.add('trump-flash');
    setTimeout(() => badge.classList.remove('trump-flash'), 1200);
  }
  prevTrump = s.trump;
  // Prize chip under the badge: tricks this round + the ruler.
  $('prizeRow1').textContent =
    `🂠 ${faDigits(s.teamTricks[0])}–${faDigits(s.teamTricks[1])} از ${faDigits(7)}`;
  $('prizeRow2').textContent = `👑 ${rulerName}`;

  // Ruler crown on the ruler's seat name (icon only, no sentence).
  for (const p of [0, 1, 2, 3]) {
    const base = p === 0 ? 'شما' : p === 2 ? 'بات ۲ 🤝' : BOT_NAMES[p];
    $('seatName' + p).textContent = p === s.ruler ? `${base} 👑` : base;
  }

  // Bot seats: card backs + tricks-won chip.
  for (const p of [1, 2, 3]) {
    const backs = $('cards' + p);
    backs.innerHTML = '';
    for (let i = 0; i < s.hands[p].length; i++) {
      const b = document.createElement('div');
      b.className = 'card-back';
      if (dealAnim) {
        b.classList.add('deal-in');
        b.style.animationDelay = `${i * 45}ms`;
      }
      backs.appendChild(b);
    }
    $('tricks' + p).textContent = `🂠 ${faDigits(s.tricksWon[p])}`;
  }
  $('tricks0').textContent = `🂠 ${faDigits(s.tricksWon[0])}`;

  // Turn indicator glow on the active seat.
  const activePlayer =
    s.phase === 'trumpPick' ? s.ruler
    : s.phase === 'playing' ? game.currentPlayer()
    : null;
  for (const p of [0, 1, 2, 3]) {
    $('seat' + p).classList.toggle('active-turn', p === activePlayer);
  }

  // Current trick in the middle.
  const trickEl = $('trick');
  trickEl.classList.remove('collecting', 'collect-0', 'collect-1', 'collect-2', 'collect-3');
  trickEl.innerHTML = '';
  for (const play of s.currentTrick) {
    trickEl.appendChild(trickWhoEl(play, nameFor(play.player)));
  }

  // Human hand. Sorted exactly like the video: suit groups in the fixed
  // order hearts, spades, diamonds, clubs, ascending inside each group;
  // a visible gap between groups makes the grouping readable. The deal
  // itself stays fully random (engine shuffle — untouched).
  const handEl = $('hand0');
  handEl.innerHTML = '';
  const hand = sortHokmHand(s.hands[0]);
  const inPlay = s.phase === 'playing' && game.currentPlayer() === 0;
  const legal = inPlay ? game.legalPlaysFor(0) : hand;
  let prevSuit = null;
  for (const card of hand) {
    const isLegal = legal.some((c) => cardId(c) === cardId(card));
    const el = cardEl(card, {
      selectable: inPlay,
      legal: isLegal,
      selected: selectedCardId === cardId(card),
      markLegal: inPlay && isLegal,
    });
    if (prevSuit !== null && card.suit !== prevSuit) {
      el.classList.add('suit-gap');
      el.style.marginInlineStart = '18px';
    }
    prevSuit = card.suit;
    // Hand fan: slight 3D rotation around the hand's center, staggered deal-in.
    const idx = hand.indexOf(card);
    const offset = idx - (hand.length - 1) / 2;
    el.style.setProperty('--fan', `${(offset * 1.8).toFixed(1)}deg`);
    el.style.setProperty('--fany', `${Math.min(offset * offset * 0.5, 18).toFixed(1)}px`);
    if (dealAnim) {
      el.classList.add('deal-in');
      el.style.animationDelay = `${idx * 55}ms`;
    }
    el.addEventListener('click', () => onHumanCardClick(card, inPlay, isLegal));
    handEl.appendChild(el);
  }
  // Shuffle deck: visible only on the deal render, shaking like a real
  // shuffle while the cards fly out; hidden during play (like the video).
  const deck = $('deck');
  if (deck) {
    deck.hidden = !dealAnim;
    deck.classList.toggle('shuffling', dealAnim);
  }
  // The deal animation belongs to this one render only; later renders
  // (bot plays) must not replay it.
  dealAnim = false;

  renderTrumpPanel();
  $('overlay').classList.add('hidden');
}

function renderTrumpPanel() {
  const panel = $('trumpPanel');
  panel.innerHTML = '';
  if (!(game.phase === 'trumpPick' && game.ruler === 0)) return;
  const label = document.createElement('span');
  label.textContent = 'اعلیحضرت حکم چیست؟';
  panel.appendChild(label);
  const grid = document.createElement('div');
  grid.className = 'trump-grid';
  panel.appendChild(grid);
  for (const suit of SUITS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `${SUIT_SYMBOL[suit]}`;
    if (suit === 'H' || suit === 'D') btn.classList.add('red-suit');
    btn.addEventListener('click', () => {
      try {
        game.chooseTrump(0, suit);
      } catch (e) {
        setStatus('انتخاب حکم نشد!');
        return;
      }
      selectedCardId = null;
      dealAnim = true; // the remaining 8 cards fly in
      render();
      advance();
    });
    grid.appendChild(btn);
  }
}

function onHumanCardClick(card, inPlay, isLegal) {
  if (!inPlay) return;
  if (!isLegal) {
    setStatus('باید از همین خال بازی کنید!');
    return;
  }
  const id = cardId(card);
  if (selectedCardId === id) {
    // Second tap on the same card: play it.
    selectedCardId = null;
    // If this completes the trick, remember it for the collect animation.
    const completesTrick = game.currentTrick.length === 3;
    const collectPlays = completesTrick
      ? [...game.currentTrick, { player: 0, card }]
      : null;
    const collectWinner = completesTrick
      ? trickWinner(collectPlays, game.trump)
      : null;
    try {
      game.playCard(0, card);
    } catch (e) {
      setStatus('این ورق بازی نمی‌شود!');
      render();
      return;
    }
    if (completesTrick) pendingCollect = { plays: collectPlays, winner: collectWinner };
    render();
    advance();
  } else {
    selectedCardId = id;
    render();
  }
}

function showTrickCollect({ plays, winner }) {
  const trickEl = $('trick');
  trickEl.innerHTML = '';
  trickEl.classList.add('collecting', `collect-${winner}`);
  for (const play of plays) {
    trickEl.appendChild(trickWhoEl(play, nameFor(play.player)));
  }
  // Brief green flash on the winning seat.
  const seat = $('seat' + winner);
  seat.classList.add('trick-won');
  setTimeout(() => seat.classList.remove('trick-won'), 950);
}

function showRoundResult() {
  const r = game.roundResult;
  if (!r) return;
  const winnerName = r.winnerTeam === 0 ? 'تیم شما' : 'تیم حریف';
  const kotText = r.rulerKotted
    ? 'کت حاکم! تیم حاکم ۷-۰ باخت و ۳ امتیاز به تیم برنده رسید.'
    : r.kot
      ? 'کت! تیم برنده ۷-۰ برد و ۲ امتیاز گرفت.'
      : '';
  const matchOver = game.phase === 'matchDone';
  const matchWinnerText = matchOver
    ? (game.matchWinnerTeam === 0 ? 'تیم شما برندهٔ مسابقه شد!' : 'تیم حریف برندهٔ مسابقه شد.')
    : '';
  $('overlayCard').innerHTML = `
    <h2>${matchOver ? 'پایان مسابقه' : 'پایان دست'}</h2>
    <p>${winnerName} این دست را برد (${r.tricksTeam0} - ${r.tricksTeam1} دست) و ${r.points} امتیاز گرفت.</p>
    <p>${kotText}</p>
    <p>حکم این دست: ${SUIT_FA[r.trump]} ${SUIT_SYMBOL[r.trump]} — حاکم: ${nameFor(r.ruler)}</p>
    <p>امتیاز مسابقه — تیم شما: ${game.matchPoints[0]} | تیم حریف: ${game.matchPoints[1]}</p>
    <p>${matchWinnerText}</p>`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('primary');
  btn.textContent = matchOver ? 'مسابقهٔ جدید' : 'دست بعد';
  btn.addEventListener('click', () => {
    $('overlay').classList.add('hidden');
    if (matchOver) startMatch();
    else {
      game.startRound();
      selectedCardId = null;
      dealAnim = true;
      render();
      advance();
    }
  });
  $('overlayCard').appendChild(btn);
  $('overlay').classList.remove('hidden');
}

// Main driver: performs bot moves with a short pause, and waits for the
// human whenever it is the human's turn.
async function advance() {
  const myRun = ++runId;
  for (;;) {
    if (myRun !== runId) return; // superseded by a newer run
    // A just-completed trick glides to the winner's pile before the
    // table is cleared for the next trick.
    if (pendingCollect) {
      const pc = pendingCollect;
      pendingCollect = null;
      showTrickCollect(pc);
      await sleep(950);
      if (myRun !== runId) return;
      $('trick').classList.remove('collecting', 'collect-0', 'collect-1', 'collect-2', 'collect-3');
    }
    render();
    if (game.phase === 'trumpPick') {
      const ruler = game.ruler;
      if (ruler === 0) {
        setStatus('حکم را انتخاب کنید!', true);
        return; // wait for the human's trump pick
      }
      await sleep(800);
      if (myRun !== runId) return;
      const move = hokmBotMove(game, ruler);
      game.chooseTrump(ruler, move.suit);
      dealAnim = true; // the remaining 8 cards fly in
      continue;
    }
    if (game.phase === 'playing') {
      const player = game.currentPlayer();
      if (player === 0) {
        setStatus('نوبت شماست!', true);
        return; // wait for the human's click
      }
      await sleep(800);
      if (myRun !== runId) return;
      const move = hokmBotMove(game, player);
      // If this completes the trick, remember it for the collect animation.
      const completesTrick = game.currentTrick.length === 3;
      const collectPlays = completesTrick
        ? [...game.currentTrick, { player, card: move.card }]
        : null;
      const collectWinner = completesTrick
        ? trickWinner(collectPlays, game.trump)
        : null;
      game.playCard(player, move.card);
      if (completesTrick) pendingCollect = { plays: collectPlays, winner: collectWinner };
      continue;
    }
    if (game.phase === 'roundDone' || game.phase === 'matchDone') {
      render();
      showRoundResult();
      return;
    }
    return;
  }
}

function startMatch() {
  game = new HokmGame();
  selectedCardId = null;
  pendingCollect = null;
  prevTrump = null;
  game.startRound();
  dealAnim = true;
  render();
  advance();
}

$('newMatchBtn').addEventListener('click', startMatch);

startMatch();
