// Hokm table vs bots — browser UI (Persian, RTL).
// Imports the same dependency-free engine and bots as the Node tests.
// Mirrors app.js (Shelem): two-tap card play, trick-collect animation,
// round/match result overlay. Blue felt distinguishes Hokm from Shelem.
import { HokmGame } from '../src/hokm.js';
import { cardId, sortHand, teamOf, trickWinner } from '../src/shelem.js';
import { hokmBotMove } from '../src/hokmBot.js';
import {
  $,
  BOT_NAMES,
  SUIT_FA,
  SUIT_SYMBOL,
  cardEl,
  rankLabel,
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

function setStatus(text) {
  $('status').textContent = text;
}

function render() {
  const s = game.snapshot();
  // Scores: team 0 = you + bot 2, team 1 = bot 1 + bot 3.
  $('scores').textContent =
    `تیم شما (شما و بات ۲): ${s.matchPoints[0]} امتیاز — تیم حریف: ${s.matchPoints[1]} امتیاز`;
  $('matchInfo').textContent =
    `دست ${s.roundNumber} — این دست: تیم شما ${s.teamTricks[0]} از ۷ | تیم حریف ${s.teamTricks[1]} از ۷ — هدف مسابقه: ۷ امتیاز`;
  const rulerName = s.ruler === null ? '—' : nameFor(s.ruler);
  $('trump').textContent = s.trump
    ? `حکم: ${SUIT_FA[s.trump]} ${SUIT_SYMBOL[s.trump]} — حاکم: ${rulerName}`
    : `حاکم: ${rulerName} — در حال انتخاب حکم…`;

  // Ruler crown on the ruler's seat name.
  for (const p of [0, 1, 2, 3]) {
    const base = p === 0 ? 'شما' : p === 2 ? 'بات ۲ — هم‌تیمی شما' : BOT_NAMES[p];
    $('seatName' + p).textContent = p === s.ruler ? `${base} 👑 حاکم` : base;
  }

  // Bot seats: card backs + tricks won.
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
    $('info' + p).textContent = `دست‌های برده: ${s.tricksWon[p]}`;
  }
  $('info0').textContent = `دست‌های برده: ${s.tricksWon[0]}`;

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

  // Human hand. The display sort groups by suit (sortHand); a visible
  // gap between suit groups makes the grouping readable. The deal
  // itself stays fully random (engine shuffle — untouched).
  const handEl = $('hand0');
  handEl.innerHTML = '';
  const hand = sortHand(s.hands[0], s.trump);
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
  label.textContent = 'شما حاکم هستید — حکم را انتخاب کنید:';
  panel.appendChild(label);
  for (const suit of SUITS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `${SUIT_SYMBOL[suit]} ${SUIT_FA[suit]}`;
    if (suit === 'H' || suit === 'D') btn.classList.add('red-suit');
    btn.addEventListener('click', () => {
      try {
        game.chooseTrump(0, suit);
      } catch (e) {
        setStatus('انتخاب حکم ممکن نیست: ' + e.message);
        return;
      }
      selectedCardId = null;
      dealAnim = true; // the remaining 8 cards fly in
      setStatus(`شما حکم ${SUIT_FA[suit]} را انتخاب کردید. شما شروع می‌کنید.`);
      render();
      advance();
    });
    panel.appendChild(btn);
  }
}

function onHumanCardClick(card, inPlay, isLegal) {
  if (!inPlay) return;
  if (!isLegal) {
    setStatus('این ورق را نمی‌توانید بازی کنید؛ باید از خالِ شروع‌شده پیروی کنید.');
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
      setStatus('بازی این ورق ممکن نیست: ' + e.message);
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
        setStatus('شما حاکم هستید — یک خال را به‌عنوان حکم انتخاب کنید.');
        return; // wait for the human's trump pick
      }
      setStatus(`${nameFor(ruler)} حاکم است و دارد حکم را انتخاب می‌کند…`);
      await sleep(800);
      if (myRun !== runId) return;
      const move = hokmBotMove(game, ruler);
      game.chooseTrump(ruler, move.suit);
      dealAnim = true; // the remaining 8 cards fly in
      setStatus(`${nameFor(ruler)} حکم ${SUIT_FA[move.suit]} را انتخاب کرد.`);
      continue;
    }
    if (game.phase === 'playing') {
      const player = game.currentPlayer();
      if (player === 0) {
        setStatus('نوبت شماست؛ روی یک ورق بزنید تا انتخاب شود، دوباره بزنید تا بازی شود.');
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
      setStatus(`${nameFor(player)} بازی کرد: ${rankLabel(move.card.rank)} ${SUIT_FA[move.card.suit]}.`);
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
  game.startRound();
  dealAnim = true;
  render();
  advance();
}

$('newMatchBtn').addEventListener('click', startMatch);

startMatch();
