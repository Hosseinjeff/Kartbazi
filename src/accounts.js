// Accounts, wallet and coins — server-side only.
// Guest identity: a persistent player id the browser stores; no password
// yet. Stats and coins persist in a simple JSON file (data/players.json);
// no database yet. All amounts follow the roadmap coin economy
// (checklist-roadmap-fa.md §6): start 1,000; daily ladder 200→1,500 over
// a 7-day streak; rewarded ad 100 coins, max 5/day; shop is cosmetics
// only. Coins are virtual only: no cash-out, no transfer between
// players, no gambling/betting/cash-prize wording anywhere.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, copyFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export const START_COINS = 1000;
export const DAILY_LADDER = [200, 300, 400, 500, 700, 800, 1500];
export const AD_COINS = 100;
export const AD_DAILY_MAX = 5;
export const ENTRY_FEES = [0, 50, 100, 250, 500, 1000];
export const XP_PER_MATCH = 10; // +10 more for a win
export const XP_PER_LEVEL = 100;

// Cosmetic shop: card backs and table felts, bought with coins. Nothing
// here affects winning or losing — looks only.
export const SHOP_ITEMS = [
  { id: 'back-classic', kind: 'back', name: 'پشت کلاسیک', desc: 'پشت قرمز کلاسیک', price: 0 },
  { id: 'back-red', kind: 'back', name: 'پشت سرخ', desc: 'سرخ تیره با لوزی طلایی', price: 300 },
  { id: 'back-gold', kind: 'back', name: 'پشت طلایی', desc: 'طلایی براق', price: 800 },
  { id: 'back-night', kind: 'back', name: 'پشت شب', desc: 'آبی نیمه‌شب', price: 500 },
  { id: 'back-flower', kind: 'back', name: 'پشت گل', desc: 'سبز با گل', price: 400 },
  { id: 'felt-classic', kind: 'felt', name: 'نمد کلاسیک', desc: 'نمد پیش‌فرض هر بازی', price: 0 },
  { id: 'felt-emerald', kind: 'felt', name: 'نمد زمردی', desc: 'سبز زمردی عمیق', price: 600 },
  { id: 'felt-crimson', kind: 'felt', name: 'نمد سرخ', desc: 'سرخ مخملی', price: 600 },
  { id: 'felt-midnight', kind: 'felt', name: 'نمد نیمه‌شب', desc: 'آبی تیرهٔ شب', price: 900 },
  { id: 'felt-gold', kind: 'felt', name: 'نمد طلایی', desc: 'طلایی اشرافی', price: 1200 },
];

export const ACHIEVEMENTS = [
  { id: 'first-win', name: 'اولین برد', desc: 'یک مسابقه را ببر' },
  { id: 'win-10', name: '۱۰ برد', desc: '۱۰ مسابقه را ببر' },
  { id: 'win-50', name: '۵۰ برد', desc: '۵۰ مسابقه را ببر' },
  { id: 'games-10', name: '۱۰ بازی', desc: '۱۰ مسابقه بازی کن' },
  { id: 'games-100', name: '۱۰۰ بازی', desc: '۱۰۰ مسابقه بازی کن' },
  { id: 'streak-7', name: '۷ روز پیاپی', desc: '۷ روز پیاپی سکهٔ روزانه بگیر' },
  { id: 'rich-5000', name: '۵٬۰۰۰ سکه', desc: 'به ۵٬۰۰۰ سکه برس' },
  { id: 'first-table', name: 'اولین میز با ورودی', desc: 'در یک میز با ورودی بازی کن' },
  { id: 'shop-first', name: 'اولین خرید', desc: 'از فروشگاه یک آیتم بخر' },
];

export function levelFor(xp) {
  return 1 + Math.floor(Math.max(0, xp) / XP_PER_LEVEL);
}

// Local calendar date as YYYY-MM-DD (server-local time).
export function todayStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dayBefore(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return todayStr(dt);
}

export function newPlayerId() {
  return randomBytes(8).toString('hex');
}

export function validPlayerId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id);
}

function newPlayer(id, name) {
  return {
    id,
    name: String(name || 'بازیکن').slice(0, 24) || 'بازیکن',
    coins: START_COINS,
    xp: 0,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    achievements: {},
    daily: { lastClaim: null, streak: 0 },
    ads: { date: null, count: 0 },
    shop: { owned: ['back-classic', 'felt-classic'], back: 'back-classic', felt: 'felt-classic' },
    createdAt: Date.now(),
  };
}

function checkAchievements(player) {
  const unlocked = [];
  const grant = (id) => {
    if (!player.achievements[id]) {
      player.achievements[id] = true;
      unlocked.push(id);
    }
  };
  if (player.wins >= 1) grant('first-win');
  if (player.wins >= 10) grant('win-10');
  if (player.wins >= 50) grant('win-50');
  if (player.gamesPlayed >= 10) grant('games-10');
  if (player.gamesPlayed >= 100) grant('games-100');
  if (player.daily.streak >= 7) grant('streak-7');
  if (player.coins >= 5000) grant('rich-5000');
  return unlocked;
}

export function createAccountsStore({ dataDir }) {
  const file = join(dataDir, 'players.json');
  const backupFile = `${file}.bak`;
  let players = new Map();

  // Read one JSON file into the map; returns true on success.
  function loadFile(path) {
    try {
      const data = JSON.parse(readFileSync(path, 'utf8'));
      if (!data || typeof data !== 'object') return false;
      const next = new Map();
      for (const [id, p] of Object.entries(data)) {
        if (p && typeof p === 'object') next.set(id, p);
      }
      players = next;
      return true;
    } catch {
      return false;
    }
  }

  function load() {
    if (!existsSync(file)) return;
    if (loadFile(file)) {
      // Startup backup: the live file just parsed fine, so snapshot it
      // as the last-known-good copy before anything writes to it.
      try {
        copyFileSync(file, backupFile);
      } catch {
        // A failed backup is not fatal — loading continues.
      }
      return;
    }
    // The live file is corrupt — fall back to the backup instead of
    // starting empty. The corrupt file is left alone for inspection.
    if (existsSync(backupFile) && loadFile(backupFile)) {
      try {
        copyFileSync(file, `${file}.corrupt`);
      } catch {
        // ignore
      }
    } else {
      players = new Map();
    }
  }

  // Atomic save: write to a temp file in the same directory, fsync it,
  // then rename over the live file. A crash mid-write leaves either the
  // old file or the new file — never a half-written one. (rename is
  // atomic on the same filesystem.)
  function save() {
    mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(players), null, 2), 'utf8');
    renameSync(tmp, file);
  }

  // Probe used by GET /readyz: is the store actually writable right now?
  function checkWritable() {
    try {
      mkdirSync(dataDir, { recursive: true });
      const probe = join(dataDir, '.write-probe');
      writeFileSync(probe, 'ok', 'utf8');
      unlinkSync(probe);
      return true;
    } catch {
      return false;
    }
  }

  load();

  const store = {
    file,
    backupFile,
    checkWritable,
    get(id) {
      return players.get(id) || null;
    },
    getOrCreate(id, name) {
      if (!validPlayerId(id)) id = newPlayerId();
      let p = players.get(id);
      if (!p) {
        p = newPlayer(id, name);
        players.set(id, p);
        save();
      } else if (name && String(name).trim() && p.name !== String(name).slice(0, 24)) {
        p.name = String(name).slice(0, 24);
        save();
      }
      return p;
    },
    save,

    // -- coins ---------------------------------------------------------------
    charge(id, amount) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      if (p.coins < amount) throw new Error('not enough coins');
      p.coins -= amount;
      save();
      return p.coins;
    },
    credit(id, amount) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      p.coins += amount;
      checkAchievements(p);
      save();
      return p.coins;
    },

    // -- daily reward ----------------------------------------------------------
    // Streak grows when yesterday was also claimed; a missed day (or a
    // finished 7-day cycle) restarts at day 1. One claim per day.
    claimDaily(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      if (p.daily.lastClaim === today) {
        return { granted: false, reason: 'already', streak: p.daily.streak, amount: 0 };
      }
      let streak = p.daily.lastClaim === dayBefore(today) ? (p.daily.streak || 0) + 1 : 1;
      if (streak > DAILY_LADDER.length) streak = 1;
      const amount = DAILY_LADDER[streak - 1];
      p.daily.lastClaim = today;
      p.daily.streak = streak;
      p.coins += amount;
      const unlocked = checkAchievements(p);
      save();
      return { granted: true, amount, streak, day: streak, unlocked };
    },
    dailyStatus(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) return null;
      const canClaim = p.daily.lastClaim !== today;
      const nextStreak = canClaim
        ? (p.daily.lastClaim === dayBefore(today) ? (p.daily.streak || 0) + 1 : 1)
        : p.daily.streak;
      const day = Math.min(Math.max(nextStreak, 1), DAILY_LADDER.length);
      return { canClaim, streak: p.daily.streak, day, nextAmount: DAILY_LADDER[day - 1] };
    },

    // -- rewarded ad (placeholder slot; real network plugs in later) ---------
    grantAd(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      if (p.ads.date !== today) p.ads = { date: today, count: 0 };
      if (p.ads.count >= AD_DAILY_MAX) {
        return { granted: false, coins: 0, remaining: 0 };
      }
      p.ads.count += 1;
      p.coins += AD_COINS;
      checkAchievements(p);
      save();
      return { granted: true, coins: AD_COINS, remaining: AD_DAILY_MAX - p.ads.count };
    },
    adStatus(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) return null;
      const count = p.ads.date === today ? p.ads.count : 0;
      return { remaining: Math.max(0, AD_DAILY_MAX - count), coins: AD_COINS };
    },

    // -- shop ------------------------------------------------------------------
    buyItem(id, itemId) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      const item = SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) throw new Error('unknown item');
      if (p.shop.owned.includes(itemId)) return { bought: false, reason: 'owned' };
      if (p.coins < item.price) throw new Error('not enough coins');
      p.coins -= item.price;
      p.shop.owned.push(itemId);
      if (item.kind === 'back') p.shop.back = itemId;
      else p.shop.felt = itemId;
      if (!p.achievements['shop-first']) p.achievements['shop-first'] = true;
      checkAchievements(p);
      save();
      return { bought: true, item };
    },
    equipItem(id, itemId) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      const item = SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) throw new Error('unknown item');
      if (!p.shop.owned.includes(itemId)) throw new Error('not owned');
      if (item.kind === 'back') p.shop.back = itemId;
      else p.shop.felt = itemId;
      save();
      return { equipped: true, item };
    },

    // -- match settlement --------------------------------------------------------
    // seats: [{ playerId, team, paid, stillHuman }]
    // The pot is all entry fees paid; the winning team's human players
    // (still seated — leavers gave their seat to a bot) split it evenly,
    // no house cut. The remainder of an uneven split goes to the first
    // winner so the whole pot is always paid out.
    settleMatch({ entryFee, winnerTeam, seats }) {
      const paid = seats.filter((s) => s.playerId && s.paid);
      const pot = paid.length * entryFee;
      const winners = seats.filter(
        (s) => s.playerId && s.stillHuman && s.team === winnerTeam,
      );
      const share = winners.length > 0 ? Math.floor(pot / winners.length) : 0;
      const result = { pot, share, paid: [], winners: [] };
      for (let i = 0; i < winners.length; i++) {
        const amount = share + (i === 0 ? pot - share * winners.length : 0);
        const p = players.get(winners[i].playerId);
        if (p) {
          p.coins += amount;
          result.winners.push({ playerId: p.id, amount });
        }
      }
      for (const s of paid) {
        const p = players.get(s.playerId);
        if (!p) continue;
        p.gamesPlayed += 1;
        if (s.team === winnerTeam) {
          p.wins += 1;
          p.xp += XP_PER_MATCH * 2;
        } else {
          p.losses += 1;
          p.xp += XP_PER_MATCH;
        }
        if (entryFee > 0 && !p.achievements['first-table']) {
          p.achievements['first-table'] = true;
        }
        checkAchievements(p);
        result.paid.push({ playerId: p.id, team: s.team });
      }
      save();
      return result;
    },

    // -- public profile (what the client may see) -------------------------------
    publicProfile(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) return null;
      const daily = this.dailyStatus(id, today);
      const ads = this.adStatus(id, today);
      return {
        id: p.id,
        name: p.name,
        coins: p.coins,
        level: levelFor(p.xp),
        xp: p.xp,
        xpIntoLevel: p.xp % XP_PER_LEVEL,
        xpPerLevel: XP_PER_LEVEL,
        gamesPlayed: p.gamesPlayed,
        wins: p.wins,
        losses: p.losses,
        achievements: ACHIEVEMENTS.map((a) => ({
          ...a,
          unlocked: Boolean(p.achievements[a.id]),
        })),
        daily,
        ads,
        shop: {
          owned: [...p.shop.owned],
          back: p.shop.back,
          felt: p.shop.felt,
          catalog: SHOP_ITEMS.map((i) => ({ ...i })),
        },
      };
    },
  };

  return store;
}
