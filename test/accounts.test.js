// Accounts + coins unit tests: new account, daily streak, shop, ads,
// match settlement. Dates are injected as strings so the streak logic
// is deterministic. Run with: node test/accounts.test.js
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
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
assert.equal(p.diamonds, 0, 'new account starts with 0 diamonds');
assert.equal(p.xp, 0);
assert.deepEqual(p.shop.owned, ['back-classic', 'felt-classic', 'avatar-classic']);
assert.equal(p.shop.back, 'back-classic');
assert.equal(p.shop.avatar, 'avatar-classic', 'default avatar is avatar-classic');
assert.equal(p.boost, null, 'no boost at start');
assert.equal(p.stickers.vipUntil, 0, 'no VIP sticker pack at start');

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
assert.equal(store.get('player-a1b2c3d4').diamonds, 10, 'day 7 of the streak grants 10 diamonds');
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

// --- diamonds, avatars, boosts, coin packs, stickers --------------------------------
// A diamond purchase charges diamonds, not coins.
const dia = store.getOrCreate('player-d4e5f6a7', 'نگار');
dia.diamonds = 50;
store.save();
assert.throws(() => store.buyItem('player-d4e5f6a7', 'avatar-crown'), /not enough diamonds/);
assert.equal(store.get('player-d4e5f6a7').diamonds, 50, 'failed diamond purchase changes nothing');
dia.diamonds = 100;
store.save();
const av = store.buyItem('player-d4e5f6a7', 'avatar-crown');
assert.equal(av.bought, true, 'avatar bought with diamonds');
assert.equal(store.get('player-d4e5f6a7').diamonds, 25, '75 diamonds deducted');
assert.equal(store.get('player-d4e5f6a7').coins, START_COINS, 'coins untouched by a diamond purchase');
assert.equal(store.get('player-d4e5f6a7').shop.avatar, 'avatar-crown', 'purchase auto-equips the avatar');
assert.ok(store.get('player-d4e5f6a7').shop.owned.includes('avatar-crown'));

// Avatar equip switches back and forth between owned avatars.
const eqAv = store.equipItem('player-d4e5f6a7', 'avatar-classic');
assert.equal(eqAv.equipped, true);
assert.equal(store.get('player-d4e5f6a7').shop.avatar, 'avatar-classic');
assert.throws(() => store.equipItem('player-d4e5f6a7', 'avatar-lion'), /not owned/);
assert.throws(() => store.equipItem('player-d4e5f6a7', 'boost-x2-5'), /cannot equip/);
// publicProfile exposes diamonds, avatar and the sticker expiry (0 = none).
const prof = store.publicProfile('player-d4e5f6a7');
assert.equal(prof.diamonds, 25);
assert.equal(prof.shop.avatar, 'avatar-classic');
assert.equal(prof.shop.vipStickersUntil, 0, 'no sticker pack yet');
assert.ok(prof.shop.catalog.every((i) => i.currency === 'coins' || i.currency === 'diamonds'));

// Coin packs are bought WITH diamonds and repeat-buy.
const pack1 = store.buyItem('player-d4e5f6a7', 'coins-500');
const pack2 = store.buyItem('player-d4e5f6a7', 'coins-500');
assert.equal(pack1.bought, true);
assert.equal(pack2.bought, true, 'coin packs can be bought again');
assert.equal(store.get('player-d4e5f6a7').diamonds, 21, 'two packs cost 4 diamonds');
assert.equal(store.get('player-d4e5f6a7').coins, START_COINS + 1000, 'two packs credit 1,000 coins');

// The VIP sticker pack sets an expiry 7 days out; the profile exposes it.
const st = store.buyItem('player-d4e5f6a7', 'sticker-vip-7');
assert.equal(st.bought, true);
const vipUntil = store.publicProfile('player-d4e5f6a7').shop.vipStickersUntil;
assert.ok(vipUntil > Date.now(), 'sticker pack is unexpired right after purchase');
assert.ok(vipUntil <= Date.now() + 7 * 24 * 60 * 60 * 1000, 'sticker pack lasts 7 days');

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
assert.equal(res.rake, 40, '10% table rake on a 400 pot');
assert.equal(res.payout, 360, 'payout is the pot minus the rake');
assert.equal(res.share, 180, 'winners split the payout evenly');
assert.equal(s.get('p1aaaaaa').coins, 1000 - 100 + 180, 'winner gets the share back');
assert.equal(s.get('p3cccccc').coins, 1000 - 100 + 180);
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
assert.equal(res2.rake, 40, 'rake is taken even when a winner left');
assert.equal(res2.payout, 360);
assert.equal(s2.get('p1aaaaaa').coins, 1000 - 100 + 360, 'sole remaining winner takes the whole payout');
assert.equal(s2.get('p3cccccc').coins, 900, 'leaver gets nothing back');
assert.equal(s2.get('p3cccccc').gamesPlayed, 1, 'leaver still counts the game played');

// An uneven payout split gives the remainder to the first winner:
// 3 paid seats at 50 = pot 150, rake 15, payout 135, 2 winners →
// share 67 each, first winner takes the 1-coin remainder (68).
const s3 = createAccountsStore({ dataDir: mkdtempSync(join(tmpdir(), 'pasur-settle3-')) });
for (const id of ids) s3.getOrCreate(id, id);
const res3 = s3.settleMatch({
  entryFee: 50,
  winnerTeam: 0,
  seats: [
    { playerId: 'p1aaaaaa', team: 0, paid: true, stillHuman: true },
    { playerId: 'p2bbbbbb', team: 1, paid: true, stillHuman: true },
    { playerId: 'p3cccccc', team: 0, paid: true, stillHuman: true },
    { playerId: 'p4dddddd', team: 1, paid: false, stillHuman: true },
  ],
});
assert.equal(res3.pot, 150, 'pot counts only paid seats');
assert.equal(res3.rake, 15, 'rake is floor(pot × 10%)');
assert.equal(res3.payout, 135);
assert.equal(res3.share, 67, 'share is floor(payout / winners)');
assert.equal(res3.winners[0].amount, 68, 'first winner takes the remainder');
assert.equal(res3.winners[1].amount, 67);
assert.equal(s3.get('p1aaaaaa').coins, 1000 + 68);
assert.equal(s3.get('p3cccccc').coins, 1000 + 67);

// XP boost: ×2 for 5 matches, then it expires.
const s4 = createAccountsStore({ dataDir: mkdtempSync(join(tmpdir(), 'pasur-settle4-')) });
for (const id of ids) s4.getOrCreate(id, id);
assert.throws(() => s4.buyItem('p1aaaaaa', 'boost-x2-5'), /not enough coins/,
  'boost costs 1,200 — p1 only has 1,000');
assert.equal(s4.get('p1aaaaaa').boost, null, 'failed boost purchase sets no boost');
s4.credit('p1aaaaaa', 500);
s4.buyItem('p1aaaaaa', 'boost-x2-5');
assert.deepEqual(s4.get('p1aaaaaa').boost, { mult: 2, matchesLeft: 5 });
const boostSeats = ids.map((id, i) => ({ playerId: id, team: i % 2, paid: true, stillHuman: true }));
for (let m = 0; m < 5; m++) {
  s4.settleMatch({ entryFee: 0, winnerTeam: 0, seats: boostSeats });
}
assert.equal(s4.get('p1aaaaaa').xp, 5 * 40, 'boost doubles win XP for 5 matches');
assert.equal(s4.get('p1aaaaaa').boost, null, 'boost expires after its matches');
assert.equal(s4.get('p2bbbbbb').xp, 5 * 10, 'no boost, no multiplier');
s4.settleMatch({ entryFee: 0, winnerTeam: 0, seats: boostSeats });
assert.equal(s4.get('p1aaaaaa').xp, 5 * 40 + 20, 'sixth match pays normal win XP');

// Leaderboard: top players by wins.
const top = s4.topPlayers(20);
assert.equal(top[0].name, 'p1aaaaaa', 'most wins first');
assert.equal(top[0].wins, 6);
assert.equal(top[0].gamesPlayed, 6);
assert.equal(top[0].level, 3, 'level from XP (240 XP = level 3)');
assert.ok(top.every((t) => 'name' in t && 'level' in t && 'wins' in t && 'gamesPlayed' in t));
assert.deepEqual(s4.topPlayers(2).map((t) => t.name), ['p1aaaaaa', 'p3cccccc'], 'limit is honoured');

// A free match still records results, and failed writes cannot apply a
// debit or award progress twice when the same operation is retried.
const freeSeat = { playerId: p.id, team: 0, paid: false, stillHuman: true };
const beforeWrite = { coins: p.coins, games: p.gamesPlayed, xp: p.xp };
mkdirSync(`${store.file}.tmp`);
assert.throws(() => store.charge(p.id, 100));
assert.throws(() => store.settleMatch({ entryFee: 0, winnerTeam: 0, seats: [freeSeat] }));
assert.deepEqual({ coins: p.coins, games: p.gamesPlayed, xp: p.xp }, beforeWrite);
rmSync(`${store.file}.tmp`, { recursive: true });
store.settleMatch({ entryFee: 0, winnerTeam: 0, seats: [freeSeat] });
assert.equal(p.gamesPlayed, beforeWrite.games + 1);
assert.equal(p.coins, beforeWrite.coins);

// Persistence: a fresh store on the same dir sees the same players.
const reopened = createAccountsStore({ dataDir: dir });
assert.equal(reopened.get('player-a1b2c3d4').coins, store.get('player-a1b2c3d4').coins);
assert.equal(reopened.get('player-a1b2c3d4').daily.streak, 1);

rmSync(dir, { recursive: true, force: true });
console.log('Accounts tests OK: new account, daily streak, ads, shop, settlement, persistence.');
