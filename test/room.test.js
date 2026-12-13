// Room test: multiplayer logic without sockets (mock transports).
// Run with: node test/room.test.js
// Assertions: censored states never leak other hands; illegal moves
// throw; two mock humans + bots finish a full Shelem hand (165 points)
// and a Hokm round; disconnect keeps the game going with a bot and the
// human rejoins with the same token and the right hand; leaving hands
// the seat to a bot; the turn timer auto-plays.

import assert from 'node:assert/strict';
import { Lobby } from '../src/lobby.js';
import { RECONNECT_WINDOW_MS, Room } from '../src/room.js';
import { cardId, matchWinner } from '../src/shelem.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUntil(fn, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    const value = fn();
    if (value) return value;
    if (Date.now() - start > timeoutMs) throw new Error(`timeout waiting for: ${label}`);
    await sleep(10);
  }
}

// A mock human: records every state; optionally auto-plays legal moves.
// Each recorded message is paired with the engine's real hands at that
// exact moment (captured synchronously inside send), so the leak check
// can compare the censored state against the truth.
function mockHuman(room, name, { auto = true } = {}) {
  const received = [];
  const engineHands = []; // parallel to `received`
  const send = (msg) => {
    received.push(msg);
    engineHands.push(
      room.engine ? room.engine.snapshot().hands.map((h) => h.map(cardId).sort().join(',')) : null,
    );
    if (auto && msg.type === 'state') drive(room, msg, seat);
  };
  const { seat, token } = room.addHuman(name, send);
  const api = { seat, token, received, engineHands, send };
  // Respond to a state on the next tick (never synchronously inside send).
  function drive(r, state, mySeat) {
    if (state.seat !== mySeat || state.status !== 'playing') return;
    setTimeout(() => {
      try {
        if (state.phase === 'bidding' && state.bidTurn === mySeat) {
          r.handleAction(mySeat, { type: 'bid', amount: null }); // pass
        } else if (state.phase === 'discard' && state.canDiscard) {
          const cards = state.hand.slice(0, 4);
          r.handleAction(mySeat, { type: 'discard', cards });
        } else if (state.phase === 'playing' && state.currentPlayer === mySeat) {
          const card = state.legalCards[0];
          if (card) r.handleAction(mySeat, { type: 'play', card });
        } else if (state.phase === 'trumpPick' && state.canPickTrump) {
          r.handleAction(mySeat, { type: 'trump', suit: 'S' });
        }
      } catch (err) {
        api.lastError = err;
      }
    }, 0);
  }
  return api;
}

function lastState(human) {
  for (let i = human.received.length - 1; i >= 0; i--) {
    if (human.received[i].type === 'state') return human.received[i];
  }
  return null;
}

const FAST = { turnMs: 10000, botDelayMs: 5, nextHandDelayMs: 30, redealDelayMs: 10 };

assert.equal(matchWinner([115, 115]), null, 'a Shelem tie continues without seat advantage');

{
  const room = new Room({ id: 'deadline', code: 'ABCDE', game: 'hokm', opts: FAST });
  const players = Array.from({ length: 4 }, (_, i) => mockHuman(room, `بازیکن ${i}`, { auto: false }));
  room.start();
  const first = lastState(players[0]);
  assert.ok(first.turnDeadline > first.serverTime, 'first state includes the active deadline');
  assert.equal(first.turnDuration, FAST.turnMs);
  const inactive = (first.currentPlayer + 1) % 4;
  room.detach(inactive);
  assert.equal(lastState(players[first.currentPlayer]).turnDeadline, first.turnDeadline);
  room.expireDisconnected(Date.now() + RECONNECT_WINDOW_MS);
  assert.equal(room.rejoin(players[inactive].token, () => {}), null, 'expired reservations cannot reclaim the seat');
  assert.equal(lastState(players[first.currentPlayer]).turnDeadline, first.turnDeadline);
  room.destroy();
}

// --- lobby -------------------------------------------------------------------
{
  const lobby = new Lobby({ roomOpts: FAST });
  const pub = lobby.create({ game: 'shelem', isPrivate: false });
  const priv = lobby.create({ game: 'hokm', isPrivate: true });
  assert.notEqual(pub.code, priv.code, 'invite codes must be unique');
  assert.equal(pub.code.length, 5);
  assert.equal(lobby.listPublic().length, 1, 'only the public room is listed');
  assert.equal(lobby.listPublic()[0].id, pub.id);
  assert.equal(lobby.getByCode(priv.code), priv);
  assert.equal(lobby.getByCode('XXXXX'), null);
  assert.equal(lobby.get('nope'), null);
  lobby.remove(pub.id);
  assert.equal(lobby.listPublic().length, 0);
  lobby.remove(priv.id);
  console.log('lobby OK: create / list / join-by-code / remove');
}

// --- Shelem: two mock humans + two bots, full hand -----------------------------
{
  const room = new Room({ id: 'test1', code: 'ABCDE', game: 'shelem', isPrivate: false, opts: FAST });
  const h0 = mockHuman(room, 'علی');
  const h1 = mockHuman(room, 'سارا');
  assert.equal(h0.seat, 0);
  assert.equal(h1.seat, 1);
  assert.equal(room.humanCount(), 2);
  room.start();
  assert.equal(room.status, 'playing');

  // Illegal moves throw and do not corrupt the game.
  assert.throws(() => room.handleAction(0, { type: 'play', card: { rank: 14, suit: 'S' } }));
  assert.throws(() => room.handleAction(0, { type: 'bid', amount: 999 }));
  assert.throws(() => room.handleAction(0, { type: 'trump', suit: 'S' }));
  assert.throws(() => room.handleAction(2, { type: 'bid', amount: null }), 'bot seat cannot act');

  // Play until the hand ends (bots + auto-humans drive it).
  await waitUntil(
    () => room.engine && (room.engine.phase === 'handDone' || room.engine.phase === 'matchDone'),
    15000,
    'shelem hand to finish',
  );
  const snap = room.engine.snapshot();
  assert.equal(snap.handPoints[0] + snap.handPoints[1], 165, 'hand totals 165');
  assert.equal(room.engine.tricks.length, 12, '12 tricks played');

  // Censored-state leak check: every state seat 0 received during the
  // first hand must show exactly seat 0's real hand at that moment —
  // never another player's cards. (The parallel engineHands array was
  // captured synchronously inside send, so redeals and new deals cannot
  // confuse the comparison.)
  for (let i = 0; i < h0.received.length; i++) {
    const msg = h0.received[i];
    if (msg.type !== 'state') continue;
    if (msg.phase === 'handDone' || msg.phase === 'matchDone') break;
    const truth = h0.engineHands[i];
    if (truth === null) continue; // waiting-phase state, no engine yet
    assert.equal(
      msg.hand.map(cardId).sort().join(','),
      truth[msg.seat],
      `state ${i}: seat 0's shown hand must equal its real hand`,
    );
    assert.deepEqual(msg.handCounts, truth.map((t) => (t === '' ? 0 : t.split(',').length)));
  }
  const early = h0.received.find((m) => m.type === 'state' && m.hand.length === 12);
  assert.ok(early, 'seat 0 received a 12-card hand state');
  assert.equal(new Set(early.hand.map(cardId)).size, 12);
  room.destroy();
  console.log('shelem room OK: full hand with 2 humans + 2 bots, 165 points, no leaks');
}

// --- Hokm: reconnect, bot substitution, leave, turn timer ----------------------
{
  const room = new Room({
    id: 'test2', code: 'FGHIJ', game: 'hokm', isPrivate: true,
    opts: { ...FAST, turnMs: 400, disconnectedBotDelayMs: 100 },
  });
  const h0 = mockHuman(room, 'رضا', { auto: false }); // silent human: timer must fire
  const h1 = mockHuman(room, 'مریم');
  room.start();
  assert.equal(room.status, 'playing');

  // Wait until the full deal is out and it is the silent human's turn,
  // then check the turn timer auto-plays for them within a second.
  await waitUntil(() => room.engine.phase === 'playing', 5000, 'hokm round to start');
  await waitUntil(() => room.engine.currentPlayer() === 0, 10000, 'silent human to get the turn');
  const cardsAtTurn = room.engine.snapshot().hands.flat().length;
  await waitUntil(
    () => room.engine.snapshot().hands.flat().length < cardsAtTurn,
    3000,
    'turn timer to auto-play for silent human',
  );
  console.log('hokm turn timer OK: silent human was auto-played');

  // Disconnect the silent human mid-round: the bot steps in and the
  // round keeps going (cards keep being played).
  await waitUntil(() => room.engine.phase === 'playing', 5000, 'hokm round to continue');
  const cardsBefore = room.engine.snapshot().hands.flat().length;
  room.detach(0);
  assert.equal(room.seats[0].connected, false);
  await waitUntil(
    () => room.engine.snapshot().hands.flat().length < cardsBefore,
    5000,
    'bot to play for the disconnected human',
  );
  console.log('hokm bot substitution OK: game continued after disconnect');

  // Rejoin with the token: same seat, correct hand, control returns.
  const again = room.rejoin(h0.token, h0.send);
  assert.ok(again, 'rejoin with token must work');
  assert.equal(again.seat, 0);
  assert.equal(room.seats[0].connected, true);
  const state = lastState(h0);
  assert.ok(state, 'rejoined human receives a state');
  const realHand = room.engine.snapshot().hands[0];
  assert.deepEqual(
    new Set(state.hand.map(cardId)),
    new Set(realHand.map(cardId)),
    'rejoined hand must match the engine',
  );
  console.log('hokm reconnect OK: token rejoin, same seat, correct hand');

  // Leaving hands the seat to a bot for good; the round still finishes.
  room.leave(1);
  assert.equal(room.seats[1].isBot, true);
  assert.equal(room.rejoin(h1.token, h1.send), null, 'a left seat cannot rejoin');
  await waitUntil(
    () => room.engine.phase === 'roundDone' || room.engine.phase === 'matchDone',
    15000,
    'hokm round to finish after a leave',
  );
  room.destroy();
  console.log('hokm leave OK: seat became a bot, round finished');
}

// --- Room mode: silent tables reject chat + voice; priced gifts need an account ---
{
  const { createAccountsStore } = await import('../src/accounts.js');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const accounts = createAccountsStore({ dataDir: mkdtempSync(join(tmpdir(), 'pasur-room-gifts-')) });
  accounts.getOrCreate('room-a1b2c3d4', 'علی');
  accounts.getOrCreate('room-b2c3d4e5', 'سارا');

  // Default mode is voice; publicInfo carries mode + modeFa.
  const voiceRoom = new Room({ id: 'mode1', code: 'KLMNO', game: 'shelem', isPrivate: false, opts: FAST });
  assert.equal(voiceRoom.mode, 'voice');
  assert.equal(voiceRoom.publicInfo().mode, 'voice');
  assert.equal(voiceRoom.publicInfo().modeFa, 'ویس‌چت');
  voiceRoom.destroy();

  const silent = new Room({
    id: 'mode2', code: 'PQRST', game: 'shelem', isPrivate: false,
    mode: 'silent', opts: { ...FAST, accounts },
  });
  assert.equal(silent.mode, 'silent');
  assert.equal(silent.publicInfo().mode, 'silent');
  assert.equal(silent.publicInfo().modeFa, 'سکوت');
  const s0 = mockHuman(silent, 'علی', { auto: false });
  const s1 = mockHuman(silent, 'سارا', { auto: false });
  assert.throws(() => silent.sendChat(0, 'سلام'), /silent table/, 'chat rejected in a silent room');
  assert.throws(
    () => silent.relayVoice(0, 1, { kind: 'offer', data: {} }),
    /silent table/,
    'voice rejected in a silent room',
  );
  // ...but only free gifts without an account on the seat.
  assert.throws(() => silent.sendGift(0, 1, 'football'), /gift needs account/);
  // Gifts stay allowed in silent rooms.
  assert.equal(silent.sendGift(0, 1, 'heart').id, 'heart');
  silent.destroy();

  // With accounts + player ids, a priced gift charges the sender.
  const paid = new Room({
    id: 'mode3', code: 'UVWXY', game: 'hokm', isPrivate: false,
    opts: { ...FAST, accounts },
  });
  const received = [];
  const send0 = (m) => received.push(m);
  const send1 = (m) => received.push(m);
  paid.addHuman('علی', send0, 'room-a1b2c3d4');
  paid.addHuman('سارا', send1, 'room-b2c3d4e5');
  const before = accounts.get('room-a1b2c3d4').coins;
  paid.sendGift(0, 1, 'football');
  assert.equal(accounts.get('room-a1b2c3d4').coins, before - 50, 'priced gift charges the sender');
  assert.equal(accounts.get('room-b2c3d4e5').coins, 1000, 'recipient gets nothing');
  // A broke sender is refused and pays nothing.
  accounts.charge('room-a1b2c3d4', accounts.get('room-a1b2c3d4').coins - 40); // -> 40 coins
  // (gift rate limit: the previous gift was just now — wait it out)
  await sleep(5100);
  assert.throws(() => paid.sendGift(0, 1, 'football'), /not enough coins/);
  assert.equal(accounts.get('room-a1b2c3d4').coins, 40, 'refused gift takes no coins');
  // Censored state: pot/rake/payout + coins/level + avatar + gift catalog.
  const state = received.filter((m) => m.type === 'state').pop();
  assert.equal(state.mode, 'voice');
  assert.equal(state.pot, 0);
  assert.equal(state.rake, 0);
  assert.equal(state.payout, 0);
  assert.ok(state.gifts.some((g) => g.id === 'ashtray' && g.price === 6000), 'catalog has the 6000-coin ashtray');
  assert.ok(state.players.every((pl) => typeof pl.coins === 'number' && typeof pl.level === 'number'));
  assert.equal(state.cosmetics.avatar, 'avatar-classic');
  paid.destroy();
  console.log('room mode OK: silent rejects chat/voice, priced gifts charge the sender, state carries pot/gifts');
}

console.log('All assertions passed.');
