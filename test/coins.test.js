// Coins end-to-end over real WebSockets: identify, daily reward, ads,
// shop, entry fees, pot payout, broke-player refusal, leave refund.
// Run with: node test/coins.test.js
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGameServer } from '../server.js';
import { TestClient, attachAutoPlayer } from './ws-client.js';

const FAST = { turnMs: 20000, botDelayMs: 5, nextHandDelayMs: 40, redealDelayMs: 10 };
const dataDir = mkdtempSync(join(tmpdir(), 'pasur-coins-'));

const { accounts, ready, close } = createGameServer({ port: 0, roomOpts: FAST, dataDir });
const port = await ready;
const wsUrl = `ws://127.0.0.1:${port}/ws`;

async function identified(name, playerId) {
  const c = new TestClient(wsUrl);
  await c.open();
  c.send({ type: 'identify', playerId, name });
  const profile = await c.waitFor((m) => m.type === 'profile', 5000, 'profile after identify');
  assert.equal(profile.profile.id, playerId, 'server keeps the client player id');
  assert.equal(profile.profile.name, name);
  return { client: c, profile: profile.profile };
}

function coins(id) {
  return accounts.get(id).coins;
}

// --- new account + daily + ads + shop -----------------------------------------
const { client: a } = await identified('علی', 'test-a1111111');
assert.equal(coins('test-a1111111'), 1000, 'new account starts with 1,000 coins');

a.send({ type: 'daily' });
const daily = await a.waitFor((m) => m.type === 'dailyResult', 5000, 'daily result');
assert.equal(daily.granted, true);
assert.equal(daily.amount, 200, 'first daily claim pays 200');
assert.equal(daily.streak, 1);
assert.equal(coins('test-a1111111'), 1200);

a.send({ type: 'daily' });
const daily2 = await a.waitFor((m) => m.type === 'dailyResult' && m.granted === false, 5000, 'second daily refused');
assert.equal(daily2.reason, 'already', 'daily reward claims once per day');
assert.equal(coins('test-a1111111'), 1200, 'refused claim changes nothing');

for (let i = 0; i < 5; i++) {
  a.send({ type: 'adWatch' });
  // Match only the fresh result (remaining counts down 4..0), never a
  // stale adResult already queued from an earlier watch.
  const ad = await a.waitFor(
    (m) => m.type === 'adResult' && m.granted && m.remaining === 4 - i,
    5000,
    `ad ${i + 1}`,
  );
  assert.equal(ad.coins, 100, 'each rewarded ad pays 100 coins');
}
assert.equal(coins('test-a1111111'), 1700, '5 ads pay 500 coins');
a.send({ type: 'adWatch' });
const capped = await a.waitFor((m) => m.type === 'adResult' && !m.granted, 5000, '6th ad refused');
assert.equal(capped.remaining, 0, 'ads cap at 5 per day');

a.send({ type: 'shopBuy', itemId: 'back-red' });
const bought = await a.waitFor((m) => m.type === 'shopResult', 5000, 'shop buy');
assert.equal(bought.bought, true);
assert.equal(coins('test-a1111111'), 1400, 'shop purchase deducts the price');
assert.equal(accounts.get('test-a1111111').shop.back, 'back-red', 'purchase auto-equips');
a.send({ type: 'shopEquip', itemId: 'back-classic' });
await a.waitFor((m) => m.type === 'shopResult' && m.action === 'equip', 5000, 'shop equip');
assert.equal(accounts.get('test-a1111111').shop.back, 'back-classic', 'equip switches the card back');
a.send({ type: 'shopBuy', itemId: 'back-gold' });
await a.waitFor(
  (m) => m.type === 'shopResult' && m.action === 'buy' && m.item && m.item.id === 'back-gold',
  5000,
  'second shop buy',
);
assert.equal(coins('test-a1111111'), 600, 'gold back costs 800');

// --- entry fee, pot payout over a full match -------------------------------------
a.send({ type: 'create', game: 'shelem', private: false, entryFee: 100, name: 'علی' });
const joinedA = await a.waitFor((m) => m.type === 'joined', 5000, 'A creates a 100-coin table');
assert.equal(coins('test-a1111111'), 500, 'entry fee is deducted on join');
assert.equal(joinedA.seat, 0);

const { client: b } = await identified('سارا', 'test-b2222222');
b.send({ type: 'join', roomId: joinedA.roomId, name: 'سارا' });
const joinedB = await b.waitFor((m) => m.type === 'joined', 5000, 'B joins');
assert.equal(joinedB.seat, 1);
assert.equal(coins('test-b2222222'), 900, 'B also pays the entry fee');

attachAutoPlayer(a, 0);
attachAutoPlayer(b, 1);
a.send({ type: 'start' });

const matchDone = await a.waitForState(
  (s) => s.status === 'finished' && s.phase === 'matchDone',
  120000,
  'full Shelem match to finish',
);
assert.ok(matchDone.matchWinnerTeam === 0 || matchDone.matchWinnerTeam === 1, 'match has a winner team');
// 10% table rake: coins are conserved minus the rake (payments + payout).
const total = coins('test-a1111111') + coins('test-b2222222');
assert.equal(total, 600 + 1000 - 20, 'pot pays out minus the 20-coin rake on a 200 pot');
const winnerId = matchDone.matchWinnerTeam === 0 ? 'test-a1111111' : 'test-b2222222';
const loserId = winnerId === 'test-a1111111' ? 'test-b2222222' : 'test-a1111111';
// Each team has exactly one human here, so the winner takes the whole payout.
assert.equal(coins(winnerId), (winnerId === 'test-a1111111' ? 500 : 900) + 180, 'winner takes the 180-coin payout');
assert.equal(coins(loserId), loserId === 'test-a1111111' ? 500 : 900, 'loser keeps what is left');
// The winner is told the payout and the rake in Persian.
const winnerClient = winnerId === 'test-a1111111' ? a : b;
const notice = await winnerClient.waitFor(
  (m) => m.type === 'profile' && typeof m.coinsNotice === 'string' && m.coinsNotice.includes('حق میز'),
  5000,
  'settle notice with rake',
);
assert.match(notice.coinsNotice, /\+180 سکه بردی! \(۱۰٪ حق میز: 20 سکه\)/, 'notice states payout and rake');
assert.equal(accounts.get(winnerId).wins, 1, 'win is recorded');
assert.equal(accounts.get(winnerId).gamesPlayed, 1);
assert.equal(accounts.get(loserId).losses, 1);
assert.ok(accounts.get(winnerId).achievements['first-win'], 'first-win achievement');
assert.ok(accounts.get(winnerId).achievements['first-table'], 'paid-table achievement');

// --- broke player is refused, in Persian ------------------------------------------
const { client: c } = await identified('رضا', 'test-c3333333');
accounts.charge('test-c3333333', 950); // 1,000 -> 50
c.send({ type: 'create', game: 'shelem', private: false, entryFee: 100, name: 'رضا' });
const refused = await c.waitFor((m) => m.type === 'error', 5000, 'broke player refused');
assert.match(refused.message, /سکهٔ شما برای این میز کافی نیست/, 'refusal is in Persian and explains why');
assert.match(refused.message, /روزانه|ربات/, 'refusal points to a way to earn more');
assert.equal(coins('test-c3333333'), 50, 'refused join takes no coins');

// --- leave before start refunds ------------------------------------------------------
const { client: d } = await identified('مینا', 'test-d4444444');
d.send({ type: 'create', game: 'hokm', private: false, entryFee: 250, name: 'مینا' });
await d.waitFor((m) => m.type === 'joined', 5000, 'D creates a 250-coin table');
assert.equal(coins('test-d4444444'), 750, 'fee deducted on create');
d.send({ type: 'leave' });
await d.waitFor((m) => m.type === 'left', 5000, 'D leaves');
assert.equal(coins('test-d4444444'), 1000, 'leaving before start refunds the fee');

// --- guests without an account still play free tables -------------------------------
const g = new TestClient(wsUrl);
await g.open();
g.send({ type: 'create', game: 'shelem', private: false, entryFee: 0, name: 'مهمان' });
const joinedG = await g.waitFor((m) => m.type === 'joined', 5000, 'guest creates a free table');
assert.equal(joinedG.seat, 0, 'free tables need no account');

g.send({ type: 'leave' });
await g.waitFor((m) => m.type === 'left', 5000, 'guest leaves');
g.send({ type: 'create', game: 'shelem', private: false, entryFee: 100, name: 'مهمان' });
const guestFee = await g.waitFor((m) => m.type === 'error', 5000, 'guest refused a paid table');
assert.match(guestFee.message, /شناسایی/, 'paid tables require an account');

// --- leaderboard endpoint ---------------------------------------------------------
const lbRes = await fetch(`http://127.0.0.1:${port}/api/leaderboard`);
assert.equal(lbRes.status, 200, 'leaderboard answers 200');
const board = await lbRes.json();
assert.ok(Array.isArray(board), 'leaderboard is a list');
assert.ok(board.length >= 1, 'the match winner is on the board');
assert.equal(board[0].wins, 1, 'top of the board has 1 win');
assert.ok('name' in board[0] && 'level' in board[0] && 'gamesPlayed' in board[0], 'board rows carry name/level/wins/gamesPlayed');
assert.ok(board.length <= 20, 'at most 20 rows');

for (const cl of [a, b, c, d, g]) cl.close();
await close();
rmSync(dataDir, { recursive: true, force: true });
console.log('Coins e2e OK: daily, ads, shop, entry fees, pot payout, broke refusal, leave refund, guests.');
