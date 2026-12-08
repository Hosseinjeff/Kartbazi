// End-to-end test: two real WebSocket clients play full games through
// the live server (HTTP + WebSocket), plus the lobby API and illegal
// move rejection.
// Run with: node test/server-play.js
// Assertions: /api/rooms lists the table; two clients join, start, and
// finish a full Shelem hand (165 points) and a full Hokm round (7 tricks)
// with no illegal moves and no server errors; illegal moves are rejected
// with an 'error' message and do not corrupt the game.

import assert from 'node:assert/strict';
import { createGameServer } from '../server.js';
import { TestClient, attachAutoPlayer } from './ws-client.js';

const FAST = { turnMs: 20000, botDelayMs: 5, nextHandDelayMs: 40, redealDelayMs: 10 };

const { lobby, ready, close } = createGameServer({ port: 0, roomOpts: FAST });
const port = await ready;
const base = `http://127.0.0.1:${port}`;
const wsUrl = `ws://127.0.0.1:${port}/ws`;

async function listRooms() {
  const res = await fetch(`${base}/api/rooms`);
  assert.equal(res.status, 200);
  return res.json();
}

// --- lobby API ---------------------------------------------------------------
assert.deepEqual(await listRooms(), [], 'lobby starts empty');

// --- Shelem: two clients, full hand -------------------------------------------
const a = new TestClient(wsUrl);
const b = new TestClient(wsUrl);
await a.open();
await b.open();

a.send({ type: 'create', game: 'shelem', private: false, name: 'علی' });
const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'client A joined');
assert.equal(joinedA.seat, 0);
assert.equal(joinedA.code.length, 5);

let rooms = await listRooms();
assert.equal(rooms.length, 1, 'the new table is listed');
assert.equal(rooms[0].game, 'shelem');

b.send({ type: 'join', roomId: joinedA.roomId, name: 'سارا' });
const joinedB = await b.waitFor((m) => m.type === 'joined', 5000, 'client B joined');
assert.equal(joinedB.seat, 1);
assert.equal(joinedB.roomId, joinedA.roomId);

attachAutoPlayer(a, 0);
attachAutoPlayer(b, 1);
a.send({ type: 'start' });

const doneA = await a.waitForState(
  (s) => s.phase === 'handDone' || s.phase === 'matchDone',
  30000,
  'shelem hand to finish over the wire',
);
assert.ok(doneA.handResult, 'hand result present');
assert.equal(
  doneA.handResult.handPoints.team0 + doneA.handResult.handPoints.team1,
  165,
  'hand totals 165 points',
);
assert.deepEqual(a.errors(), [], 'client A saw no server errors');
assert.deepEqual(b.errors(), [], 'client B saw no server errors');

// Illegal moves are rejected and do not corrupt the game (own room).
const badClient = new TestClient(wsUrl);
await badClient.open();
badClient.send({ type: 'create', game: 'shelem', private: true, name: 'خرابکار' });
const joinedBad = await badClient.waitFor((m) => m.type === 'joined', 5000, 'bad client joined');
assert.equal(joinedBad.seat, 0);
attachAutoPlayer(badClient, 0); // keeps the table flowing; illegal moves are sent by hand
badClient.send({ type: 'start' });
const badPlaying = await badClient.waitForState(
  (s) => s.phase === 'playing',
  10000,
  'bad room to reach play',
);
// A card that is definitely not in this hand: pick one from the deck
// that the state does not list.
const inHand = new Set(badPlaying.hand.map((c) => `${c.rank}${c.suit}`));
let foreign = null;
for (let rank = 2; rank <= 14 && !foreign; rank++) {
  for (const suit of ['S', 'H', 'D', 'C']) {
    if (!inHand.has(`${rank}${suit}`)) foreign = { rank, suit };
  }
}
assert.ok(foreign, 'a foreign card exists');
badClient.send({ type: 'action', action: { type: 'play', card: foreign } });
const errMsg = await badClient.waitFor((m) => m.type === 'error', 5000, 'illegal play rejected');
assert.ok(errMsg.message.length > 0, 'an error message is returned');
// A wrong-phase action is rejected too.
badClient.send({ type: 'action', action: { type: 'trump', suit: 'S' } });
await badClient.waitFor((m) => m.type === 'error', 5000, 'wrong-phase action rejected');
// The game is still alive: tricks keep being won after the rejections.
await badClient.waitForState(
  (s) => s.tricksWon.reduce((x, y) => x + y, 0) > 0,
  10000,
  'game alive after illegal moves',
);
badClient.send({ type: 'leave' });
await badClient.waitFor((m) => m.type === 'left', 5000, 'leave acknowledged');
badClient.close();

// --- Hokm: two clients, full round ---------------------------------------------
const c = new TestClient(wsUrl);
const d = new TestClient(wsUrl);
await c.open();
await d.open();
c.send({ type: 'create', game: 'hokm', private: true, name: 'رضا' });
const joinedC = await c.waitFor((m) => m.type === 'joined', 5000, 'client C joined');
assert.equal(joinedC.game, 'hokm');
d.send({ type: 'joinCode', code: joinedC.code, name: 'مریم' });
const joinedD = await d.waitFor((m) => m.type === 'joined', 5000, 'client D joined by code');
assert.equal(joinedD.roomId, joinedC.roomId);
assert.equal(joinedD.seat, 1);

// A private room must not appear in the public lobby list.
rooms = await listRooms();
assert.ok(rooms.every((r) => r.id !== joinedC.roomId), 'private room is not listed');

attachAutoPlayer(c, 0);
attachAutoPlayer(d, 1);
c.send({ type: 'start' });

const roundDone = await c.waitForState(
  (s) => s.phase === 'roundDone' || s.phase === 'matchDone',
  30000,
  'hokm round to finish over the wire',
);
assert.ok(roundDone.roundResult, 'round result present');
assert.ok(
  roundDone.roundResult.tricksTeam0 === 7 || roundDone.roundResult.tricksTeam1 === 7,
  'one team reached 7 tricks',
);
assert.deepEqual(c.errors(), [], 'client C saw no server errors');
assert.deepEqual(d.errors(), [], 'client D saw no server errors');

a.close();
b.close();
c.close();
d.close();
await close();
console.log('Server e2e OK: lobby API, Shelem hand (165 pts) + Hokm round (7 tricks)');
console.log('  over real WebSockets with 2 clients each, illegal moves rejected.');
console.log('All assertions passed.');
