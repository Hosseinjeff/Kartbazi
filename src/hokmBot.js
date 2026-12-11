// Hokm bot — dependency-free ES module.
// Trump choice by suit strength (honours and length together); leading a
// trick opens with the highest card of the strongest suit; the rest of the
// card play reuses the shared trick-taking heuristics from bot.js (follow
// suit, lowest winning card, don't overtake the partner, trump in cheaply).
// A bot NEVER returns an illegal move: every choice is picked from the
// legal options the engine reports.

import { choosePlay } from './bot.js';
import { lookAheadHokm } from './hokmSearch.js';
import { SUITS, cardsEqual } from './shelem.js';

// Strength of one suit in a 5-card hand: length matters most, then high
// cards. Aces are worth a lot (they win a trick on their own).
export function suitStrength(hand, suit) {
  const cards = hand.filter((c) => c.suit === suit);
  let score = cards.length * 2;
  for (const c of cards) {
    if (c.rank === 14) score += 6;
    else if (c.rank === 13) score += 4;
    else if (c.rank === 12) score += 3;
    else if (c.rank === 11) score += 2;
    else if (c.rank === 10) score += 1;
  }
  if (cards.length >= 5) score += 2;
  else if (cards.length === 4) score += 1;
  return score;
}

// Pick the trump suit: the strongest suit in the ruler's 5-card hand.
// Honours and length count together, so two honours in a short suit beat
// a long suit of small cards.
export function chooseTrump(hand) {
  let best = SUITS[0];
  let bestScore = -1;
  for (const suit of SUITS) {
    const score = suitStrength(hand, suit);
    if (score > bestScore) {
      bestScore = score;
      best = suit;
    }
  }
  return best;
}

// Lead the highest card of the strongest suit. The strongest suit is the
// one the ruler picked as trump by the same measure, and trump wins a tie:
// opening with it draws the opponents' trumps out.
export function chooseLead(hand, trump = null) {
  let bestSuit = null;
  let bestScore = -1;
  for (const suit of SUITS) {
    if (!hand.some((c) => c.suit === suit)) continue;
    const score = suitStrength(hand, suit) + (suit === trump ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestSuit = suit;
    }
  }
  if (bestSuit === null) return hand[0];
  const cards = hand.filter((c) => c.suit === bestSuit);
  return [...cards].sort((a, b) => b.rank - a.rank)[0];
}

// Easy Hokm bot: a random legal choice. The trump pick is random too, and
// a card is taken from the engine's legal list, so it is never illegal.
export function easyHokmMove(game, player) {
  const pick = (items) => items[Math.floor(Math.random() * items.length)];
  if (game.phase === 'trumpPick' && player === game.ruler) {
    return { type: 'trump', suit: pick(SUITS) };
  }
  if (game.phase === 'playing') {
    return { type: 'play', card: pick(game.legalPlaysFor(player)) };
  }
  return { type: 'none' };
}

function hokmPolicy(turn) {
  return turn.trickPlays.length === 0
    ? chooseLead(turn.legal, turn.trump)
    : choosePlay({ ...turn, scoreCard: () => 0 });
}

// Convenience wrapper used by the self-play test and the UI: given a game,
// return the bot's move for `player` (trump suit, or a card), depending
// on the phase.
export function hokmBotMove(game, player, level = 'normal') {
  if (level === 'easy') return easyHokmMove(game, player);
  if (game.phase === 'trumpPick' && player === game.ruler) {
    return { type: 'trump', suit: chooseTrump(game.hands[player]) };
  }
  if (game.phase === 'playing') {
    const legal = game.legalPlaysFor(player);
    const baseline = hokmPolicy({
      hand: game.hands[player], legal, trickPlays: game.currentTrick, trump: game.trump, player,
    });
    const card = level === 'hard' ? lookAheadHokm(game, player, legal, baseline, hokmPolicy) : baseline;
    if (!legal.some((c) => cardsEqual(c, card))) {
      throw new Error('bot chose an illegal card');
    }
    return { type: 'play', card };
  }
  return { type: 'none' };
}
