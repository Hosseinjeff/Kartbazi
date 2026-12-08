// Accounts + coins unit tests: new account, daily streak, shop, ads,
// match settlement. Dates are injected as strings so the streak logic
// is deterministic. Run with: node test/accounts.test.js
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AD_COINS,
  AD_DAILY_MAX,
  DAILY_LADDER,
  START_COINS,
  createAccountsStore,
} from '../src/accounts.js';

const dir = mkdtempSync(join(tmpdir(), 'pasur-accounts-'));
const store = createAccountsStore({ dataDir: dir });

// --- new account ---------------------------------------------------------------
const p = store.getOrCreate('player-a1b2c3d4', 'علی');
assert.equal(p.coins, START_COINS, 'new account starts with 1,000 coins');
assert.equal(p.xp, 0);
assert.deepEqual(p.shop.owned, ['back-classic', 'felt-classic']);
assert.equal(p.shop.back, 'back-classic');

// Same id returns the same record; name updates.
const p2 = store.getOrCreate('player-a1b2c3d4', 'علی رضا');
assert.equal(p2.coins, START_COINS);
assert.equal(p2.name, 'علی رضا');

// Unknown id is rejected by charge (no silent account creation on spend).
assert.throws(() => store.charge('no-such-player', 10), /unknown player/);

// --- daily reward ---------------------------------------------------------------
let r = store.claimDaily('player-a1b2c3d4', '2026-12-08');
assert.deepEqual(
  { granted: r.granted, amount: r.amount, streak: r.streak },
  { granted: true, amount: 200, streak: 1 },
  'day 1 of the streak pays 200',
);
assert.equal(store.get('player-a1b2c3d4').coins, START_COINS + 200);

// A second claim on the same day is refused.
r = store.claimDaily('player-a1b2c3d4', '2026-12-08');
assert.equal(r.granted, false, 'daily reward claims once per day');
assert.equal(store.get('player-a1b2c3d4').coins, START_COINS + 200);

// Consecutive days grow the ladder: 300, 400, 500, 700, 800, 1,500.
const expected = [300, 400, 500, 700, 800, 1500];
for (let i = 0; i < expected.length; i++) {
  const day = `2026-12-${String(9 + i).padStart(2, '0')}`;
  r = store.claimDaily('player-a1b2c3d4', day);
  assert.equal(r.granted, true, `claim on ${day}`);
  assert.equal(r.amount, expected[i], `day ${i + 2} pays ${expected[i]}`);
  assert.equal(r.streak, i + 2);
}
assert.equal(
  store.get('player-a1b2c3d4').coins,
  START_COINS + DAILY_LADDER.reduce((a, b) => a + b, 0),
  'full 7-day cycle pays the whole ladder',
);
assert.ok(store.get('player-a1b2c3d4').achievements['streak-7'], '7-day streak achievement unlocks');

// Day 8 starts a new cycle at day 1 (200).
r = store.claimDaily('player-a1b2c3d4', '2026-12-15');
assert.deepEqual({ granted: r.granted, amount: r.amount, streak: r.streak },
  { granted: true, amount: 200, streak: 1 }, 'cycle restarts after day 7');

// A missed day also restarts the streak.
const q = store.getOrCreate('player-b2c3d4e5', 'سارا');
store.claimDaily('player-b2c3d4e5', '2026-12-08');
r = store.claimDaily('player-b2c3d4e5', '2026-12-10'); // skipped the 9th
assert.equal(r.streak, 1, 'a missed day restarts the streak');
assert.equal(r.amount, 200);

// --- rewarded ad (placeholder slot) ----------------------------------------------
const ad = store.grantAd('player-b2c3d4e5', '2026-12-10');
assert.deepEqual(ad, { granted: true, coins: AD_COINS, remaining: AD_DAILY_MAX - 1 });
for (let i = 0; i < AD_DAILY_MAX - 1; i++) store.grantAd('player-b2c3d4e5', '2026-12-10');
const capped = store.grantAd('player-b2c3d4e5', '2026-12-10');
assert.equal(capped.granted, false, 'ads cap at 5 per day');
assert.equal(capped.remaining, 0);
const nextDay = store.grantAd('player-b2c3d4e5', '2026-12-11');
assert.equal(nextDay.granted, true, 'ad cap resets the next day');

// --- shop -------------------------------------------------------------------------
const buyer = store.getOrCreate('player-c3d4e5f6', 'رضا');
// Not enough coins for the gold back (800) after spending down.
store.charge('player-c3d4e5f6', 500); // 1,000 -> 500
assert.throws(() => store.buyItem('player-c3d4e5f6', 'back-gold'), /not enough coins/);
assert.equal(store.get('player-c3d4e5f6').coins, 500, 'failed purchase changes nothing');

const bought = store.buyItem('player-c3d4e5f6', 'back-red');
assert.equal(bought.bought, true);
assert.equal(store.get('player-c3d4e5f6').coins, 200, 'purchase deducts the price');
assert.ok(store.get('player-c3d4e5f6').shop.owned.includes('back-red'));
assert.equal(store.get('player-c3d4e5f6').shop.back, 'back-red', 'purchase auto-equips');
assert.ok(store.get('player-c3d4e5f6').achievements['shop-first'], 'first purchase achievement');

const again = store.buyItem('player-c3d4e5f6', 'back-red');
assert.equal(again.bought, false, 'buying an owned item is a no-op');
assert.equal(store.get('player-c3d4e5f6').coins, 200);

assert.throws(() => store.equipItem('player-c3d4e5f6', 'back-gold'), /not owned/);
const eq = store.equipItem('player-c3d4e5f6', 'back-classic');
assert.equal(eq.equipped, true);
assert.equal(store.get('player-c3d4e5f6').shop.back, 'back-classic');
assert.throws(() => store.buyItem('player-c3d4e5f6', 'no-such-item'), /unknown item/);

// --- match settlement ----------------------------------------------------------------
const s = createAccountsStore({ dataDir: mkdtempSync(join(tmpdir(), 'pasur-settle-')) });
const ids = ['p1aaaaaa', 'p2bbbbbb', 'p3cccccc', 'p4dddddd'];
for (const id of ids) s.getOrCreate(id, id);
for (const id of ids) s.charge(id, 100); // entry fee 100 each, pot 400
const res = s.settleMatch({
  entryFee: 100,
  winnerTeam: 0,
  seats: [
    { playerId: 'p1aaaaaa', team: 0, paid: true, stillHuman: true },
    { playerId: 'p2bbbbbb', team: 1, paid: true, stillHuman: true },
    { playerId: 'p3cccccc', team: 0, paid: true, stillHuman: true },
    { playerId: 'p4dddddd', team: 1, paid: true, stillHuman: true },
  ],
});
assert.equal(res.pot, 400, 'pot is all entry fees');
assert.equal(res.share, 200, 'winners split the pot evenly, no house cut');
assert.equal(s.get('p1aaaaaa').coins, 1000 - 100 + 200, 'winner gets the share back');
assert.equal(s.get('p3cccccc').coins, 1000 - 100 + 200);
assert.equal(s.get('p2bbbbbb').coins, 900, 'loser keeps only what is left');
assert.equal(s.get('p1aaaaaa').wins, 1);
assert.equal(s.get('p1aaaaaa').gamesPlayed, 1);
assert.equal(s.get('p2bbbbbb').losses, 1);
assert.equal(s.get('p1aaaaaa').xp, 20, 'win pays 20 XP');
assert.equal(s.get('p2bbbbbb').xp, 10, 'loss pays 10 XP');
assert.ok(s.get('p1aaaaaa').achievements['first-table'], 'paid table achievement');
assert.ok(s.get('p1aaaaaa').achievements['first-win'], 'first win achievement');

// A leaver's seat (now a bot) gets no payout; the pot still pays out whole.
const s2 = createAccountsStore({ dataDir: mkdtempSync(join(tmpdir(), 'pasur-settle2-')) });
for (const id of ids) s2.getOrCreate(id, id);
for (const id of ids) s2.charge(id, 100);
const res2 = s2.settleMatch({
  entryFee: 100,
  winnerTeam: 0,
  seats: [
    { playerId: 'p1aaaaaa', team: 0, paid: true, stillHuman: true },
    { playerId: 'p2bbbbbb', team: 1, paid: true, stillHuman: true },
    { playerId: 'p3cccccc', team: 0, paid: true, stillHuman: false }, // left mid-match
    { playerId: 'p4dddddd', team: 1, paid: true, stillHuman: true },
  ],
});
assert.equal(res2.pot, 400);
assert.equal(s2.get('p1aaaaaa').coins, 1000 - 100 + 400, 'sole remaining winner takes the whole pot');
assert.equal(s2.get('p3cccccc').coins, 900, 'leaver gets nothing back');
assert.equal(s2.get('p3cccccc').gamesPlayed, 1, 'leaver still counts the game played');

// Persistence: a fresh store on the same dir sees the same players.
const reopened = createAccountsStore({ dataDir: dir });
assert.equal(reopened.get('player-a1b2c3d4').coins, store.get('player-a1b2c3d4').coins);
assert.equal(reopened.get('player-a1b2c3d4').daily.streak, 1);

rmSync(dir, { recursive: true, force: true });
console.log('Accounts tests OK: new account, daily streak, ads, shop, settlement, persistence.');
