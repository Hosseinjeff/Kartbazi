// Hokm self-play test: 4 bots play full matches end-to-end.
// Run with: node test/hokm-selfplay.js   (or: npm test)
// Assertions: no illegal move ever occurs (the engine throws on one),
// every round ends exactly at 7 tricks for one team, match points add up
// from the round results, the match ends when a team reaches 7 points,
// and the trump the bot picks is always one of the four suits.

import assert from 'node:assert/strict';
import { HokmGame, MATCH_TARGET, ROUND_TRICKS } from '../src/hokm.js';
import { teamOf } from '../src/shelem.js';
import { chooseTrump, hokmBotMove, suitStrength } from '../src/hokmBot.js';

// --- unit checks -----------------------------------------------------------
{
  // Trump choice: a hand with 4 spades including the ace must pick spades.
  const hand = [
    { suit: 'S', rank: 14 },
    { suit: 'S', rank: 13 },
    { suit: 'S', rank: 12 },
    { suit: 'S', rank: 5 },
    { suit: 'H', rank: 14 },
  ];
  assert.equal(chooseTrump(hand), 'S');
  assert.ok(suitStrength(hand, 'S') > suitStrength(hand, 'H'));

  // Trump choice never returns an invalid suit, even for a flat hand.
  const flat = [
    { suit: 'S', rank: 2 },
    { suit: 'H', rank: 3 },
    { suit: 'D', rank: 4 },
    { suit: 'C', rank: 5 },
    { suit: 'S', rank: 6 },
  ];
  assert.ok(['S', 'H', 'D', 'C'].includes(chooseTrump(flat)));
}

// --- full matches with the real bot ----------------------------------------
// Play whole matches until at least ROUNDS_TO_PLAY rounds have been played:
// a match ends at 7 points and a round awards 1 to 3, so the target is
// reached well inside MAX_MATCHES.
const ROUNDS_TO_PLAY = 200;
const MAX_MATCHES = 400;
let matchesPlayed = 0;
let roundsPlayed = 0;
let kots = 0;
let rulerKots = 0;
let pointsAwarded = 0;

for (let m = 0; m < MAX_MATCHES && roundsPlayed < ROUNDS_TO_PLAY; m++) {
  matchesPlayed += 1;
  const game = new HokmGame();
  game.startRound();
  let guard = 0;
  let matchPointsAwarded = 0;
  const recordRound = () => {
    const r = game.roundResult;
    assert.ok(r, 'round result must exist');
    assert.ok(r.tricksTeam0 === ROUND_TRICKS || r.tricksTeam1 === ROUND_TRICKS);
    assert.ok(r.tricksTeam0 + r.tricksTeam1 >= ROUND_TRICKS);
    assert.ok(r.tricksTeam0 + r.tricksTeam1 <= 13, 'at most 13 tricks per round');
    assert.ok([1, 2, 3].includes(r.points), 'round awards 1, 2 or 3 points');
    if (r.kot) kots += 1;
    if (r.rulerKotted) rulerKots += 1;
    pointsAwarded += r.points;
    matchPointsAwarded += r.points;
    roundsPlayed += 1;
  };
  while (game.phase !== 'matchDone' && guard++ < 2000) {
    if (game.phase === 'trumpPick') {
      const ruler = game.ruler;
      const move = hokmBotMove(game, ruler);
      assert.equal(move.type, 'trump');
      assert.ok(['S', 'H', 'D', 'C'].includes(move.suit), 'bot trump must be a real suit');
      game.chooseTrump(ruler, move.suit);
      assert.equal(game.phase, 'playing');
      assert.ok(game.hands.every((h) => h.length === 13), '13 cards each after trump pick');
      continue;
    }
    if (game.phase === 'roundDone') {
      recordRound();
      game.startRound();
      continue;
    }
    if (game.phase === 'playing') {
      const player = game.currentPlayer();
      const move = hokmBotMove(game, player);
      assert.equal(move.type, 'play');
      const legal = game.legalPlaysFor(player);
      assert.ok(
        legal.some((c) => c.suit === move.card.suit && c.rank === move.card.rank),
        'bot play must be legal',
      );
      game.playCard(player, move.card);
      continue;
    }
    throw new Error(`unexpected phase ${game.phase}`);
  }
  assert.ok(guard < 2000, 'match loop did not terminate');
  assert.equal(game.phase, 'matchDone');
  recordRound(); // the final round ends the match and is not seen by the loop
  assert.ok(game.matchWinnerTeam === 0 || game.matchWinnerTeam === 1);
  assert.ok(game.matchPoints[game.matchWinnerTeam] >= MATCH_TARGET);
  assert.ok(
    game.matchPoints[0] + game.matchPoints[1] === matchPointsAwarded,
    'match points must equal the sum of round points',
  );
  // The losing team must be below the target.
  assert.ok(game.matchPoints[1 - game.matchWinnerTeam] < MATCH_TARGET);
  console.log(
    `match ${m + 1}: winner team ${game.matchWinnerTeam} ` +
      `points ${game.matchPoints[0]}-${game.matchPoints[1]} ` +
      `after ${game.roundNumber} rounds`,
  );
}

assert.ok(
  roundsPlayed >= ROUNDS_TO_PLAY,
  `expected at least ${ROUNDS_TO_PLAY} rounds, played ${roundsPlayed}`,
);
console.log(
  `\nHokm self-play OK: ${matchesPlayed} full matches, ${roundsPlayed} rounds, ` +
    `${kots} kot(s) (${rulerKots} ruler-kot), ${pointsAwarded} points awarded, ` +
    `no illegal moves, match ends at ${MATCH_TARGET} points.`,
);
console.log('All assertions passed.');
