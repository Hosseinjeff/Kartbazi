// Look ahead from the acting hand and public plays. The hands dealt to the
// other seats are never read; their possible holdings are sampled.
import { cardId, createDeck, legalPlays, shuffleDeck, teamOf, trickWinner } from './shelem.js';
import { ROUND_TRICKS, scoreRound, teamTricksOf } from './hokm.js';

const ROLLOUTS = 8;
const SEATS = [0, 1, 2, 3];

function possibleDeal(game, player, hand) {
  const exposed = new Set(hand.map(cardId));
  const voids = SEATS.map(() => new Set());
  const counts = SEATS.map(() => 13 - game.tricks.length);
  const mark = (plays) => {
    const suit = plays[0]?.card.suit;
    for (const { player: seat, card } of plays) {
      exposed.add(cardId(card));
      if (card.suit !== suit) voids[seat].add(suit);
    }
  };
  for (const trick of game.tricks) {
    mark(trick.cards.map((card, index) => ({ player: (trick.leader + index) % 4, card })));
  }
  mark(game.currentTrick);
  for (const play of game.currentTrick) counts[play.player] -= 1;
  counts[player] = 0;
  const pool = createDeck().filter((card) => !exposed.has(cardId(card))).map((card) => ({
    card,
    seats: SEATS.filter((seat) => counts[seat] > 0 && !voids[seat].has(card.suit)),
  }));
  return { counts, pool };
}

function sampleDeal({ counts, pool }, player, hand, rng) {
  const hands = SEATS.map(() => []);
  const available = [...counts];
  hands[player] = [...hand];
  const shuffled = shuffleDeck([...pool], rng).sort((a, b) => a.seats.length - b.seats.length);
  for (const { card, seats } of shuffled) {
    const total = seats.reduce((sum, seat) => sum + available[seat], 0);
    if (!total) return null;
    let position = rng() * total;
    const target = seats.find((seat) => (position -= available[seat]) < 0);
    available[target] -= 1;
    hands[target].push(card);
  }
  return hands;
}

function simulate(game, hands, player, card, policy) {
  const remaining = hands.map((h) => [...h]);
  const scores = teamTricksOf(game.tricksWon);
  let plays = [...game.currentTrick];
  let seat = player;
  let next = card;
  while (Math.max(...scores) < ROUND_TRICKS) {
    remaining[seat].splice(remaining[seat].indexOf(next), 1);
    plays.push({ player: seat, card: next });
    if (plays.length === 4) {
      seat = trickWinner(plays, game.trump);
      scores[teamOf(seat)] += 1;
      plays = [];
      if (Math.max(...scores) === ROUND_TRICKS) break;
    } else {
      seat = (seat + 1) % 4;
    }
    const hand = remaining[seat];
    next = policy({ hand, legal: legalPlays(hand, plays[0]?.card.suit), trickPlays: plays, trump: game.trump, player: seat });
  }
  const outcome = scoreRound({ tricksTeam0: scores[0], tricksTeam1: scores[1], rulerTeam: teamOf(game.ruler) });
  const myTeam = teamOf(player);
  return (outcome.winnerTeam === myTeam ? outcome.points : -outcome.points)
    + (scores[myTeam] - scores[1 - myTeam]) / 30;
}

export function lookAheadHokm(game, player, legal, baseline, policy) {
  if (legal.length < 2) return baseline;
  const hand = game.hands[player];
  // Use only visible data for a reproducible sample stream.
  let seed = 43;
  for (const { suit, rank } of hand) seed = (Math.imul(seed, 31) + suit.charCodeAt(0) + rank) >>> 0;
  const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const pool = possibleDeal(game, player, hand);
  const samples = [];
  for (let attempt = 0; attempt < ROLLOUTS * 3 && samples.length < ROLLOUTS; attempt++) {
    const deal = sampleDeal(pool, player, hand, rng);
    if (deal) samples.push(deal);
  }
  if (samples.length < 3) return baseline;
  let best = baseline;
  let bestScore = -Infinity;
  for (const candidate of [baseline, ...legal.filter((card) => card !== baseline)]) {
    let score = 0;
    for (const deal of samples) score += simulate(game, deal, player, candidate, policy);
    if (score > bestScore + 0.0001) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}
