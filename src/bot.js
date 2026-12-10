// Simple bot player for Shelem — dependency-free ES module.
// Heuristics only; a bot NEVER returns an illegal move: every choice is
// picked from the legal options the engine reports.

import {
  NUM_PLAYERS,
  cardPoints,
  cardsEqual,
  legalPlays,
  partnerOf,
  teamOf,
  trickWinner,
} from './shelem.js';

function countBySuit(hand) {
  const counts = { S: 0, H: 0, D: 0, C: 0 };
  for (const c of hand) counts[c.suit] += 1;
  return counts;
}

// Rough estimate of how many points this hand can bring its team:
// card points in hand + 5 per trick the hand is likely to win on its own.
export function estimateHandPoints(hand) {
  const counts = countBySuit(hand);
  let expectedTricks = 0;
  for (const card of hand) {
    const len = counts[card.suit];
    if (card.rank === 14) expectedTricks += 1; // ace: almost always a trick
    else if (card.rank === 13) expectedTricks += len >= 2 ? 0.7 : 0.5;
    else if (card.rank === 12) expectedTricks += len >= 3 ? 0.45 : 0.25;
    else if (card.rank === 11) expectedTricks += len >= 3 ? 0.25 : 0.1;
    else if (card.rank === 10) expectedTricks += len >= 4 ? 0.3 : 0.15;
    else if (card.rank === 9 && len >= 5) expectedTricks += 0.1;
  }
  const longest = Math.max(...Object.values(counts));
  if (longest >= 5) expectedTricks += 0.5; // long suit keeps winning
  const points = hand.reduce((s, c) => s + cardPoints(c), 0);
  return points + expectedTricks * 5;
}

// Strength score used to pick a target bid. A partner holds a similar
// hand. An average hand (~41 points) implies a team take near the 82.5
// average and passes; a clearly above-average hand bids 100+.
export function targetBidFor(hand) {
  const own = estimateHandPoints(hand);
  const aces = hand.filter((c) => c.rank === 14).length;
  // Monster hand (4 aces + most of the points): go for Shelem.
  if (aces === 4 && own >= 65) return 165;
  // A team's average take is 82.5 of 165; a strong hand lifts its team
  // above that, but only by roughly its own excess over the ~41-point
  // average hand — opponents hold the other high cards too.
  const target = 82.5 + (own - 41) * 1.2;
  if (target < 100) return 0; // pass
  // Round down to a step of 5, cap at a sane 135 for ordinary hands.
  let bid = Math.min(135, Math.floor(target / 5) * 5);
  if (bid < 100) bid = 100;
  return bid;
}

// legalAmounts: engine's nextBidOptions(currentBid), ascending.
// context (optional, from the partner's seat):
//   partnerPassed    — the partner already passed, so their hand looked weak;
//                      our target drops by one step (5).
//   partnerIsHighest — the partner holds the current highest bid, so we
//                      do not compete with them.
// Returns a bid amount, or null to pass.
export function chooseBid(hand, currentBid, legalAmounts, context = {}) {
  if (!legalAmounts || legalAmounts.length === 0) return null;
  if (context.partnerIsHighest) return null;
  let target = targetBidFor(hand);
  if (context.partnerPassed) target -= 5;
  if (target < 100) return null;
  const affordable = legalAmounts.filter((b) => b <= target);
  if (affordable.length === 0) return null;
  return affordable[affordable.length - 1];
}

// Discard the 4 lowest-value cards: 0-point low cards first, keep aces,
// tens and fives when possible. Trump is not known yet (it is set by the
// first lead), so prefer discarding from the shortest suits.
export function chooseDiscard(hand16) {
  if (hand16.length !== 16) throw new Error('chooseDiscard expects 16 cards');
  const counts = countBySuit(hand16);
  const sorted = [...hand16].sort((a, b) => {
    const pa = cardPoints(a);
    const pb = cardPoints(b);
    if (pa !== pb) return pa - pb; // fewer points first
    if (counts[a.suit] !== counts[b.suit]) return counts[a.suit] - counts[b.suit];
    return a.rank - b.rank; // lower rank first
  });
  return sorted.slice(0, 4);
}

// Choose a card to play from the legal options.
// trickPlays: [{ player, card }] already played in this trick (in order).
// trump: current trump suit (null before the first lead — the leader's
// card sets it, so leading is just picking a card).
export function choosePlay({ hand, legal, trickPlays, trump, player, carefulTrump = false }) {
  if (legal.length === 1) return legal[0];
  const ledSuit = trickPlays.length > 0 ? trickPlays[0].card.suit : null;

  // Leading: lead the highest ace, otherwise the highest card of the
  // longest suit. (A plain, safe lead; no fancy signalling in v1.)
  if (!ledSuit) {
    const aces = legal.filter((c) => c.rank === 14);
    if (aces.length > 0) return aces[0];
    const counts = countBySuit(legal);
    const sorted = [...legal].sort((a, b) => {
      if (counts[a.suit] !== counts[b.suit]) return counts[b.suit] - counts[a.suit];
      return b.rank - a.rank;
    });
    return sorted[0];
  }

  const currentWinner = trickWinner(trickPlays, trump);
  const partnerWinning = currentWinner === partnerOf(player);
  const winningCard = trickPlays.find((p) => p.player === currentWinner).card;

  const byRankAsc = (cards) => [...cards].sort((a, b) => a.rank - b.rank);
  const lowest = (cards) => byRankAsc(cards)[0];
  // Points go to the partner's trick: the most valuable card, lowest rank on ties.
  const richest = (cards) =>
    [...cards].sort((a, b) => cardPoints(b) - cardPoints(a) || a.rank - b.rank)[0];
  // Last to play (3 cards already down): no opponent can overtake after us,
  // so a partner's winning trick is safe to feed with points.
  const lastToPlay = trickPlays.length === NUM_PLAYERS - 1;

  const followSuit = legal.filter((c) => c.suit === ledSuit);
  if (followSuit.length > 0) {
    if (partnerWinning) return lastToPlay ? richest(followSuit) : lowest(followSuit);
    // Opponent winning: play the lowest card that can win the trick.
    const winners = followSuit.filter((c) => {
      const test = [...trickPlays, { player, card: c }];
      return trickWinner(test, trump) === player;
    });
    if (winners.length > 0) return lowest(winners);
    return lowest(followSuit); // cannot win: shed the lowest card
  }

  // Cannot follow suit.
  if (partnerWinning) {
    // Shed the lowest 0-point non-trump card if possible.
    const junk = legal.filter((c) => c.suit !== trump && cardPoints(c) === 0);
    if (junk.length > 0) return lowest(junk);
    const nonTrump = legal.filter((c) => c.suit !== trump);
    if (nonTrump.length > 0) return lowest(nonTrump);
    return lowest(legal);
  }
  // Opponent winning and we hold trump: trump in with the lowest trump
  // that wins (only if the led suit is not trump — if it is trump we
  // would have had followSuit cards above). A careful bot keeps its trumps
  // for a trick that actually carries card points.
  if (trump) {
    const trickHasPoints = trickPlays.some((p) => cardPoints(p.card) > 0);
    if (!carefulTrump || trickHasPoints) {
      const trumps = legal.filter((c) => c.suit === trump);
      const winners = trumps.filter((c) => {
        const test = [...trickPlays, { player, card: c }];
        return trickWinner(test, trump) === player;
      });
      if (winners.length > 0) return lowest(winners);
    }
  }
  // Cannot win: shed the lowest 0-point non-trump card.
  const junk = legal.filter((c) => c.suit !== trump && cardPoints(c) === 0);
  if (junk.length > 0) return lowest(junk);
  return lowest(legal);
}

// Easy bots: pick uniformly at random among the legal options. Still never
// an illegal move — the pool is exactly what the engine allows.
function randomPick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function easyMove(game, player) {
  if (game.phase === 'bidding') {
    const amounts = game.legalBidAmounts(player);
    return { type: 'bid', amount: amounts.length > 0 && Math.random() < 0.5 ? randomPick(amounts) : null };
  }
  if (game.phase === 'discard' && player === game.bidder) {
    const hand = game.hands[player];
    const pool = [...hand];
    const out = [];
    while (out.length < 4) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    return { type: 'discard', cards: out };
  }
  if (game.phase === 'playing') {
    return { type: 'play', card: randomPick(game.legalPlaysFor(player)) };
  }
  return { type: 'none' };
}

// Difficulty level, per the roadmap:
//   easy   — random among the legal options (randomPick above)
//   normal — the plain heuristics (bidding with the target bid, safe play)
//   hard   — normal plus partner-aware bidding and trump conservation
export const BOT_LEVELS = ['easy', 'normal', 'hard'];
export const LEVEL_FA = { easy: 'آسان', normal: 'معمولی', hard: 'سخت' };

export function botMove(game, player, level = 'normal') {
  if (!BOT_LEVELS.includes(level)) level = 'normal';
  if (level === 'easy') return easyMove(game, player);
  const hard = level === 'hard';
  if (game.phase === 'bidding') {
    const hand = game.hands[player];
    const partner = partnerOf(player);
    // A hard bot reads its partner; easy/normal bid on their own hand only.
    const context = hard
      ? { partnerPassed: game.passed.has(partner), partnerIsHighest: game.highestBidder === partner }
      : {};
    return {
      type: 'bid',
      amount: chooseBid(hand, game.currentBid, game.legalBidAmounts(player), context),
    };
  }
  if (game.phase === 'discard' && player === game.bidder) {
    return { type: 'discard', cards: chooseDiscard(game.hands[player]) };
  }
  if (game.phase === 'playing') {
    const legal = game.legalPlaysFor(player);
    const card = choosePlay({
      hand: game.hands[player],
      legal,
      trickPlays: game.currentTrick,
      trump: game.trump,
      player,
      // A hard bot keeps its trumps for a trick with points in it.
      carefulTrump: hard,
    });
    if (!legal.some((c) => cardsEqual(c, card))) {
      throw new Error('bot chose an illegal card');
    }
    return { type: 'play', card };
  }
  return { type: 'none' };
}
