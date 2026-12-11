// Shelem table vs bots — browser UI (Persian, RTL).
// Imports the same dependency-free engine and bots as the Node test.
import { ShelemGame, cardId, sortHand, teamOf, trickWinner } from '../src/shelem.js';
import { botMove } from '../src/bot.js';
import {
  $,
  BOT_NAMES,
  SUIT_SYMBOL,
  cardEl,
  faDigits,
  spreadHandCards,
  sleep,
  trickWhoEl,
  wireCornerControls,
} from './table-ui.js';

let game = new ShelemGame();
let runId = 0;
let selectedCardId = null; // two-tap play: first tap selects, second tap plays
let discardSelection = new Set(); // cardIds selected for discard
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
// The music / settings corner icons are wired alongside it.
function wireTableMenu() {
  if (menuWired) return;
  menuWired = true;
  wireCornerControls({ onNewMatch: () => startMatch() });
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
  const handNumber = faDigits(s.handNumber);
  const matchTarget = faDigits(115);
  $('roundInfo').textContent = `${handNumber} / ${matchTarget}`;
  $('roundInfo').setAttribute('aria-label', `دست ${handNumber}؛ هدف مسابقه ${matchTarget} امتیاز`);
  for (let player = 0; player < 4; player++) {
    $('matchScore' + player).textContent = `🏆 ${faDigits(s.matchScores[teamOf(player)])}`;
  }
  // Trump badge on the felt's left edge: suit symbol, or ؟ until the
  // first lead sets it.
  $('trumpBadgeSuit').textContent = s.trump ? SUIT_SYMBOL[s.trump] : '؟';
  $('trumpBadge').classList.toggle('has-trump', s.trump !== null);
  // Trump flash: the moment the first lead sets trump, the badge pops
  // gold — once per hand, not on every render.
  if (s.trump && prevTrump === null) {
    const badge = $('trumpBadge');
    badge.classList.remove('trump-flash');
    void badge.offsetWidth; // restart the animation
    badge.classList.add('trump-flash');
    setTimeout(() => badge.classList.remove('trump-flash'), 1200);
  }
  prevTrump = s.trump;
  // Trick badge: our team's won tricks as a small badge on the felt.
  $('trickBadgeNum').textContent = faDigits(s.tricksWon[0] + s.tricksWon[2]);
  $('trickBadge').classList.toggle('has-tricks', (s.tricksWon[0] + s.tricksWon[2]) > 0);
  // Prize chip under the badge: the bid at stake + our team's tricks.
  $('prizeRow1').textContent = s.currentBid !== null
    ? `🪙 ${faDigits(s.currentBid)}`
    : '🪙 —';
  $('prizeRow2').textContent =
    `🂠 ${faDigits(s.tricksWon[0] + s.tricksWon[2])}`;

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
    s.phase === 'bidding' ? s.bidTurn
    : s.phase === 'playing' ? game.currentPlayer()
    : (s.phase === 'kitty' || s.phase === 'discard') ? s.bidder
    : null;
  for (const p of [0, 1, 2, 3]) {
    $('seat' + p).classList.toggle('active-turn', p === activePlayer);
  }

  // Current trick in the middle.
  const trickEl = $('trick');
  trickEl.classList.remove('collecting', 'collect-0', 'collect-1', 'collect-2', 'collect-3');
  trickEl.innerHTML = '';
  for (const play of s.currentTrick) {
    trickEl.appendChild(
      trickWhoEl(play, play.player === 0 ? 'شما' : BOT_NAMES[play.player]),
    );
  }

  // Human hand. Shelem hands arrive grouped by suit (sortHand); a
  // visible gap between suit groups makes the grouping readable.
  const handEl = $('hand0');
  handEl.innerHTML = '';
  const hand = sortHand(s.hands[0], s.trump);
  const inDiscard = s.phase === 'discard' && s.bidder === 0;
  const inPlay = s.phase === 'playing' && game.currentPlayer() === 0;
  const legal = inPlay ? game.legalPlaysFor(0) : hand;
  let prevSuit = null;
  for (const card of hand) {
    const isLegal = legal.some((c) => cardId(c) === cardId(card));
    const el = cardEl(card, {
      selectable: inDiscard || inPlay,
      legal: inDiscard || isLegal,
      selected:
        selectedCardId === cardId(card) ||
        (inDiscard && discardSelection.has(cardId(card))),
      markLegal: inPlay && isLegal,
    });
    if (prevSuit !== null && card.suit !== prevSuit) {
      el.classList.add('suit-gap');
    }
    prevSuit = card.suit;
    // Hand fan: slight 3D rotation around the hand's center, staggered deal-in.
    const idx = hand.indexOf(card);
    const offset = idx - (hand.length - 1) / 2;
    el.style.setProperty('--fan', `${(offset * 1.05).toFixed(1)}deg`);
    el.style.setProperty('--fany', `${Math.min(offset * offset * 0.22, 9).toFixed(1)}px`);
    if (dealAnim) {
      el.classList.add('deal-in');
      el.style.animationDelay = `${idx * 55}ms`;
    }
    el.addEventListener('click', () => onHumanCardClick(card, inDiscard, inPlay, isLegal));
    handEl.appendChild(el);
  }
  spreadHandCards(handEl);
  // Shuffle deck: visible only on the deal render, shaking like a real
  // shuffle while the cards fly out; hidden during play (like the video).
  const deck = $('deck');
  if (deck) {
    deck.hidden = !dealAnim;
    deck.classList.toggle('shuffling', dealAnim);
  }
  // The deal animation belongs to this one render only; later renders
  // (bot bids, plays) must not replay it.
  dealAnim = false;

  renderBidPanel();
  renderDiscardPanel();
  $('overlay').classList.add('hidden');
}

function renderBidPanel() {
  const panel = $('bidPanel');
  panel.innerHTML = '';
  if (game.phase !== 'bidding' || game.currentBidder() !== 0) return;
  const options = game.legalBidAmounts(0);
  const passBtn = document.createElement('button');
  passBtn.type = 'button';
  passBtn.textContent = 'پاس';
  passBtn.addEventListener('click', () => {
    game.bid(0, null);
    advance();
  });
  panel.appendChild(passBtn);
  for (const amount of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = amount === 165 ? 'شلم ۱۶۵' : String(amount);
    if (amount === 165) btn.classList.add('primary');
    btn.addEventListener('click', () => {
      game.bid(0, amount);
      advance();
    });
    panel.appendChild(btn);
  }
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
  const trickEl = $('trick');
  trickEl.innerHTML = '';
  trickEl.classList.add('collecting', `collect-${winner}`);
  for (const play of plays) {
    trickEl.appendChild(
      trickWhoEl(play, play.player === 0 ? 'شما' : BOT_NAMES[play.player]),
    );
  }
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
  $('overlayCard').innerHTML = `
    <h2>${matchOver ? 'پایان مسابقه' : 'پایان دست'}</h2>
    <p>پیشنهاددهنده: ${bidderName} — پیشنهاد ${r.bid}<br>
    تیم پیشنهاددهنده ${r.bidderPoints} امتیاز گرفت و ${r.made ? 'به پیشنهادش رسید' : 'به پیشنهادش نرسید'}.</p>
    <p>امتیاز این دست — تیم شما: ${yourTeamPoints} | تیم حریف: ${oppPoints}</p>
    <p>امتیاز مسابقه — تیم شما: ${game.matchScores[0]} | تیم حریف: ${game.matchScores[1]}</p>
    <p>${matchWinnerText}</p>`;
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
    if (game.phase === 'bidding') {
      const player = game.currentBidder();
      if (player === 0) {
        setStatus('نوبت پیشنهاد شماست!', true);
        return; // wait for the human's click
      }
      await sleep(700);
      if (myRun !== runId) return;
      const move = botMove(game, player);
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
      await sleep(700);
      if (myRun !== runId) return;
      game.takeKitty(bidder);
      const move = botMove(game, bidder);
      game.discard(bidder, move.cards);
      continue;
    }
    if (game.phase === 'discard') {
      // Only reached here for a bot bidder (human discard waits above).
      if (game.bidder === 0) return;
      await sleep(500);
      if (myRun !== runId) return;
      const move = botMove(game, game.bidder);
      game.discard(game.bidder, move.cards);
      continue;
    }
    if (game.phase === 'playing') {
      const player = game.currentPlayer();
      if (player === 0) {
        // First lead sets the trump — the 🎯 hints it; the badge shows it.
        setStatus(game.trump === null ? 'نوبت شماست! 🎯' : 'نوبت شماست!', true);
        return; // wait for the human's click
      }
      await sleep(800);
      if (myRun !== runId) return;
      const move = botMove(game, player);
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
  game = new ShelemGame();
  selectedCardId = null;
  discardSelection = new Set();
  pendingCollect = null;
  prevTrump = null;
  game.startHand();
  dealAnim = true;
  render();
  advance();
}

startMatch();
