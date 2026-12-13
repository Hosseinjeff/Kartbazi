import { giftIcon } from './gift-art.js';
import { celebrate } from './icons.js';
// Shelem table vs bots — browser UI (Persian, RTL).
// Imports the same dependency-free engine and bots as the Node test.
import { ShelemGame, cardId, sortHand, teamOf, trickWinner } from '../src/shelem.js';
import { botMove } from '../src/bot.js';
import {
  $,
  BOT_NAMES,
  SUIT_SYMBOL,
  faDigits,
  renderPlayerHand,
  renderBidChoices,
  sleep,
  paintTrick,
  paintTally,
  wireCornerControls,
} from './table-ui.js';
import { dealPackets, fillBacks, waitingForDeal } from './table-motion.js';
import { readAppearance } from './table-settings.js';
import { playTableSound } from './table-audio.js';

function nameFor(player) { return player === 0 ? 'شما' : BOT_NAMES[player]; }

let practiceLevel = 'normal';
let game = new ShelemGame();
let runId = 0;
let selectedCardId = null; // two-tap play: first tap selects, second tap plays
let discardSelection = new Set(); // cardIds selected for discard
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
  const handNumber = faDigits(s.handNumber);
  const matchTarget = faDigits(115);
  $('roundInfo').textContent = `دست ${handNumber} · هدف ${matchTarget}`;
  const score = $('matchSummary');
  if (score) score.textContent = `امتیاز · شما ${faDigits(s.matchScores[0])}، حریف ${faDigits(s.matchScores[1])}`;
  $('roundInfo').setAttribute('aria-label', `دست ${handNumber}؛ هدف مسابقه ${matchTarget} امتیاز`);
  // Trump badge on the felt's left edge: suit symbol, or ؟ until the
  // first lead sets it.
  $('trumpBadgeSuit').textContent = s.trump ? SUIT_SYMBOL[s.trump] : '؟';
  $('trumpBadge').classList.toggle('has-trump', s.trump !== null);
  $('trumpBadge').dataset.suit = s.trump || '';
  $('prizeRow1').textContent = s.currentBid !== null
    ? `پیشنهاد · ${faDigits(s.currentBid)}`
    : 'پیشنهاد · —';
  $('prizeRow2').textContent =
    `دست‌ها · شما ${faDigits(s.tricksWon[0] + s.tricksWon[2])}، حریف ${faDigits(s.tricksWon[1] + s.tricksWon[3])}`;

  // Bot seats: card backs + tricks-won chip.
  for (const p of [1, 2, 3]) {
    fillBacks($('cards' + p), s.hands[p].length);
    $('tricks' + p).textContent = `${faDigits(s.tricksWon[p])} دست`;
  }
  $('tricks0').textContent = `${faDigits(s.tricksWon[0])} دست`;

  // Turn indicator glow on the active seat.
  const activePlayer =
    s.phase === 'bidding' ? s.bidTurn
    : s.phase === 'playing' ? game.currentPlayer()
    : (s.phase === 'kitty' || s.phase === 'discard') ? s.bidder
    : null;
  for (const p of [0, 1, 2, 3]) {
    $('seat' + p).classList.toggle('active-turn', p === activePlayer);
  }

  if (!pendingCollect) paintTrick(s.currentTrick, nameFor);
  $('felt').dataset.phase = s.phase;
  $('felt').dataset.turn = activePlayer ?? '';
  paintTally('teamUs', s.tricksWon[0] + s.tricksWon[2]);
  paintTally('teamThem', s.tricksWon[1] + s.tricksWon[3]);

  const hand = sortHand(s.hands[0], s.trump);
  const inDiscard = s.phase === 'discard' && s.bidder === 0;
  const inPlay = s.phase === 'playing' && game.currentPlayer() === 0;
  renderPlayerHand($('hand0'), hand, {
    legal: inPlay ? game.legalPlaysFor(0) : hand,
    selected: selectedCardId, discards: discardSelection,
    inPlay, inDiscard, deal: dealAnim, onCard: onHumanCardClick,
  });
  if (dealAnim) dealPackets(3);
  dealAnim = false;

  renderBidPanel();
  renderDiscardPanel();
  $('overlay').classList.add('hidden');
}

function renderBidPanel() {
  const panel = $('bidPanel');
  const myBid = game.phase === 'bidding' && game.currentBidder() === 0;
  renderBidChoices(panel, myBid ? game.legalBidAmounts(0) : null, (amount) => {
    game.bid(0, amount);
    advance();
  });
}

function renderDiscardPanel() {
  const panel = $('discardPanel');
  panel.innerHTML = '';
  if (!(game.phase === 'discard' && game.bidder === 0)) return;
  const label = document.createElement('span');
  label.className = 'discard-count';
  label.textContent = `${faDigits(discardSelection.size)} / ${faDigits(4)}`;
  panel.appendChild(label);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'زمین';
  btn.classList.add('primary');
  btn.disabled = discardSelection.size !== 4;
  btn.addEventListener('click', () => {
    const hand = game.hands[0];
    const cards = hand.filter((c) => discardSelection.has(cardId(c)));
    try {
      game.discard(0, cards);
    } catch (e) {
      setStatus('۴ ورق انتخاب کنید!');
      return;
    }
    discardSelection = new Set();
    selectedCardId = null;
    render();
    advance();
  });
  panel.appendChild(btn);
}

function onHumanCardClick(card, inDiscard, inPlay, isLegal) {
  if (inDiscard) {
    const id = cardId(card);
    if (discardSelection.has(id)) discardSelection.delete(id);
    else if (discardSelection.size < 4) discardSelection.add(id);
    render();
    return;
  }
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

function showHandResult() {
  const r = game.handResult;
  if (!r) return;
  const bidderName = r.bidder === 0 ? 'شما' : BOT_NAMES[r.bidder];
  const yourTeamPoints = teamOf(0) === 0 ? r.handPoints.team0 : r.handPoints.team1;
  const oppPoints = 165 - yourTeamPoints;
  const matchOver = game.phase === 'matchDone';
  const matchWinnerText = matchOver
    ? (game.matchWinnerTeam === 0 ? 'تیم شما برندهٔ مسابقه شد!' : 'تیم حریف برندهٔ مسابقه شد.')
    : '';
  $('overlayCard').innerHTML = faDigits(`
    <h2>${matchOver ? 'پایان مسابقه' : 'پایان دست'}</h2>
    <p>پیشنهاددهنده: ${bidderName} — پیشنهاد ${r.bid}<br>
    تیم پیشنهاددهنده ${r.bidderPoints} امتیاز گرفت و ${r.made ? 'به پیشنهادش رسید' : 'به پیشنهادش نرسید'}.</p>
    <p>امتیاز این دست — تیم شما: ${yourTeamPoints} | تیم حریف: ${oppPoints}</p>
    <p>امتیاز مسابقه — تیم شما: ${game.matchScores[0]} | تیم حریف: ${game.matchScores[1]}</p>
    <p>${matchWinnerText}</p>`);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.classList.add('primary');
  btn.textContent = matchOver ? 'مسابقهٔ جدید' : 'دست بعد';
  btn.addEventListener('click', () => {
    $('overlay').classList.add('hidden');
    if (matchOver) startMatch();
    else {
      game.startHand();
      selectedCardId = null;
      discardSelection = new Set();
      dealAnim = true;
      render();
      advance();
    }
  });
  $('overlayCard').appendChild(btn);
  $('overlay').classList.remove('hidden');
  $('overlayCard').focus?.();
  const won=matchOver ? game.matchWinnerTeam===0 : (teamOf(r.bidder)===0)===Boolean(r.made);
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
    if (game.phase === 'bidding') {
      const player = game.currentBidder();
      if (player === 0) {
        setStatus('نوبت پیشنهاد شماست!', true);
        return; // wait for the human's click
      }
      setStatus(`نوبت پیشنهاد ${BOT_NAMES[player]}`, true);
      await sleep(700);
      if (myRun !== runId) return;
      const move = botMove(game, player, practiceLevel);
      game.bid(player, move.amount);
      continue;
    }
    if (game.phase === 'redeal') {
      setStatus('دوباره پخش می‌شود…');
      await sleep(900);
      if (myRun !== runId) return;
      game.startHand();
      dealAnim = true;
      continue;
    }
    if (game.phase === 'kitty') {
      const bidder = game.bidder;
      if (bidder === 0) {
        game.takeKitty(0);
        setStatus('۴ ورق دور بریزید', true);
        render();
        return; // wait for the human's discard
      }
      setStatus(`${BOT_NAMES[bidder]} ورق‌های زمین را برمی‌دارد.`, true);
      await sleep(700);
      if (myRun !== runId) return;
      game.takeKitty(bidder);
      const move = botMove(game, bidder, practiceLevel);
      game.discard(bidder, move.cards);
      continue;
    }
    if (game.phase === 'discard') {
      // Only reached here for a bot bidder (human discard waits above).
      if (game.bidder === 0) return;
      await sleep(500);
      if (myRun !== runId) return;
      const move = botMove(game, game.bidder, practiceLevel);
      game.discard(game.bidder, move.cards);
      continue;
    }
    if (game.phase === 'playing') {
      const player = game.currentPlayer();
      if (player === 0) {
        // First lead sets the trump — the 🎯 hints it; the badge shows it.
        setStatus(game.trump === null ? 'نوبت شماست؛ اولین ورق، خال حکم را تعیین می‌کند.' : 'نوبت شماست!', true);
        return; // wait for the human's click
      }
      setStatus(`نوبت ${BOT_NAMES[player]}`, true);
      await sleep(800);
      if (myRun !== runId) return;
      const move = botMove(game, player, practiceLevel);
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
    if (game.phase === 'handDone' || game.phase === 'matchDone') {
      render();
      showHandResult();
      return;
    }
    return;
  }
}

function startMatch() {
  $('hand0').inert = false;
  practiceLevel = readAppearance().difficulty;
  game = new ShelemGame();
  selectedCardId = null;
  discardSelection = new Set();
  pendingCollect = null;
  game.startHand();
  dealAnim = true;
  render();
  advance();
}

startMatch();
