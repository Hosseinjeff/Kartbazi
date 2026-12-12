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
  // The bidder has the ground and chooses trump on the first lead.
  const target = 88 + (own - 39) * 1.15;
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

// The ground scores for the bidder's team. Bank exposed fives and tens
// while keeping honours and enough length to lead a strong trump suit.
export function chooseDiscard(hand16) {
  if (hand16.length !== 16) throw new Error('chooseDiscard expects 16 cards');
  const kept = [...hand16];
  const counts = countBySuit(hand16);
  const discard = [];
  while (discard.length < 4) {
    const value = (card) => {
      const length = counts[card.suit];
      const honour = card.rank >= 11 ? (card.rank - 10) ** 2 : card.rank / 5;
      return honour + length * 1.1 - cardPoints(card) / 4;
    };
    kept.sort((a, b) => value(a) - value(b) || a.rank - b.rank);
    const card = kept.shift();
    discard.push(card);
    counts[card.suit] -= 1;
  }
  return discard;
}

// Hard bots track exposed ranks from completed tricks. Hidden hands and
// the discarded ground are never used to make decisions.
export function highestUnseenBySuit(tricks) {
  const seen = new Set(tricks.flatMap(({ cards }) => cards.map((c) => `${c.rank}${c.suit}`)));
  return Object.fromEntries(['S', 'H', 'D', 'C'].map((suit) => {
    let rank = 14;
    while (rank >= 2 && seen.has(`${rank}${suit}`)) rank -= 1;
    return [suit, rank];
  }));
}

// Choose a card to play from the legal options.
// trickPlays: [{ player, card }] already played in this trick (in order).
// trump: current trump suit (null before the first lead — the leader's
// card sets it, so leading is just picking a card).
export function choosePlay({
  hand, legal, trickPlays, trump, player, carefulTrump = false,
  scoreCard = cardPoints, highestUnseen = null,
}) {
  if (legal.length === 1) return legal[0];
  const ledSuit = trickPlays.length > 0 ? trickPlays[0].card.suit : null;

  // Leading: lead the highest ace, otherwise the highest card of the
  // longest suit. (A plain, safe lead; no fancy signalling in v1.)
  if (!ledSuit) {
    const counts = countBySuit(legal);
    const sorted = [...legal].sort((a, b) => {
      const aTop = a.rank === (highestUnseen?.[a.suit] ?? 14);
      const bTop = b.rank === (highestUnseen?.[b.suit] ?? 14);
      if (aTop !== bTop) return Number(bTop) - Number(aTop);
      if (counts[a.suit] !== counts[b.suit]) return counts[b.suit] - counts[a.suit];
      return b.rank - a.rank;
    });
    return sorted[0];
  }

  const currentWinner = trickWinner(trickPlays, trump);
  const partnerWinning = currentWinner === partnerOf(player);

  const byRankAsc = (cards) => [...cards].sort((a, b) => a.rank - b.rank);
  const lowest = (cards) => byRankAsc(cards)[0];
  // Points go to the partner's trick: the most valuable card, lowest rank on ties.
  const richest = (cards) =>
    [...cards].sort((a, b) => scoreCard(b) - scoreCard(a) || a.rank - b.rank)[0];
  const cheapest = (cards) =>
    [...cards].sort((a, b) => scoreCard(a) - scoreCard(b) || a.rank - b.rank)[0];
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
    return cheapest(followSuit);
  }

  // Cannot follow suit.
  if (partnerWinning) {
    const nonTrump = legal.filter((c) => c.suit !== trump);
    const pool = nonTrump.length > 0 ? nonTrump : legal;
    return lastToPlay ? richest(pool) : cheapest(pool);
  }
  // Opponent winning and we hold trump: trump in with the lowest trump
  // that wins (only if the led suit is not trump — if it is trump we
  // would have had followSuit cards above). A careful bot keeps its trumps
  // for a trick that actually carries card points.
  if (trump) {
    const trickHasPoints = trickPlays.some((p) => scoreCard(p.card) > 0);
    if (!carefulTrump || lastToPlay || hand.length <= 4 || trickHasPoints) {
      const trumps = legal.filter((c) => c.suit === trump);
      const winners = trumps.filter((c) => {
        const test = [...trickPlays, { player, card: c }];
        return trickWinner(test, trump) === player;
      });
      if (winners.length > 0) return lowest(winners);
    }
  }
  // Cannot win: shed the lowest 0-point non-trump card.
  const nonTrump = legal.filter((c) => c.suit !== trump);
  return cheapest(nonTrump.length > 0 ? nonTrump : legal);
}

// Easy bots: pick uniformly at random among the legal options. Still never
// an illegal move — the pool is exactly what the engine allows.
function randomPick(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function easyMove(game, player) {
  if (game.phase === 'bidding') {
    const amounts = game.legalBidAmounts(player);
    const target = targetBidFor(game.hands[player]);
    return { type: 'bid', amount: amounts[0] <= target + 5 ? amounts[0] : null };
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
      highestUnseen: hard && game.currentTrick.length === 0 ? highestUnseenBySuit(game.tricks) : null,
    });
    if (!legal.some((c) => cardsEqual(c, card))) {
      throw new Error('bot chose an illegal card');
    }
    return { type: 'play', card };
  }
  return { type: 'none' };
}
