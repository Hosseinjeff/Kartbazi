// End-to-end tests for table social features: chat (filter + rate
// limit), gifts, voice signalling relay, report/block/host-mute.
// Run with: node test/social.test.js
// Real audio is NOT tested here (headless Node has no mic/speakers);
// the voice tests cover the signalling relay only.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGameServer } from '../server.js';
import { TestClient } from './ws-client.js';

const FAST = { turnMs: 20000, botDelayMs: 5, nextHandDelayMs: 40, redealDelayMs: 10 };
const dataDir = mkdtempSync(join(tmpdir(), 'pasur-social-'));

const { lobby, accounts, ready, close } = createGameServer({ port: 0, roomOpts: FAST, dataDir });
const port = await ready;
const wsUrl = `ws://127.0.0.1:${port}/ws`;
const base = `http://127.0.0.1:${port}`;

const clients = [];
async function makeTable(game = 'shelem') {
  const a = new TestClient(wsUrl);
  const b = new TestClient(wsUrl);
  clients.push(a, b);
  await a.open();
  await b.open();
  a.send({ type: 'create', game, private: false, name: 'علی' });
  const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'A joined');
  b.send({ type: 'join', roomId: joinedA.roomId, name: 'سارا' });
  const joinedB = await b.waitFor((m) => m.type === 'joined', 5000, 'B joined');
  assert.equal(joinedA.seat, 0);
  assert.equal(joinedB.seat, 1);
  const room = [...lobby.rooms.values()].find((r) => r.id === joinedA.roomId);
  assert.ok(room, 'room exists');
  return { a, b, room, roomId: joinedA.roomId };
}

function chatsOf(client, fromSeat) {
  return client.messages.filter((m) => m.type === 'chat' && (fromSeat === undefined || m.seat === fromSeat));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- 1. chat send / receive + own echo ---------------------------------------
{
  const { a, b } = await makeTable();
  a.send({ type: 'chat', text: 'سلام بچه‌ها' });
  const got = await b.waitFor(
    (m) => m.type === 'chat' && m.text === 'سلام بچه‌ها',
    5000,
    'B receives the chat',
  );
  assert.equal(got.seat, 0);
  assert.equal(got.name, 'علی');
  const echo = await a.waitFor(
    (m) => m.type === 'chat' && m.text === 'سلام بچه‌ها',
    5000,
    'A sees its own message',
  );
  assert.equal(echo.seat, 0);
  console.log('chat OK: send/receive + echo');
}

// --- 2. profanity filter -------------------------------------------------------
{
  const { a, b } = await makeTable();
  a.send({ type: 'chat', text: 'تو کس هستی' });
  const got = await b.waitFor((m) => m.type === 'chat', 5000, 'filtered chat arrives');
  assert.equal(got.text, 'تو *** هستی');
  console.log('chat OK: profanity filtered to ***');
}

// --- 3. rate limit + empty + too long ------------------------------------------
{
  const { a, b } = await makeTable();
  a.send({ type: 'chat', text: 'اولی' });
  await b.waitFor((m) => m.type === 'chat' && m.text === 'اولی', 5000, 'first chat');
  a.send({ type: 'chat', text: 'دومیِ سریع' });
  const err = await a.waitFor((m) => m.type === 'error', 5000, 'rate limit error');
  assert.ok(err.message.includes('سریع'), 'rate limit message in Persian');
  await sleep(2100); // out of the 2 s window
  b.send({ type: 'chat', text: '' });
  const emptyErr = await b.waitFor(
    (m) => m.type === 'error' && m.message.includes('خالی'),
    5000,
    'empty chat error',
  );
  assert.ok(emptyErr.message.includes('خالی'));
  b.send({ type: 'chat', text: 'x'.repeat(201) });
  const longErr = await b.waitFor(
    (m) => m.type === 'error' && m.message.includes('طولانی'),
    5000,
    'too-long error',
  );
  assert.ok(longErr.message.includes('طولانی'));
  console.log('chat OK: rate limit, empty and too-long rejected');
}

// --- 4. block / unblock ----------------------------------------------------------
{
  const { a, b } = await makeTable();
  b.send({ type: 'block', target: 0 });
  const blocked = await b.waitFor((m) => m.type === 'blockResult', 5000, 'block ack');
  assert.equal(blocked.blocked, true);
  a.send({ type: 'chat', text: 'این را سارا نباید ببیند' });
  await a.waitFor((m) => m.type === 'chat' && m.text === 'این را سارا نباید ببیند', 5000, 'A echo');
  await sleep(400);
  assert.equal(chatsOf(b, 0).length, 0, 'B received nothing from blocked A');
  b.send({ type: 'unblock', target: 0 });
  const unblocked = await b.waitFor(
    (m) => m.type === 'blockResult' && m.blocked === false,
    5000,
    'unblock ack',
  );
  assert.equal(unblocked.target, 0);
  await sleep(2100); // A's rate-limit window
  a.send({ type: 'chat', text: 'حالا می‌بینی؟' });
  const got = await b.waitFor(
    (m) => m.type === 'chat' && m.text === 'حالا می‌بینی؟',
    5000,
    'B receives after unblock',
  );
  assert.equal(got.seat, 0);
  console.log('moderation OK: block hides chat, unblock restores it');
}

// --- 5. report + host mute --------------------------------------------------------
{
  const { a, b, room } = await makeTable();
  a.send({ type: 'report', target: 1, reason: 'فحش می‌دهد' });
  const ack = await a.waitFor((m) => m.type === 'reportResult', 5000, 'report ack');
  assert.equal(ack.ok, true);
  assert.equal(room.moderationLog.length, 1);
  assert.equal(room.moderationLog[0].type, 'report');
  assert.equal(room.moderationLog[0].targetName, 'سارا');

  // A created the room, so A is the host.
  assert.equal(room.hostSeat, 0);
  a.send({ type: 'hostMute', target: 1, muted: true });
  const muteMsg = await b.waitFor(
    (m) => m.type === 'moderation' && m.action === 'muted',
    5000,
    'mute broadcast',
  );
  assert.equal(muteMsg.seat, 1);
  b.send({ type: 'chat', text: 'من بی‌صدا شدم؟' });
  const muteErr = await b.waitFor((m) => m.type === 'error', 5000, 'muted chat rejected');
  assert.ok(muteErr.message.includes('بی‌صدا'));
  // A non-host cannot mute.
  b.send({ type: 'hostMute', target: 0, muted: true });
  const hostErr = await b.waitFor((m) => m.type === 'error', 5000, 'non-host mute rejected');
  assert.ok(hostErr.message.includes('میزبان'));
  // Unmute restores chat.
  a.send({ type: 'hostMute', target: 1, muted: false });
  await a.waitFor(
    (m) => m.type === 'moderation' && m.action === 'unmuted',
    5000,
    'unmute broadcast',
  );
  b.send({ type: 'chat', text: 'دوباره می‌توانم حرف بزنم' });
  const back = await a.waitFor(
    (m) => m.type === 'chat' && m.text === 'دوباره می‌توانم حرف بزنم',
    5000,
    'chat works after unmute',
  );
  assert.equal(back.seat, 1);
  console.log('moderation OK: report logged, host mute/unmute, non-host refused');
}

// --- 6. gifts -----------------------------------------------------------------------
{
  const { a, b } = await makeTable();
  a.send({ type: 'gift', to: 1, giftId: 'flower' });
  const giftB = await b.waitFor((m) => m.type === 'gift', 5000, 'B receives the gift');
  assert.equal(giftB.from, 0);
  assert.equal(giftB.to, 1);
  assert.equal(giftB.giftId, 'flower');
  assert.equal(giftB.emoji, '🌹');
  const giftA = await a.waitFor((m) => m.type === 'gift', 5000, 'A sees its own gift');
  assert.equal(giftA.emoji, '🌹');
  // Priced gift from a guest (no account): rejected — only free gifts
  // are allowed without an account. Unknown gift id: also rejected.
  a.send({ type: 'gift', to: 1, giftId: 'rocket' });
  const pricedGuest = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('هدیه'),
    5000,
    'priced gift without an account rejected',
  );
  assert.ok(pricedGuest.message.length > 0);
  a.send({ type: 'gift', to: 1, giftId: 'no-such-gift' });
  const badGift = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('هدیه'),
    5000,
    'unknown gift rejected',
  );
  assert.ok(badGift.message.length > 0);
  await sleep(5100); // out of the 5 s gift window
  a.send({ type: 'gift', to: 2, giftId: 'heart' });
  const botErr = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('واقعی'),
    5000,
    'gift to bot rejected',
  );
  assert.ok(botErr.message.includes('واقعی'));
  a.send({ type: 'gift', to: 0, giftId: 'heart' });
  const selfErr = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('خودتان'),
    5000,
    'gift to self rejected',
  );
  assert.ok(selfErr.message.length > 0);
  a.send({ type: 'gift', to: 1, giftId: 'trophy' });
  await b.waitFor((m) => m.type === 'gift' && m.giftId === 'trophy', 5000, 'trophy gift');
  a.send({ type: 'gift', to: 1, giftId: 'clap' });
  const giftRateErr = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('سریع'),
    5000,
    'gift rate limit',
  );
  assert.ok(giftRateErr.message.includes('سریع'));
  console.log('gifts OK: free cosmetic gift delivered, invalid/self/bot/rate rejected');
}

// --- 7. voice signalling relay + isolation ---------------------------------------------
{
  const { a, b } = await makeTable();
  const offer = { kind: 'offer', data: { type: 'offer', sdp: 'fake-sdp-offer' } };
  a.send({ type: 'voice', to: 1, payload: offer });
  const gotOffer = await b.waitFor(
    (m) => m.type === 'voice' && m.kind === 'offer',
    5000,
    'B receives the offer',
  );
  assert.equal(gotOffer.from, 0);
  assert.equal(gotOffer.data.sdp, 'fake-sdp-offer');
  b.send({ type: 'voice', to: 0, payload: { kind: 'answer', data: { type: 'answer', sdp: 'fake-sdp-answer' } } });
  const gotAnswer = await a.waitFor(
    (m) => m.type === 'voice' && m.kind === 'answer',
    5000,
    'A receives the answer',
  );
  assert.equal(gotAnswer.from, 1);
  a.send({ type: 'voice', to: 1, payload: { kind: 'candidate', data: { candidate: 'fake-ice' } } });
  const gotCand = await b.waitFor(
    (m) => m.type === 'voice' && m.kind === 'candidate',
    5000,
    'B receives the ICE candidate',
  );
  assert.equal(gotCand.data.candidate, 'fake-ice');
  // A blocked B: signalling from B to A is rejected.
  a.send({ type: 'block', target: 1 });
  await a.waitFor((m) => m.type === 'blockResult', 5000, 'block ack for voice');
  b.send({ type: 'voice', to: 0, payload: { kind: 'candidate', data: { candidate: 'x' } } });
  const voiceBlocked = await b.waitFor(
    (m) => m.type === 'error' && m.message.includes('ممکن نیست'),
    5000,
    'blocked voice rejected',
  );
  assert.ok(voiceBlocked.message.length > 0);
  // Voice to a bot seat is unavailable.
  a.send({ type: 'voice', to: 2, payload: { kind: 'offer', data: {} } });
  const noTarget = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('در دسترس نیست'),
    5000,
    'voice to bot rejected',
  );
  assert.ok(noTarget.message.length > 0);
  console.log('voice OK: offer/answer/ICE relayed, blocked and bot targets rejected');
}

// --- 8. voice never leaks to another table ------------------------------------------------
{
  const { a, b } = await makeTable(); // room 1
  const c = new TestClient(wsUrl);
  clients.push(c);
  await c.open();
  c.send({ type: 'create', game: 'hokm', private: false, name: 'رضا' });
  const joinedC = await c.waitFor((m) => m.type === 'joined', 5000, 'C joined room 2');
  assert.notEqual(joinedC.roomId, a.messages.find((m) => m.type === 'joined').roomId);
  // C's voice to seat 1 in ITS room: seat 1 is a bot there.
  c.send({ type: 'voice', to: 1, payload: { kind: 'offer', data: {} } });
  await c.waitFor((m) => m.type === 'error', 5000, 'C voice to bot rejected');
  // Nothing from room 2 reaches room 1, and vice versa.
  const before = b.messages.filter((m) => m.type === 'voice').length;
  c.send({ type: 'chat', text: 'سلام از میز دیگر' });
  await sleep(400);
  assert.equal(
    b.messages.filter((m) => m.type === 'voice').length,
    before,
    'no voice leaked across tables',
  );
  assert.equal(
    b.messages.filter((m) => m.type === 'chat' && m.text === 'سلام از میز دیگر').length,
    0,
    'no chat leaked across tables',
  );
  console.log('isolation OK: signalling and chat stay inside their own table');
}

// --- 9. chat history for a late joiner --------------------------------------------------------
{
  const { a, b, roomId } = await makeTable();
  a.send({ type: 'chat', text: 'قبل از آمدنت نوشتم' });
  await b.waitFor((m) => m.type === 'chat' && m.text === 'قبل از آمدنت نوشتم', 5000, 'B sees it');
  const c = new TestClient(wsUrl);
  clients.push(c);
  await c.open();
  c.send({ type: 'join', roomId, name: 'مریم' });
  const history = await c.waitFor((m) => m.type === 'chatHistory', 5000, 'late joiner history');
  assert.ok(history.messages.some((m) => m.text === 'قبل از آمدنت نوشتم'));
  console.log('chat OK: late joiner receives session history');
}

// --- 10. priced gifts: sender is charged, recipient gets nothing ------------
{
  const a = new TestClient(wsUrl);
  const b = new TestClient(wsUrl);
  clients.push(a, b);
  await a.open();
  await b.open();
  a.send({ type: 'identify', playerId: 'gift-a1111111', name: 'علی' });
  await a.waitFor((m) => m.type === 'profile', 5000, 'A identified');
  b.send({ type: 'identify', playerId: 'gift-b2222222', name: 'سارا' });
  await b.waitFor((m) => m.type === 'profile', 5000, 'B identified');
  a.send({ type: 'create', game: 'shelem', private: false, name: 'علی' });
  const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'A joined');
  b.send({ type: 'join', roomId: joinedA.roomId, name: 'سارا' });
  await b.waitFor((m) => m.type === 'joined', 5000, 'B joined');
  assert.equal(accounts.get('gift-a1111111').coins, 1000);
  a.send({ type: 'gift', to: 1, giftId: 'football' });
  const giftB = await b.waitFor(
    (m) => m.type === 'gift' && m.giftId === 'football',
    5000,
    'B receives the priced gift',
  );
  assert.equal(giftB.price, 50, 'gift event carries the price');
  assert.equal(accounts.get('gift-a1111111').coins, 950, 'sender pays 50 coins');
  assert.equal(accounts.get('gift-b2222222').coins, 1000, 'recipient gets no coins (sink)');
  // Broke sender: charged down below the price, then refused.
  accounts.charge('gift-a1111111', 910); // 950 -> 40
  await sleep(5100); // out of the 5 s gift window
  a.send({ type: 'gift', to: 1, giftId: 'football' });
  const brokeErr = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('هدیه'),
    5000,
    'broke sender refused',
  );
  assert.ok(brokeErr.message.includes('کافی'), 'refusal says not enough coins');
  assert.equal(accounts.get('gift-a1111111').coins, 40, 'refused gift takes no coins');
  console.log('gifts OK: priced gift charges the sender, sink, broke sender refused');
}

// --- 11. silent tables: no chat, no voice, gifts still work ----------------------
{
  const a = new TestClient(wsUrl);
  const b = new TestClient(wsUrl);
  clients.push(a, b);
  await a.open();
  await b.open();
  a.send({ type: 'create', game: 'shelem', private: false, mode: 'silent', name: 'علی' });
  const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'A created a silent table');
  b.send({ type: 'join', roomId: joinedA.roomId, name: 'سارا' });
  await b.waitFor((m) => m.type === 'joined', 5000, 'B joined the silent table');
  // The public lobby list shows the mode.
  const roomsRes = await fetch(`${base}/api/rooms`);
  const rooms = await roomsRes.json();
  const listed = rooms.find((r) => r.id === joinedA.roomId);
  assert.ok(listed, 'silent table is listed');
  assert.equal(listed.mode, 'silent');
  assert.equal(listed.modeFa, 'سکوت');
  // Chat is rejected in Persian.
  a.send({ type: 'chat', text: 'سلام' });
  const chatErr = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('سکوت'),
    5000,
    'chat rejected in a silent table',
  );
  assert.equal(chatErr.message, 'در میز سکوت نمی‌شود حرف زد یا چت کرد.');
  // Voice signalling is rejected with the same message.
  a.send({ type: 'voice', to: 1, payload: { kind: 'offer', data: {} } });
  const voiceErr = await a.waitFor(
    (m) => m.type === 'error' && m.message.includes('سکوت'),
    5000,
    'voice rejected in a silent table',
  );
  assert.equal(voiceErr.message, 'در میز سکوت نمی‌شود حرف زد یا چت کرد.');
  // Gifts still work in a silent table.
  a.send({ type: 'gift', to: 1, giftId: 'heart' });
  const gift = await b.waitFor((m) => m.type === 'gift' && m.giftId === 'heart', 5000, 'gift in silent table');
  assert.equal(gift.from, 0);
  // The censored state carries mode, pot/rake/payout, the gift catalog,
  // and coins + level per player.
  const state = a.lastState();
  assert.ok(state, 'a state was received');
  assert.equal(state.mode, 'silent');
  assert.equal(state.modeFa, 'سکوت');
  assert.equal(state.pot, 0, 'free table has no pot');
  assert.equal(state.rake, 0);
  assert.equal(state.payout, 0);
  assert.ok(Array.isArray(state.gifts) && state.gifts.length >= 23, 'gift catalog is in the state');
  const priced = state.gifts.find((g) => g.id === 'football');
  assert.deepEqual(
    priced,
    { id: 'football', emoji: '⚽', fa: 'توپ فوتبال', tab: 'کلاسیک', price: 50 },
    'catalog rows carry id/emoji/fa/tab/price',
  );
  assert.ok(state.players.every((pl) => typeof pl.coins === 'number' && typeof pl.level === 'number'),
    'every player entry has coins + level');
  assert.equal(state.players[2].coins, 0, 'bots show their display-only stake (entry fee 0)');
  assert.equal(state.cosmetics.avatar, 'avatar-classic', 'cosmetics include the avatar');
  console.log('silent tables OK: chat + voice rejected, gifts allowed, state carries mode/pot/gifts');
}

for (const c of clients) c.close();
await close();
rmSync(dataDir, { recursive: true, force: true });
console.log('Social e2e OK: chat, filter, rate limits, gifts, voice relay, moderation, isolation.');
console.log('All assertions passed.');
