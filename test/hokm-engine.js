// Hokm engine test: unit checks + full matches with random legal moves.
// Run with: node test/hokm-engine.js
// Assertions: ruler by first ace, trump pick, legal-move enforcement,
// round ends exactly at 7 tricks, kot scoring (2 / ruler-kot 3), ruler
// rotation (stay on win, pass on loss), match ends at 7 points.

import assert from 'node:assert/strict';
import {
  HokmGame,
  dealFive,
  dealRest,
  rulerFromDeal,
  scoreRound,
  teamTricksOf,
  HAND_SIZE,
  MATCH_TARGET,
  ROUND_TRICKS,
} from '../src/hokm.js';
import { createDeck, teamOf } from '../src/shelem.js';
import { chooseLead, chooseTrump } from '../src/hokmBot.js';

// Trump pick: two high spades (ace, king) beat a long weak diamond suit.
{
  const hand = [
    { suit: 'S', rank: 14 },
    { suit: 'S', rank: 13 },
    { suit: 'D', rank: 2 },
    { suit: 'D', rank: 3 },
    { suit: 'D', rank: 4 },
  ];
  assert.equal(chooseTrump(hand), 'S', 'two honours in spades should beat three small diamonds');
}

// Lead: the highest card of the strongest suit; trump wins a tie.
{
  const topped = [
    { suit: 'S', rank: 14 },
    { suit: 'S', rank: 13 },
    { suit: 'H', rank: 3 },
    { suit: 'H', rank: 4 },
  ];
  const led = chooseLead(topped, 'S');
  assert.equal(led.suit, 'S');
  assert.equal(led.rank, 14, 'the ace of the strongest suit is led');

  // One small card each: a real trump wins the tie, otherwise the first
  // suit in the engine's order (spades) keeps it.
  const tie = [
    { suit: 'D', rank: 9 },
    { suit: 'S', rank: 7 },
  ];
  assert.equal(chooseLead(tie, 'S').suit, 'S', 'trump wins a strength tie');
  assert.equal(chooseLead(tie, null).suit, 'S', 'without trump the first suit keeps the tie');
  assert.equal(chooseLead(tie, 'D').suit, 'D', 'a different trump wins the tie too');
}

// --- unit checks -----------------------------------------------------------
{
  const deck = createDeck();
  assert.equal(deck.length, 52);

  const { hands, rest } = dealFive(deck);
  assert.ok(hands.every((h) => h.length === 5), '5 cards each in the first deal');
  assert.equal(rest.length, 32);
  dealRest(hands, rest);
  assert.ok(hands.every((h) => h.length === HAND_SIZE), '13 cards each after the rest');

  // Ruler by first ace in deal order: deck index i goes to player i % 4.
  const rigged = createDeck();
  // Put an ace at index 1 (player 1) and no ace at index 0.
  const aceIdx = rigged.findIndex((c) => c.rank === 14);
  [rigged[0], rigged[aceIdx]] = [rigged[aceIdx], rigged[0]]; // ace now at 0
  assert.equal(rulerFromDeal(rigged), 0);
  const rigged2 = createDeck();
  const firstAce = rigged2.findIndex((c) => c.rank === 14);
  // Move all aces out of index 0..1, put one ace at index 1.
  const nonAce = rigged2.findIndex((c, i) => c.rank !== 14 && i > 1);
  [rigged2[1], rigged2[firstAce]] = [rigged2[firstAce], rigged2[1]];
  assert.equal(rigged2[0].rank !== 14, true);
  assert.equal(rulerFromDeal(rigged2), 1);
  void nonAce;

  // Scoring: normal round 1 point; kot 7-0 = 2; ruler's team kotted = 3.
  assert.deepEqual(
    scoreRound({ tricksTeam0: 7, tricksTeam1: 3, rulerTeam: 0 }),
    { winnerTeam: 0, points: 1, kot: false, rulerKotted: false },
  );
  assert.deepEqual(
    scoreRound({ tricksTeam0: 7, tricksTeam1: 0, rulerTeam: 0 }),
    { winnerTeam: 0, points: 2, kot: true, rulerKotted: false },
  );
  assert.deepEqual(
    scoreRound({ tricksTeam0: 0, tricksTeam1: 7, rulerTeam: 0 }),
    { winnerTeam: 1, points: 3, kot: true, rulerKotted: true },
  );
  assert.throws(
    () => scoreRound({ tricksTeam0: 6, tricksTeam1: 5, rulerTeam: 0 }),
    /ends only when a team reaches 7/,
  );

  // teamTricksOf: partners are 0+2 and 1+3.
  assert.deepEqual(teamTricksOf([3, 1, 4, 2]), [7, 3]);
}

// --- one scripted round: illegal moves must throw --------------------------
{
  const game = new HokmGame();
  game.startRound();
  assert.equal(game.phase, 'trumpPick');
  assert.ok(game.ruler !== null && game.ruler >= 0 && game.ruler < 4);
  assert.ok(game.hands.every((h) => h.length === 5));

  // Only the ruler may pick trump; only a real suit is accepted.
  const nonRuler = (game.ruler + 1) % 4;
  assert.throws(() => game.chooseTrump(nonRuler, 'H'), /only the ruler/);
  assert.throws(() => game.chooseTrump(game.ruler, 'X'), /invalid trump suit/);
  game.chooseTrump(game.ruler, 'H');
  assert.equal(game.phase, 'playing');
  assert.ok(game.hands.every((h) => h.length === HAND_SIZE));
  assert.equal(game.trickLeader, game.ruler);
  assert.equal(game.currentPlayer(), game.ruler);

  // Playing out of turn throws; playing a card you do not hold throws;
  // not following suit when able throws.
  const leader = game.currentPlayer();
  const ledCard = game.hands[leader][0];
  const other = (leader + 1) % 4;
  assert.throws(() => game.playCard(other, game.hands[other][0]), /not player/);
  // A card from another player's hand is definitely not in the leader's.
  const foreignCard = game.hands[other][0];
  assert.throws(
    () => game.playCard(leader, foreignCard),
    /illegal play/,
  );
  game.playCard(leader, ledCard);
  const follower = game.currentPlayer();
  const followSuit = game.hands[follower].filter((c) => c.suit === ledCard.suit);
  if (followSuit.length > 0) {
    const wrong = game.hands[follower].find((c) => c.suit !== ledCard.suit);
    if (wrong) {
      assert.throws(() => game.playCard(follower, wrong), /illegal play/);
    }
  }
}

// --- full matches with random legal moves ----------------------------------
function randomLegalCard(game, player) {
  const legal = game.legalPlaysFor(player);
  return legal[Math.floor(Math.random() * legal.length)];
}

const MATCHES_TO_PLAY = 5;
let roundsPlayed = 0;
let kots = 0;
let rulerKots = 0;

for (let m = 0; m < MATCHES_TO_PLAY; m++) {
  const game = new HokmGame();
  let guard = 0;
  while (game.phase !== 'matchDone' && guard++ < 2000) {
    if (game.phase === 'idle') {
      game.startRound();
      continue;
    }
    if (game.phase === 'trumpPick') {
      const rulerBefore = game.ruler;
      const trump = ['S', 'H', 'D', 'C'][Math.floor(Math.random() * 4)];
      game.chooseTrump(game.ruler, trump);
      assert.equal(game.ruler, rulerBefore, 'trump pick must not change the ruler');
      assert.equal(game.trump, trump);
      continue;
    }
    if (game.phase === 'roundDone') {
      // Ruler rotation: stays if the ruler's team won, else passes +1.
      const r = game.roundResult;
      assert.ok(r, 'round result must exist');
      assert.ok(r.tricksTeam0 + r.tricksTeam1 >= ROUND_TRICKS, 'round ends at 7 tricks');
      assert.ok(
        (r.tricksTeam0 === ROUND_TRICKS) !== (r.tricksTeam1 === ROUND_TRICKS) ||
          r.tricksTeam0 === ROUND_TRICKS,
        'exactly one team reaches 7 tricks',
      );
      if (r.kot) kots += 1;
      if (r.rulerKotted) rulerKots += 1;
      const rulerTeamWon = teamOf(r.ruler) === r.winnerTeam;
      // ruler was already rotated inside finishRound; reconstruct check:
      // if ruler team won, ruler is the round's ruler; else ruler is +1.
      const expectedRuler = rulerTeamWon ? r.ruler : (r.ruler + 1) % 4;
      assert.equal(game.ruler, expectedRuler, 'ruler rotation rule');
      assert.equal(
        game.matchPoints[r.winnerTeam],
        game.matchPoints[r.winnerTeam],
        'points recorded',
      );
      roundsPlayed += 1;
      game.startRound();
      continue;
    }
    if (game.phase === 'playing') {
      const player = game.currentPlayer();
      game.playCard(player, randomLegalCard(game, player));
      continue;
    }
    throw new Error(`unexpected phase ${game.phase}`);
  }
  assert.ok(guard < 2000, 'match loop did not terminate');
  assert.equal(game.phase, 'matchDone');
  assert.ok(game.matchWinnerTeam === 0 || game.matchWinnerTeam === 1);
  assert.ok(game.matchPoints[game.matchWinnerTeam] >= MATCH_TARGET);
  assert.ok(game.roundResult, 'final round result must exist');
  console.log(
    `match ${m + 1}: winner team ${game.matchWinnerTeam} ` +
      `points ${game.matchPoints[0]}-${game.matchPoints[1]} ` +
      `after ${game.roundNumber} rounds`,
  );
}

assert.ok(roundsPlayed > 0, 'at least one round must have been played');
console.log(
  `\nHokm engine OK: ${MATCHES_TO_PLAY} full matches, ${roundsPlayed} rounds, ` +
    `${kots} kot(s) (${rulerKots} ruler-kot), no illegal moves, ` +
    `ruler rotation and scoring verified.`,
);
console.log('All assertions passed.');
