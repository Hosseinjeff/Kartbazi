// Shelem (شلم) rules engine — dependency-free ES module.
// Usable both in Node and in the browser. All functions are pure except
// the ShelemGame class, which is a thin state machine built on them.
// All user-facing (Persian) strings live in the UI, never here.
//
// Scoring note (why the hand totals 165):
//   card points: Ace = 10, ten = 10, five = 5  -> 25 per suit * 4 = 100
//   trick points: each trick = 5 points        -> 12 tricks * 5 = 60
//   ground: counts as one extra trick         -> 1 * 5 = 5
//   total = 100 + 60 + 5 = 165 per hand.
// The 4 discarded (ground) cards' card-points also go to the bidder's
// team, so the 100 card points are split between played cards and discards.

export const SUITS = ['S', 'H', 'D', 'C']; // spades, hearts, diamonds, clubs
export const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // 11=J 12=Q 13=K 14=A
export const MIN_BID = 100;
export const MAX_BID = 165; // Shelem
export const BID_STEP = 5;
export const HAND_TOTAL = 165;
export const TRICK_POINTS = 5;
export const MATCH_TARGET = 115;
export const NUM_PLAYERS = 4;
export const HAND_SIZE = 12;
export const KITTY_SIZE = 4;

export function cardId(card) {
  return `${card.rank}${card.suit}`;
}

export function cardsEqual(a, b) {
  return a.suit === b.suit && a.rank === b.rank;
}

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push({ suit, rank });
  }
  return deck;
}

// Fisher-Yates shuffle; returns a new array, does not mutate the input.
export function shuffleDeck(deck, rng = Math.random) {
  const out = [...deck];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Deal a shuffled 52-card deck: 12 cards to each of 4 players + 4 kitty.
export function dealHands(deck) {
  if (deck.length !== 52) throw new Error('dealHands expects a 52-card deck');
  const hands = [[], [], [], []];
  for (let i = 0; i < 48; i++) hands[i % 4].push(deck[i]);
  const kitty = deck.slice(48, 52);
  return { hands, kitty };
}

export function cardPoints(card) {
  if (card.rank === 14 || card.rank === 10) return 10;
  if (card.rank === 5) return 5;
  return 0;
}

export function cardsPoints(cards) {
  return cards.reduce((sum, c) => sum + cardPoints(c), 0);
}

export function teamOf(player) {
  return player % 2; // players 0 & 2 = team 0, players 1 & 3 = team 1
}

export function partnerOf(player) {
  return (player + 2) % 4;
}

// Sort a hand for display: by suit, then rank descending.
export function sortHand(hand, trump = null) {
  const suitOrder = trump
    ? [trump, ...SUITS.filter((s) => s !== trump)]
    : SUITS;
  return [...hand].sort((a, b) => {
    const sa = suitOrder.indexOf(a.suit);
    const sb = suitOrder.indexOf(b.suit);
    if (sa !== sb) return sa - sb;
    return b.rank - a.rank;
  });
}

// Cards a player may legally play. ledSuit is null when leading a trick.
export function legalPlays(hand, ledSuit) {
  if (!ledSuit) return [...hand];
  const follow = hand.filter((c) => c.suit === ledSuit);
  return follow.length > 0 ? follow : [...hand];
}

export function isLegalPlay(card, hand, ledSuit) {
  if (!hand.some((c) => cardsEqual(c, card))) return false;
  return legalPlays(hand, ledSuit).some((c) => cardsEqual(c, card));
}

// plays: [{ player, card }] in the order played. Returns winning player index.
export function trickWinner(plays, trump) {
  if (plays.length === 0) throw new Error('trickWinner: empty trick');
  const ledSuit = plays[0].card.suit;
  let best = plays[0];
  for (const play of plays.slice(1)) {
    const b = best.card;
    const c = play.card;
    const cIsTrump = trump !== null && c.suit === trump;
    const bIsTrump = trump !== null && b.suit === trump;
    if (cIsTrump && !bIsTrump) best = play;
    else if (cIsTrump === bIsTrump) {
      if (c.suit === b.suit && c.rank > b.rank) best = play;
      // A non-trump card of a different suit than the leader's can never win.
    }
  }
  // If no trump was played, only cards of the led suit can win; the loop
  // above only promotes a card when it shares the current best suit, and
  // the first card is of the led suit, so this is correct.
  void ledSuit;
  return best.player;
}

export function trickPoints(plays) {
  return TRICK_POINTS + cardsPoints(plays.map((p) => p.card));
}

// Validate a discard of exactly 4 cards taken from a 16-card hand.
export function validateDiscard(hand, discard) {
  if (!Array.isArray(discard) || discard.length !== 4) {
    return { ok: false, reason: 'discard must be exactly 4 cards' };
  }
  if (hand.length !== 16) {
    return { ok: false, reason: 'discard requires a 16-card hand (12 + kitty)' };
  }
  const remaining = [...hand];
  for (const card of discard) {
    const i = remaining.findIndex((c) => cardsEqual(c, card));
    if (i === -1) return { ok: false, reason: 'discarded card is not in hand' };
    remaining.splice(i, 1);
  }
  if (new Set(discard.map(cardId)).size !== 4) {
    return { ok: false, reason: 'discarded cards must be distinct' };
  }
  return { ok: true, reason: null };
}

// Score a finished hand. tricks: [{ winner, cards }] (12 tricks).
// discardedCards: the 4 ground cards; their points + one ground trick
// (5 points) go to the bidder's team. Returns { team0, team1 } summing to 165.
export function scoreHand({ tricks, discardedCards, bidderTeam }) {
  const points = [0, 0];
  for (const trick of tricks) {
    points[teamOf(trick.winner)] += TRICK_POINTS + cardsPoints(trick.cards);
  }
  points[bidderTeam] += cardsPoints(discardedCards) + TRICK_POINTS;
  return { team0: points[0], team1: points[1] };
}

// Bidding helpers. currentBid is null before the first bid.
export function nextBidOptions(currentBid) {
  const start = currentBid === null ? MIN_BID : currentBid + BID_STEP;
  const out = [];
  for (let b = start; b <= MAX_BID; b += BID_STEP) out.push(b);
  return out;
}

export function isLegalBid(amount, currentBid) {
  return nextBidOptions(currentBid).includes(amount);
}

// Apply one hand's result to the match score.
// Bidder's team: +bid if they reached it, otherwise -bid.
// Opponents: +whatever points they actually took.
export function applyBidResult(matchScores, bidderTeam, bid, handPoints) {
  const scores = [...matchScores];
  const bidderPoints = bidderTeam === 0 ? handPoints.team0 : handPoints.team1;
  const opponentPoints = HAND_TOTAL - bidderPoints;
  const opponentTeam = 1 - bidderTeam;
  const made = bidderPoints >= bid;
  scores[bidderTeam] += made ? bid : -bid;
  scores[opponentTeam] += opponentPoints;
  return { scores, made, bidderPoints, opponentPoints };
}

export function matchWinner(scores) {
  const reached = [scores[0] >= MATCH_TARGET, scores[1] >= MATCH_TARGET];
  if (!reached[0] && !reached[1]) return null;
  if (scores[0] === scores[1]) return null;
  if (reached[0] && reached[1]) return scores[0] > scores[1] ? 0 : 1;
  return reached[0] ? 0 : 1;
}

// ---------------------------------------------------------------------------
// Game state machine (one hand at a time; the caller loops hands for a match).
// Phases: 'bidding' -> 'kitty' -> 'discard' -> 'playing' -> 'handDone'
//        ('redeal' if everybody passes; 'matchDone' when a team reaches 115)
// ---------------------------------------------------------------------------
export class ShelemGame {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng;
    this.matchScores = [0, 0];
    this.handNumber = 0;
    this.dealer = 0;
    this.resetHandState();
  }

  resetHandState() {
    this.phase = 'idle';
    this.hands = [[], [], [], []];
    this.kitty = [];
    this.currentBid = null;
    this.highestBidder = null;
    this.passed = new Set();
    this.bidTurn = 0;
    this.bidder = null;
    this.bidAmount = null;
    this.trump = null;
    this.discardedCards = [];
    this.currentTrick = []; // [{ player, card }]
    this.trickLeader = null;
    this.tricks = []; // completed tricks: [{ winner, cards }]
    this.tricksWon = [0, 0, 0, 0];
    this.handPoints = [0, 0];
    this.handResult = null;
  }

  startHand() {
    this.resetHandState();
    this.handNumber += 1;
    const deck = shuffleDeck(createDeck(), this.rng);
    const { hands, kitty } = dealHands(deck);
    this.hands = hands;
    this.kitty = kitty;
    this.phase = 'bidding';
    this.bidTurn = (this.dealer + 1) % NUM_PLAYERS;
  }

  // -- bidding -------------------------------------------------------------
  currentBidder() {
    return this.phase === 'bidding' ? this.bidTurn : null;
  }

  legalBidAmounts(player) {
    if (this.phase !== 'bidding' || player !== this.bidTurn) return [];
    return nextBidOptions(this.currentBid);
  }

  bid(player, amountOrNull) {
    if (this.phase !== 'bidding') throw new Error('not in bidding phase');
    if (player !== this.bidTurn) throw new Error('not this player\'s turn to bid');
    if (amountOrNull === null) {
      this.passed.add(player);
    } else {
      if (!isLegalBid(amountOrNull, this.currentBid)) {
        throw new Error(`illegal bid ${amountOrNull} (current bid ${this.currentBid})`);
      }
      this.currentBid = amountOrNull;
      this.highestBidder = player;
      if (amountOrNull === MAX_BID) {
        this.endBidding();
        return;
      }
    }
    const remaining = [0, 1, 2, 3].filter((p) => !this.passed.has(p));
    if (remaining.length === 0) {
      // Everybody passed: no bidder, redeal.
      this.phase = 'redeal';
      return;
    }
    if (remaining.length === 1 && this.highestBidder !== null) {
      this.endBidding();
      return;
    }
    // Advance to the next player who has not passed.
    let next = this.bidTurn;
    do {
      next = (next + 1) % NUM_PLAYERS;
    } while (this.passed.has(next));
    this.bidTurn = next;
  }

  endBidding() {
    if (this.highestBidder === null) {
      this.phase = 'redeal';
      return;
    }
    this.bidder = this.highestBidder;
    this.bidAmount = this.currentBid;
    this.phase = 'kitty';
  }

  // -- kitty / discard ------------------------------------------------------
  takeKitty(player) {
    if (this.phase !== 'kitty') throw new Error('not in kitty phase');
    if (player !== this.bidder) throw new Error('only the bidder takes the kitty');
    this.hands[player] = [...this.hands[player], ...this.kitty];
    this.kitty = [];
    this.phase = 'discard';
  }

  discard(player, cards) {
    if (this.phase !== 'discard') throw new Error('not in discard phase');
    if (player !== this.bidder) throw new Error('only the bidder discards');
    const check = validateDiscard(this.hands[player], cards);
    if (!check.ok) throw new Error(`illegal discard: ${check.reason}`);
    this.discardedCards = [...cards];
    this.hands[player] = this.hands[player].filter(
      (c) => !cards.some((d) => cardsEqual(c, d)),
    );
    this.phase = 'playing';
    this.trickLeader = this.bidder;
    this.currentTrick = [];
  }

  // -- trick play -----------------------------------------------------------
  currentPlayer() {
    if (this.phase === 'bidding') return this.bidTurn;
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
    // Remove from hand.
    const idx = this.hands[player].findIndex((c) => cardsEqual(c, card));
    this.hands[player].splice(idx, 1);
    // The bidder's first lead sets the trump suit.
    if (this.trump === null && this.tricks.length === 0 && this.currentTrick.length === 0) {
      this.trump = card.suit;
    }
    this.currentTrick.push({ player, card });
    if (this.currentTrick.length === NUM_PLAYERS) {
      const winner = trickWinner(this.currentTrick, this.trump);
      const cards = this.currentTrick.map((p) => p.card);
      this.tricks.push({ winner, cards });
      this.tricksWon[winner] += 1;
      this.handPoints[teamOf(winner)] += TRICK_POINTS + cardsPoints(cards);
      this.currentTrick = [];
      this.trickLeader = winner;
      if (this.hands.every((h) => h.length === 0)) this.finishHand();
    }
  }

  finishHand() {
    const bidderTeam = teamOf(this.bidder);
    const finalPoints = scoreHand({
      tricks: this.tricks,
      discardedCards: this.discardedCards,
      bidderTeam,
    });
    this.handPoints = [finalPoints.team0, finalPoints.team1];
    const applied = applyBidResult(this.matchScores, bidderTeam, this.bidAmount, finalPoints);
    this.matchScores = applied.scores;
    this.handResult = {
      bidder: this.bidder,
      bidderTeam,
      bid: this.bidAmount,
      made: applied.made,
      bidderPoints: applied.bidderPoints,
      opponentPoints: applied.opponentPoints,
      handPoints: finalPoints,
      tricksWon: [...this.tricksWon],
    };
    const winner = matchWinner(this.matchScores);
    this.phase = winner === null ? 'handDone' : 'matchDone';
    this.matchWinnerTeam = winner;
    // Next hand's dealer rotates.
    this.dealer = (this.dealer + 1) % NUM_PLAYERS;
  }

  snapshot() {
    return {
      phase: this.phase,
      handNumber: this.handNumber,
      dealer: this.dealer,
      hands: this.hands.map((h) => [...h]),
      kittySize: this.kitty.length,
      currentBid: this.currentBid,
      highestBidder: this.highestBidder,
      bidTurn: this.bidTurn,
      passed: [...this.passed],
      bidder: this.bidder,
      bid: this.bidAmount,
      trump: this.trump,
      discardedCards: [...this.discardedCards],
      currentTrick: this.currentTrick.map((p) => ({ ...p })),
      trickLeader: this.trickLeader,
      tricksWon: [...this.tricksWon],
      handPoints: [...this.handPoints],
      matchScores: [...this.matchScores],
      handResult: this.handResult ? { ...this.handResult } : null,
      matchWinnerTeam: this.matchWinnerTeam ?? null,
    };
  }
}
