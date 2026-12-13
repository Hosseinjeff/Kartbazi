// Hokm (حکم) rules engine — dependency-free ES module.
// 4-player team mode (players 0 & 2 vs 1 & 3). Mirrors the structure of
// shelem.js: pure helpers + a HokmGame state machine. Written from scratch
// (no code copied from any other project); the rules follow the standard
// Persian Hokm described in the project notes.
// All user-facing (Persian) strings live in the UI, never here.

import {
  SUITS,
  cardId,
  cardsEqual,
  createDeck,
  isLegalPlay,
  legalPlays,
  shuffleDeck,
  teamOf,
  trickWinner,
} from './shelem.js';

export const NUM_PLAYERS = 4;
export const HAND_SIZE = 13;
export const FIRST_DEAL = 5; // cards dealt before the ruler picks trump
export const ROUND_TRICKS = 7; // tricks needed to win a round
export const MATCH_TARGET = 7; // points needed to win the match

// Score one finished round. tricksTeam0 / tricksTeam1 are trick counts
// (one of them is always 7 when a round ends).
// Normal round = 1 point; 7-0 shutout (کت) = 2 points; shutting out the
// ruler's team = 3 points.
export function scoreRound({ tricksTeam0, tricksTeam1, rulerTeam }) {
  if (tricksTeam0 !== ROUND_TRICKS && tricksTeam1 !== ROUND_TRICKS) {
    throw new Error('scoreRound: a round ends only when a team reaches 7 tricks');
  }
  const winnerTeam = tricksTeam0 >= ROUND_TRICKS ? 0 : 1;
  const loserTricks = winnerTeam === 0 ? tricksTeam1 : tricksTeam0;
  const kot = loserTricks === 0;
  const rulerKotted = kot && rulerTeam !== winnerTeam;
  const points = rulerKotted ? 3 : kot ? 2 : 1;
  return { winnerTeam, points, kot, rulerKotted };
}

// Deal 5 cards to each player from a shuffled 52-card deck.
// Returns { hands, rest } where rest is the remaining 32 cards.
export function dealFive(deck) {
  if (deck.length !== 52) throw new Error('dealFive expects a 52-card deck');
  const hands = [[], [], [], []];
  for (let i = 0; i < 20; i++) hands[i % NUM_PLAYERS].push(deck[i]);
  return { hands, rest: deck.slice(20) };
}

// Sort a Hokm hand for display, exactly like the reference video: suit
// groups in the fixed order hearts, spades, diamonds, clubs (alternating
// red/black so same-colour suits never touch), ascending rank inside each
// group. Trump is NOT pulled first — in the video trump is spades and the
// spades group still sits second. The deal itself stays fully random;
// this only orders what the player sees.
export function sortHokmHand(hand) {
  const suitOrder = ['H', 'S', 'D', 'C'];
  return [...hand].sort((a, b) => {
    const sa = suitOrder.indexOf(a.suit);
    const sb = suitOrder.indexOf(b.suit);
    if (sa !== sb) return sa - sb;
    return a.rank - b.rank;
  });
}

// Deal the remaining 32 cards (8 to each player), continuing the same
// round-robin order. Mutates the hands arrays, like dealFive builds them.
export function dealRest(hands, rest) {
  if (rest.length !== 32) throw new Error('dealRest expects 32 cards');
  for (let i = 0; i < 32; i++) hands[i % NUM_PLAYERS].push(rest[i]);
  return hands;
}

// The ruler (حاکم) is the player who receives the first Ace in deal order
// (cards are dealt round-robin: deck index i goes to player i % 4). The
// trial deal runs through the whole shuffled deck until an ace appears —
// the first 20 cards often hold no ace at all, so only scanning them is
// wrong. A full 52-card deck always contains an ace.
export function rulerFromDeal(deck) {
  for (let i = 0; i < deck.length; i++) {
    if (deck[i].rank === 14) return i % NUM_PLAYERS;
  }
  throw new Error('rulerFromDeal: no ace in the deck (impossible with a full deck)');
}

export function teamTricksOf(tricksWon) {
  return [tricksWon[0] + tricksWon[2], tricksWon[1] + tricksWon[3]];
}

// ---------------------------------------------------------------------------
// Game state machine (one round at a time; the caller loops rounds for a
// match). Phases: 'trumpPick' -> 'playing' -> 'roundDone' | 'matchDone'
// ---------------------------------------------------------------------------
export class HokmGame {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.matchPoints = [0, 0];
    this.roundNumber = 0;
    this.ruler = null; // set by the first-ace deal of round 1, then rotates
    this.resetRoundState();
  }

  resetRoundState() {
    this.phase = 'idle';
    this.hands = [[], [], [], []];
    this.trump = null;
    this.currentTrick = []; // [{ player, card }]
    this.trickLeader = null;
    this.tricks = []; // completed tricks: [{ winner, cards }]
    this.tricksWon = [0, 0, 0, 0];
    this.roundResult = null;
  }

  startRound() {
    this.resetRoundState();
    this.roundNumber += 1;
    const deck = shuffleDeck(createDeck(), this.rng);
    const { hands, rest } = dealFive(deck);
    this.hands = hands;
    this.restCards = rest;
    // Only the first round's ruler comes from the first ace; later rounds
    // keep the ruler set by finishRound (stay on win, pass on loss).
    if (this.ruler === null) this.ruler = rulerFromDeal(deck);
    this.phase = 'trumpPick';
  }

  // -- trump pick -----------------------------------------------------------
  chooseTrump(player, suit) {
    if (this.phase !== 'trumpPick') throw new Error('not in trump pick phase');
    if (player !== this.ruler) throw new Error('only the ruler picks the trump');
    if (!SUITS.includes(suit)) throw new Error(`invalid trump suit ${suit}`);
    this.trump = suit;
    dealRest(this.hands, this.restCards);
    this.restCards = null;
    this.phase = 'playing';
    this.trickLeader = this.ruler;
    this.currentTrick = [];
  }

  // -- trick play -----------------------------------------------------------
  currentPlayer() {
    if (this.phase !== 'playing') return null;
    if (this.currentTrick.length === 0) return this.trickLeader;
    const last = this.currentTrick[this.currentTrick.length - 1].player;
    return (last + 1) % NUM_PLAYERS;
  }

  ledSuit() {
    return this.currentTrick.length === 0 ? null : this.currentTrick[0].card.suit;
  }

  legalPlaysFor(player) {
    if (this.phase !== 'playing') return [];
    return legalPlays(this.hands[player], this.ledSuit());
  }

  playCard(player, card) {
    if (this.phase !== 'playing') throw new Error('not in playing phase');
    if (player !== this.currentPlayer()) {
      throw new Error(`not player ${player}'s turn to play`);
    }
    if (!isLegalPlay(card, this.hands[player], this.ledSuit())) {
      throw new Error(`illegal play ${cardId(card)} by player ${player}`);
    }
    const idx = this.hands[player].findIndex((c) => cardsEqual(c, card));
    this.hands[player].splice(idx, 1);
    this.currentTrick.push({ player, card });
    if (this.currentTrick.length === NUM_PLAYERS) {
      const winner = trickWinner(this.currentTrick, this.trump);
      const cards = this.currentTrick.map((p) => p.card);
      this.tricks.push({ winner, cards, leader: this.trickLeader });
      this.tricksWon[winner] += 1;
      this.currentTrick = [];
      this.trickLeader = winner;
      const teamTricks = teamTricksOf(this.tricksWon);
      if (teamTricks[0] >= ROUND_TRICKS || teamTricks[1] >= ROUND_TRICKS) {
        this.finishRound(teamTricks);
      }
    }
  }

  finishRound(teamTricks) {
    const scored = scoreRound({
      tricksTeam0: teamTricks[0],
      tricksTeam1: teamTricks[1],
      rulerTeam: teamOf(this.ruler),
    });
    this.matchPoints[scored.winnerTeam] += scored.points;
    this.roundResult = {
      winnerTeam: scored.winnerTeam,
      points: scored.points,
      kot: scored.kot,
      rulerKotted: scored.rulerKotted,
      tricksTeam0: teamTricks[0],
      tricksTeam1: teamTricks[1],
      ruler: this.ruler,
      trump: this.trump,
      tricksWon: [...this.tricksWon],
    };
    // The ruler keeps the seat while their team wins the round; on a loss
    // the ruler passes to the next player in play order.
    if (teamOf(this.ruler) !== scored.winnerTeam) {
      this.ruler = (this.ruler + 1) % NUM_PLAYERS;
    }
    const winner =
      this.matchPoints[0] >= MATCH_TARGET
        ? 0
        : this.matchPoints[1] >= MATCH_TARGET
          ? 1
          : null;
    this.phase = winner === null ? 'roundDone' : 'matchDone';
    this.matchWinnerTeam = winner;
  }

  snapshot() {
    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      ruler: this.ruler,
      trump: this.trump,
      hands: this.hands.map((h) => [...h]),
      currentTrick: this.currentTrick.map((p) => ({ ...p })),
      trickLeader: this.trickLeader,
      tricksWon: [...this.tricksWon],
      teamTricks: teamTricksOf(this.tricksWon),
      tricksPlayed: this.tricks.length,
      matchPoints: [...this.matchPoints],
      roundResult: this.roundResult ? { ...this.roundResult } : null,
      matchWinnerTeam: this.matchWinnerTeam ?? null,
    };
  }
}
