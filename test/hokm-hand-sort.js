// Hokm hand display sort: suit groups in the video's fixed order
// (hearts, spades, diamonds, clubs — alternating colours), ascending
// rank inside each group. Trump is NOT pulled first.
import { sortHokmHand } from '../src/hokm.js';

const C = (rank, suit) => ({ rank, suit });
const id = (c) => `${c.rank}${c.suit}`;

function check(name, cond, detail = '') {
  if (!cond) {
    console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
    process.exitCode = 1;
  } else {
    console.log(`OK: ${name}`);
  }
}

// A shuffled-looking hand: mixed suits and ranks.
const hand = [
  C(13, 'C'), C(3, 'H'), C(7, 'D'), C(4, 'S'), C(5, 'H'), C(6, 'S'),
  C(11, 'S'), C(13, 'S'), C(8, 'H'), C(10, 'D'), C(11, 'D'), C(6, 'C'),
  C(12, 'C'),
];
const sorted = sortHokmHand(hand);
const got = sorted.map(id).join(' ');
check(
  'video order: hearts, spades, diamonds, clubs, ascending in each group',
  got === '3H 5H 8H 4S 6S 11S 13S 7D 10D 11D 6C 12C 13C',
  `got: ${got}`,
);
check('all 13 cards kept', sorted.length === 13);
check('input hand not mutated', hand[0].rank === 13 && hand[0].suit === 'C');

// Trump (spades here) must NOT jump to the front — the video shows the
// trump group second, in its fixed place.
const withTrump = sortHokmHand([C(2, 'S'), C(14, 'H'), C(9, 'D')]);
check(
  'trump suit stays in its fixed group (not first)',
  withTrump.map(id).join(' ') === '14H 2S 9D',
  `got: ${withTrump.map(id).join(' ')}`,
);

// Same suit sorts ascending even when given descending.
const sameSuit = sortHokmHand([C(14, 'C'), C(2, 'C'), C(9, 'C')]);
check(
  'same suit ascending',
  sameSuit.map(id).join(' ') === '2C 9C 14C',
  `got: ${sameSuit.map(id).join(' ')}`,
);

console.log('Hokm hand sort OK: video order H, S, D, C, ascending.');
