// End-to-end reconnect test: a dropped socket rejoins the same seat
// with its token, a bot substitutes while the player is away, and a
// deliberate leave hands the seat to a bot for good.
// Run with: node test/server-reconnect.js
// Assertions: after the drop, the room marks the seat disconnected and
// the game keeps going (a bot plays for it); rejoin with the token
// restores the seat with a consistent hand (cards add up to 52 in
// Hokm); rejoin with a wrong token is rejected; leave turns the seat
// into a bot.

import assert from 'node:assert/strict';
import { createGameServer } from '../server.js';
import { TestClient, attachAutoPlayer } from './ws-client.js';

const FAST = {
  turnMs: 20000,
  botDelayMs: 5,
  nextHandDelayMs: 40,
  redealDelayMs: 10,
  disconnectedBotDelayMs: 100,
};

const { ready, close } = createGameServer({ port: 0, roomOpts: FAST });
const port = await ready;
const wsUrl = `ws://127.0.0.1:${port}/ws`;

const a = new TestClient(wsUrl);
const b = new TestClient(wsUrl);
await a.open();
await b.open();

a.send({ type: 'create', game: 'hokm', private: true, name: 'علی' });
const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'client A joined');
b.send({ type: 'join', roomId: joinedA.roomId, name: 'سارا' });
const joinedB = await b.waitFor((m) => m.type === 'joined', 5000, 'client B joined');
assert.equal(joinedB.seat, 1);

attachAutoPlayer(a, 0);
attachAutoPlayer(b, 1);
a.send({ type: 'start' });
await a.waitForState((s) => s.phase === 'playing', 10000, 'hokm round to start');

// --- drop client A ------------------------------------------------------------
const tricksAtDrop = a.lastState().tricksWon.reduce((x, y) => x + y, 0);
a.close();
// B must see the seat marked disconnected…
await b.waitForState(
  (s) => s.players[0] && s.players[0].connected === false,
  5000,
  'seat 0 marked disconnected',
);
// …and the game must keep going: a bot plays for seat 0 and tricks
// keep being won.
await b.waitForState(
  (s) => s.tricksWon.reduce((x, y) => x + y, 0) > tricksAtDrop,
  10000,
  'bot to play for the disconnected seat',
);
console.log('reconnect e2e: drop detected, bot substituted, game continued');

// --- rejoin with the token ------------------------------------------------------
const a2 = new TestClient(wsUrl);
await a2.open();
a2.send({ type: 'rejoin', roomId: joinedA.roomId, token: joinedA.token });
const rejoined = await a2.waitFor((m) => m.type === 'joined', 5000, 'rejoin with token');
assert.equal(rejoined.seat, 0, 'same seat after rejoin');
const state = await a2.waitForState((s) => s.players[0].connected === true, 5000, 'seat reconnected');
assert.equal(state.seat, 0);
// Card accounting in Hokm: hands + table + won tricks = 52.
const total =
  state.handCounts.reduce((x, y) => x + y, 0) +
  state.currentTrick.length +
  4 * state.tricksWon.reduce((x, y) => x + y, 0);
assert.equal(total, 52, `cards must add up to 52 after rejoin (got ${total})`);
assert.equal(state.hand.length, state.handCounts[0], 'own hand matches its count');
console.log('reconnect e2e: token rejoin restored seat 0 with a consistent hand');

// --- wrong token is rejected ----------------------------------------------------
const impostor = new TestClient(wsUrl);
await impostor.open();
impostor.send({ type: 'rejoin', roomId: joinedA.roomId, token: 'deadbeefdeadbeef' });
const errMsg = await impostor.waitFor((m) => m.type === 'error', 5000, 'wrong token rejected');
assert.ok(errMsg.message.length > 0, 'an error message is returned');
impostor.close();

// A refreshed tab can reclaim the seat before the old socket has closed.
const replacement = new TestClient(wsUrl);
await replacement.open();
replacement.send({ type: 'rejoin', roomId: joinedA.roomId, token: joinedA.token });
await replacement.waitFor((m) => m.type === 'joined', 5000, 'replacement client joined');
await a2.waitFor((m) => m.type === 'sessionReplaced', 5000, 'older tab notified');
a2.close();
assert.equal(
  (await replacement.waitForState((s) => s.players[0].connected, 5000, 'replacement seat active')).seat,
  0,
);

// --- leave hands the seat to a bot ----------------------------------------------
attachAutoPlayer(replacement, 0);
b.send({ type: 'leave' });
await b.waitFor((m) => m.type === 'left', 5000, 'leave acknowledged');
await replacement.waitForState(
  (s) => s.players[0].connected && s.players[1]?.isBot === true,
  5000,
  'left seat became a bot',
);
console.log('reconnect e2e: leave turned the seat into a bot');

replacement.close();
b.close();
await close();
console.log('Server reconnect OK: drop + bot substitution + token rejoin + leave.');
console.log('All assertions passed.');
