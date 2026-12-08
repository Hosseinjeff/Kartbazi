// Shelem table vs bots — browser UI (Persian, RTL).
// Imports the same dependency-free engine and bots as the Node test.
import { ShelemGame, cardId, sortHand, teamOf, trickWinner } from '../src/shelem.js';
import { botMove } from '../src/bot.js';
import {
  $,
  BOT_NAMES,
  SUIT_FA,
  cardEl,
  rankLabel,
  sleep,
  trickWhoEl,
} from './table-ui.js';

let game = new ShelemGame();
let runId = 0;
let selectedCardId = null; // two-tap play: first tap selects, second tap plays
let discardSelection = new Set(); // cardIds selected for discard
let dealAnim = false; // true only for the single render right after a deal
let pendingCollect = null; // completed trick waiting for its collect animation

function setStatus(text) {
  $('status').textContent = text;
}

function render() {
  const s = game.snapshot();
  // Scores: team 0 = you + bot 2, team 1 = bot 1 + bot 3.
  $('scores').textContent =
    `تیم شما (شما و بات ۲): ${s.matchScores[0]} امتیاز — تیم حریف: ${s.matchScores[1]} امتیاز`;
  $('matchInfo').textContent = `دست ${s.handNumber} — هدف مسابقه: ۱۱۵ امتیاز`;
  $('trump').textContent = s.trump
    ? `حکم: ${SUIT_FA[s.trump]} ${SUIT_SYMBOL[s.trump]}`
    : 'حکم هنوز مشخص نشده است';
  if (s.currentBid !== null) {
    $('trump').textContent += ` — بالاترین پیشنهاد: ${s.currentBid} (بازیکن ${s.highestBidder === 0 ? 'شما' : BOT_NAMES[s.highestBidder]})`;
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
    el.addEventListener('click', () => onHumanCardClick(card, inDiscard, inPlay, isLegal));
    handEl.appendChild(el);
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
    setStatus('شما پاس دادید.');
    advance();
  });
  panel.appendChild(passBtn);
  for (const amount of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = amount === 165 ? 'شلم! ۱۶۵' : `پیشنهاد ${amount}`;
    if (amount === 165) btn.classList.add('primary');
    btn.addEventListener('click', () => {
      game.bid(0, amount);
      setStatus(`شما ${amount} پیشنهاد دادید.`);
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
  label.textContent = `۴ ورق برای زمین انتخاب کنید (${discardSelection.size} از ۴) — امتیاز ورق‌های زمین به تیم شما می‌رسد.`;
  panel.appendChild(label);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'تأیید دور ریختن';
  btn.classList.add('primary');
  btn.disabled = discardSelection.size !== 4;
  btn.addEventListener('click', () => {
    const hand = game.hands[0];
    const cards = hand.filter((c) => discardSelection.has(cardId(c)));
    try {
      game.discard(0, cards);
    } catch (e) {
      setStatus('دور ریختن ممکن نیست: ' + e.message);
      return;
    }
    discardSelection = new Set();
    selectedCardId = null;
    setStatus('ورق‌های زمین را دور ریختید. حالا شما شروع می‌کنید و اولین ورق حکم را مشخص می‌کند.');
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
        setStatus('نوبت پیشنهاد شماست — پاس بدهید یا پیشنهاد بدهید.');
        return; // wait for the human's click
      }
      await sleep(700);
      if (myRun !== runId) return;
      const move = botMove(game, player);
      game.bid(player, move.amount);
      setStatus(move.amount === null
        ? `${BOT_NAMES[player]} پاس داد.`
        : `${BOT_NAMES[player]} ${move.amount} پیشنهاد داد.`);
      continue;
    }
    if (game.phase === 'redeal') {
      setStatus('همه پاس دادند؛ ورق‌ها دوباره پخش می‌شوند…');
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
        setStatus('شما ۴ ورق زمین را گرفتید؛ حالا ۴ ورق دور بریزید.');
        render();
        return; // wait for the human's discard
      }
      await sleep(700);
      if (myRun !== runId) return;
      game.takeKitty(bidder);
      const move = botMove(game, bidder);
      game.discard(bidder, move.cards);
      setStatus(`${BOT_NAMES[bidder]} ورق‌های زمین را گرفت و ۴ ورق دور ریخت.`);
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
        setStatus(game.trump === null
          ? 'نوبت شماست؛ اولین ورق شما حکم را مشخص می‌کند.'
          : 'نوبت شماست؛ روی یک ورق بزنید تا انتخاب شود، دوباره بزنید تا بازی شود.');
        return; // wait for the human's click
      }
      await sleep(800);
      if (myRun !== runId) return;
      const move = botMove(game, player);
      const wasFirstLead = game.trump === null;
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
      setStatus(`${BOT_NAMES[player]} بازی کرد: ${rankLabel(move.card.rank)} ${SUIT_FA[move.card.suit]}.` +
        (wasFirstLead ? ` حکم ${SUIT_FA[move.card.suit]} شد.` : ''));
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
  game.startHand();
  dealAnim = true;
  render();
  advance();
}

$('newMatchBtn').addEventListener('click', startMatch);

startMatch();
