import { giftIcon } from './gift-art.js';
import { celebrate } from './icons.js';
// Hokm table vs bots — browser UI (Persian, RTL).
// Imports the same dependency-free engine and bots as the Node tests.
// Mirrors app.js (Shelem): two-tap card play, trick-collect animation,
// round/match result overlay.
import { HokmGame, sortHokmHand } from '../src/hokm.js';
import { cardId, teamOf, trickWinner } from '../src/shelem.js';
import { hokmBotMove } from '../src/hokmBot.js';
import {
  $,
  BOT_NAMES,
  SUIT_FA,
  SUIT_SYMBOL,
  faDigits,
  renderPlayerHand,
  sleep,
  paintTrick,
  paintSuitChoice,
  paintTally,
  wireCornerControls,
} from './table-ui.js';
import { dealPackets, fillBacks, waitingForDeal } from './table-motion.js';
import { readAppearance } from './table-settings.js';
import { playTableSound } from './table-audio.js';

const SUITS = ['D', 'C', 'S', 'H'];

function nameFor(player) {
  if (player === 0) return 'شما';
  return BOT_NAMES[player];
}

let practiceLevel = 'normal';
let game = new HokmGame();
let runId = 0;
let selectedCardId = null; // two-tap play: first tap selects, second tap plays
let dealAnim = false; // true only for the single render right after a deal
let pendingCollect = null; // completed trick waiting for its collect animation
let statusTimer = null; // clears a transient banner message
let giftWired = false; // plate gift buttons are wired once
let menuWired = false; // hamburger menu is wired once

function setStatus(text, sticky = false) {
  const el = $('status');
  if (el.textContent !== text) el.textContent = text;
  if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
  if (!sticky && text) {
    const shown = text;
    statusTimer = setTimeout(() => {
      if ($('status').textContent === shown) $('status').textContent = '';
    }, 2600);
  }
}

// Hamburger menu (like the video's ☰ top-right): home + new match.
// The music / settings corner icons are wired alongside it.
function wireTableMenu() {
  if (menuWired) return;
  menuWired = true;
  wireCornerControls({
    onNewMatch: () => {
      const finished = game.phase === 'matchDone';
      if (finished || globalThis.confirm?.('مسابقهٔ فعلی پایان یابد و مسابقهٔ تازه شروع شود؟') !== false) startMatch();
    },
  });
}

// Free cosmetic gift float on a seat plate (no coins, no economy).
function wireGiftButtons() {
  if (giftWired) return;
  giftWired = true;
  const gifts = ['present','flower','clap','heart','crown'];
  let next = 0;
  for (const p of [0, 1, 2, 3]) {
    const btn = $('plateGift' + p);
    if (!btn) continue;
    btn.addEventListener('click', () => {
      const seat = $('seat' + p);
      const float = document.createElement('div');
      float.className = 'gift-float';
      float.innerHTML = giftIcon(gifts[next++ % gifts.length]);
      seat.appendChild(float);
      setTimeout(() => float.remove(), 2100);
    });
  }
}

function render() {
  wireGiftButtons();
  wireTableMenu();
  const s = game.snapshot();
  const roundNumber = faDigits(s.roundNumber);
  const matchTarget = faDigits(7);
  $('roundInfo').textContent = `دست ${roundNumber} · هدف ${matchTarget}`;
  const score = $('matchSummary');
  if (score) score.textContent = `امتیاز · شما ${faDigits(s.matchPoints[0])}، حریف ${faDigits(s.matchPoints[1])}`;
  $('roundInfo').setAttribute('aria-label', `دست ${roundNumber}؛ هدف مسابقه ${matchTarget} امتیاز`);
  const rulerName = s.ruler === null ? '—' : nameFor(s.ruler);
  // Trump badge on the felt's left edge: suit symbol, or ؟ until chosen.
  $('trumpBadgeSuit').textContent = s.trump ? SUIT_SYMBOL[s.trump] : '؟';
  $('trumpBadge').classList.toggle('has-trump', s.trump !== null);
  $('trumpBadge').dataset.suit = s.trump || '';
  $('prizeRow1').textContent =
    `دست‌ها · شما ${faDigits(s.teamTricks[0])}، حریف ${faDigits(s.teamTricks[1])}`;
  $('prizeRow2').textContent = `حاکم · ${rulerName}`;

  // Ruler crown on the ruler's seat name (icon only, no sentence).
  for (const p of [0, 1, 2, 3]) {
    const base = p === 0 ? 'شما' : p === 2 ? 'بات ۲' : BOT_NAMES[p];
    $('seatName' + p).textContent = base;
    $('seat' + p).classList.toggle('ruler', p === s.ruler);
  }

  // Bot seats: card backs + tricks-won chip.
  for (const p of [1, 2, 3]) {
    fillBacks($('cards' + p), s.hands[p].length);
    $('tricks' + p).textContent = `${faDigits(s.tricksWon[p])} دست`;
  }
  $('tricks0').textContent = `${faDigits(s.tricksWon[0])} دست`;

  // Turn indicator glow on the active seat.
  const activePlayer =
    s.phase === 'trumpPick' ? s.ruler
    : s.phase === 'playing' ? game.currentPlayer()
    : null;
  for (const p of [0, 1, 2, 3]) {
    $('seat' + p).classList.toggle('active-turn', p === activePlayer);
  }

  if (!pendingCollect) paintTrick(s.currentTrick, nameFor);
  $('felt').dataset.phase = s.phase;
  $('felt').dataset.turn = activePlayer ?? '';
  paintTally('teamUs', s.tricksWon[0] + s.tricksWon[2]);
  paintTally('teamThem', s.tricksWon[1] + s.tricksWon[3]);

  const hand = sortHokmHand(s.hands[0]);
  const inPlay = s.phase === 'playing' && game.currentPlayer() === 0;
  renderPlayerHand($('hand0'), hand, {
    legal: inPlay ? game.legalPlaysFor(0) : hand,
    selected: selectedCardId, discards: [],
    inPlay, inDiscard: false, deal: dealAnim,
    onCard: (card, _, playable, legal) => onHumanCardClick(card, playable, legal),
  });
  if (dealAnim) dealPackets(s.trump ? 2 : 1, s.trump);
  dealAnim = false;

  renderTrumpPanel();
  $('overlay').classList.add('hidden');
}

function renderTrumpPanel() {
  const panel = $('trumpPanel');
  panel.innerHTML = '';
  if (!(game.phase === 'trumpPick' && game.ruler === 0)) return;
  for (const suit of SUITS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    paintSuitChoice(btn, suit);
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
    panel.appendChild(btn);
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
  playTableSound('trick');
  $('hand0').inert = true;
  const last = plays.at(-1).player;
  if (last !== 0) fillBacks($('cards' + last), game.hands[last].length);
  paintTrick(plays, nameFor, undefined, winner);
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
  $('overlayCard').innerHTML = faDigits(`
    <h2>${matchOver ? 'پایان مسابقه' : 'پایان دست'}</h2>
    <p>${winnerName} این دست را برد (${r.tricksTeam0} - ${r.tricksTeam1} دست) و ${r.points} امتیاز گرفت.</p>
    <p>${kotText}</p>
    <p>حکم این دست: ${SUIT_FA[r.trump]} ${SUIT_SYMBOL[r.trump]} — حاکم: ${nameFor(r.ruler)}</p>
    <p>امتیاز مسابقه — تیم شما: ${game.matchPoints[0]} | تیم حریف: ${game.matchPoints[1]}</p>
    <p>${matchWinnerText}</p>`);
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
  $('overlayCard').focus?.();
  const won=matchOver ? game.matchWinnerTeam===0 : r.winnerTeam===0;
  if (won) { celebrate(matchOver); playTableSound('win'); }
  if (matchOver && document.dispatchEvent) {
    document.dispatchEvent(new CustomEvent('kartbazi:finished',{detail:{won}}));
  }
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
      setStatus('جمع کردن ورق‌های دست…', true);
      showTrickCollect(pc);
      await sleep(950);
      if (myRun !== runId) return;
      $('hand0').inert = false;
    }
    render();
    if (waitingForDeal()) {
      await waitingForDeal();
      if (myRun !== runId) return;
    }
    if (game.phase === 'trumpPick') {
      const ruler = game.ruler;
      if (ruler === 0) {
        setStatus('حکم را انتخاب کنید!', true);
        return; // wait for the human's trump pick
      }
      setStatus(`${nameFor(ruler)} حکم را انتخاب می‌کند.`, true);
      await sleep(800);
      if (myRun !== runId) return;
      const move = hokmBotMove(game, ruler, practiceLevel);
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
      setStatus(`نوبت ${nameFor(player)}`, true);
      await sleep(800);
      if (myRun !== runId) return;
      const move = hokmBotMove(game, player, practiceLevel);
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
  $('hand0').inert = false;
  practiceLevel = readAppearance().difficulty;
  game = new HokmGame();
  selectedCardId = null;
  pendingCollect = null;
  game.startRound();
  dealAnim = true;
  render();
  advance();
}

startMatch();
