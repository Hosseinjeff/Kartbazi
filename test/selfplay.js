// Self-play test: 4 bots play full Shelem hands end-to-end.
// Run with: node test/selfplay.js   (or: npm test)
// Assertions: no illegal move ever occurs (the engine throws on one),
// every hand's team points add up to exactly 165, every hand plays
// exactly 12 tricks, and match scoring follows the bid rules.

import assert from 'node:assert/strict';
import {
  HAND_TOTAL,
  ShelemGame,
  cardPoints,
  createDeck,
  dealHands,
  scoreHand,
  teamOf,
  trickWinner,
} from '../src/shelem.js';
import { botMove, chooseBid, chooseDiscard, choosePlay } from '../src/bot.js';

// --- unit checks -----------------------------------------------------------
{
  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((c) => `${c.rank}${c.suit}`)).size, 52);

  const { hands, kitty } = dealHands(deck);
  assert.equal(hands.length, 4);
  assert.ok(hands.every((h) => h.length === 12));
  assert.equal(kitty.length, 4);

  // Card points: A=10, 10=10, 5=5, everything else 0.
  assert.equal(cardPoints({ suit: 'S', rank: 14 }), 10);
  assert.equal(cardPoints({ suit: 'H', rank: 10 }), 10);
  assert.equal(cardPoints({ suit: 'D', rank: 5 }), 5);
  assert.equal(cardPoints({ suit: 'C', rank: 13 }), 0);

  // Trick winner: trump beats the led suit; highest led card wins otherwise.
  assert.equal(
    trickWinner(
      [
        { player: 0, card: { suit: 'S', rank: 14 } },
        { player: 1, card: { suit: 'S', rank: 13 } },
        { player: 2, card: { suit: 'H', rank: 14 } },
        { player: 3, card: { suit: 'S', rank: 10 } },
      ],
      'H',
    ),
    2,
  );
  assert.equal(
    trickWinner(
      [
        { player: 0, card: { suit: 'S', rank: 10 } },
        { player: 1, card: { suit: 'S', rank: 14 } },
      ],
      'D',
    ),
    1,
  );

  // scoreHand must total 165: use a whole real deck, split into 12 tricks
  // of 4 cards plus 4 discarded cards, so all 100 card-points are present.
  const fullDeck = createDeck();
  const realTricks = [];
  for (let i = 0; i < 12; i++) {
    realTricks.push({ winner: i % 4, cards: fullDeck.slice(i * 4, i * 4 + 4) });
  }
  const scored = scoreHand({
    tricks: realTricks,
    discardedCards: fullDeck.slice(48, 52),
    bidderTeam: 0,
  });
  assert.equal(scored.team0 + scored.team1, HAND_TOTAL);
}

// --- full self-play --------------------------------------------------------
const HANDS_TO_PLAY = 3;
const game = new ShelemGame();
let handsPlayed = 0;
let redeals = 0;
let totalBids = 0;

while (handsPlayed < HANDS_TO_PLAY) {
  game.startHand();
  const handNo = game.handNumber;

  // Bidding.
  let guard = 0;
  while (game.phase === 'bidding' && guard++ < 100) {
    const player = game.currentBidder();
    const move = botMove(game, player);
    assert.equal(move.type, 'bid');
    if (move.amount !== null) {
      assert.ok(game.legalBidAmounts(player).includes(move.amount), 'bot bid must be legal');
      totalBids += 1;
    }
    game.bid(player, move.amount);
  }
  assert.ok(guard < 100, 'bidding loop did not terminate');

  if (game.phase === 'redeal') {
    redeals += 1; // everybody passed: redeal (legal, just uncommon)
    assert.ok(redeals < 50, 'too many redeals in a row');
    continue;
  }
  assert.equal(game.phase, 'kitty');
  assert.ok(game.bidder !== null && game.bidAmount >= 100 && game.bidAmount <= 165);
  assert.ok(game.bidAmount % 5 === 0, 'bids move in steps of 5');

  // Kitty + discard.
  const bidder = game.bidder;
  game.takeKitty(bidder);
  assert.equal(game.hands[bidder].length, 16);
  const discardMove = botMove(game, bidder);
  assert.equal(discardMove.type, 'discard');
  assert.equal(discardMove.cards.length, 4);
  game.discard(bidder, discardMove.cards);
  assert.equal(game.hands[bidder].length, 12);
  assert.equal(game.phase, 'playing');

  // All 12 tricks.
  guard = 0;
  while (game.phase === 'playing' && guard++ < 100) {
    const player = game.currentPlayer();
    const move = botMove(game, player);
    assert.equal(move.type, 'play');
    const legal = game.legalPlaysFor(player);
    assert.ok(
      legal.some((c) => c.suit === move.card.suit && c.rank === move.card.rank),
      'bot play must be legal',
    );
    game.playCard(player, move.card);
  }
  assert.ok(guard < 100, 'play loop did not terminate');
  assert.ok(game.phase === 'handDone' || game.phase === 'matchDone');

  // Hand accounting.
  const result = game.handResult;
  assert.ok(result, 'hand result must exist');
  assert.equal(result.handPoints.team0 + result.handPoints.team1, HAND_TOTAL,
    `hand ${handNo}: team points must add to 165`);
  assert.equal(game.tricks.length, 12, `hand ${handNo}: exactly 12 tricks`);
  assert.equal(game.tricksWon.reduce((a, b) => a + b, 0), 12);
  assert.equal(game.hands.flat().length, 0, 'all cards must be played');
  assert.ok(game.trump !== null, 'trump must be set by the first lead');
  // Match-score rule: bidder made the bid -> +bid; failed -> -bid.
  const bidderTeam = teamOf(bidder);
  const bidderPoints = bidderTeam === 0 ? result.handPoints.team0 : result.handPoints.team1;
  assert.equal(result.made, bidderPoints >= result.bid);
  assert.equal(result.bidderPoints, bidderPoints);

  handsPlayed += 1;
  console.log(
    `hand ${handNo}: bidder=player ${bidder} (team ${bidderTeam}) bid=${result.bid} ` +
    `took=${bidderPoints} ${result.made ? 'made it' : 'FAILED'} | ` +
    `points team0=${result.handPoints.team0} team1=${result.handPoints.team1} | ` +
    `match team0=${game.matchScores[0]} team1=${game.matchScores[1]}`,
  );
}

assert.equal(handsPlayed, HANDS_TO_PLAY);
console.log(`\nSelf-play OK: ${handsPlayed} full hands, ${redeals} redeal(s), ${totalBids} bids, ` +
  `no illegal moves, every hand totalled ${HAND_TOTAL} points.`);
console.log(`Match score after ${handsPlayed} hands: team 0 = ${game.matchScores[0]}, team 1 = ${game.matchScores[1]} (target 115).`);

// Bot helpers never crash on a random hand (smoke check).
{
  const { hands } = dealHands(createDeck());
  const bidChoice = chooseBid(hands[0], null, [100, 105, 110]);
  assert.ok(bidChoice === null || [100, 105, 110].includes(bidChoice));
  const d = chooseDiscard([...hands[0], ...hands[1].slice(0, 4)]);
  assert.equal(d.length, 4);
  const legal = hands[0];
  const card = choosePlay({ hand: hands[0], legal, trickPlays: [], trump: null, player: 0 });
  assert.ok(legal.includes(card));
}

// Partner winning and the bot is last to play: it feeds its highest-point
// card (ten here), not the lowest one. Partner is player 2, bot is player 0.
{
  const trickPlays = [
    { player: 1, card: { suit: 'H', rank: 3 } },
    { player: 2, card: { suit: 'H', rank: 14 } }, // partner's ace wins
    { player: 3, card: { suit: 'H', rank: 4 } },
  ];
  const botCards = [
    { suit: 'H', rank: 2 },
    { suit: 'H', rank: 10 },
    { suit: 'H', rank: 5 },
  ];
  const pick = choosePlay({ hand: botCards, legal: botCards, trickPlays, trump: 'S', player: 0 });
  assert.equal(pick.rank, 10, 'last to play should feed the ten, not the two');
}

// Partner-aware bidding: a partner who passed lowers our target, and a
// partner already holding the highest bid is never outbid. Every answer is
// either a pass or a legal bid between 100 and 165.
{
  const legal = [100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150, 155, 160, 165];
  const { hands } = dealHands(createDeck());
  for (const hand of hands) {
    const plain = chooseBid(hand, null, legal, {});
    const afterPartnerPass = chooseBid(hand, null, legal, { partnerPassed: true });
    assert.ok(
      afterPartnerPass === null || plain === null || afterPartnerPass <= plain,
      'a partner pass never raises our bid',
    );
    assert.equal(chooseBid(hand, 100, legal, { partnerIsHighest: true }), null, 'never outbid the partner');
    for (const amount of [plain, afterPartnerPass]) {
      assert.ok(amount === null || (legal.includes(amount) && amount >= 100 && amount <= 165));
    }
  }
}

// Easy bots (a random choice among the legal options) still never make an
// illegal bid, discard or play: one full hand with every seat on 'easy'.
{
  let played = 0;
  let tries = 0;
  while (played === 0 && tries++ < 40) {
    const easyGame = new ShelemGame();
    easyGame.startHand();
    let guard = 0;
    while (easyGame.phase === 'bidding' && guard++ < 100) {
      const player = easyGame.currentBidder();
      const move = botMove(easyGame, player, 'easy');
      assert.equal(move.type, 'bid');
      if (move.amount !== null) {
        assert.ok(
          easyGame.legalBidAmounts(player).includes(move.amount),
          'easy bot bid must be legal',
        );
      }
      easyGame.bid(player, move.amount);
    }
    assert.ok(guard < 100, 'easy bidding loop did not terminate');
    if (easyGame.phase === 'redeal') continue; // everybody passed: redeal

    const bidder = easyGame.bidder;
    easyGame.takeKitty(bidder);
    const discardMove = botMove(easyGame, bidder, 'easy');
    assert.equal(discardMove.type, 'discard');
    assert.equal(discardMove.cards.length, 4);
    easyGame.discard(bidder, discardMove.cards);

    guard = 0;
    while (easyGame.phase === 'playing' && guard++ < 100) {
      const player = easyGame.currentPlayer();
      const move = botMove(easyGame, player, 'easy');
      assert.equal(move.type, 'play');
      const legal = easyGame.legalPlaysFor(player);
      assert.ok(
        legal.some((c) => c.suit === move.card.suit && c.rank === move.card.rank),
        'easy bot play must be legal',
      );
      easyGame.playCard(player, move.card);
    }
    assert.ok(guard < 100, 'easy play loop did not terminate');
    assert.ok(easyGame.phase === 'handDone' || easyGame.phase === 'matchDone');
    const easyResult = easyGame.handResult;
    assert.ok(easyResult, 'easy hand result must exist');
    assert.equal(easyResult.handPoints.team0 + easyResult.handPoints.team1, HAND_TOTAL);
    played += 1;
  }
  assert.equal(played, 1, 'an easy-level hand must complete');
}

console.log('All assertions passed.');
