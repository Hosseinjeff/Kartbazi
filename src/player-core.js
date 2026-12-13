// Same account rules for the Node store and the isolated local practice sandbox.
// In multiplayer, only the server can call these methods on real accounts.
import { clubOperations, countMatch, initializeSocial } from './community.js';
export const START_COINS = 1000;
export const DAILY_LADDER = [200, 300, 400, 500, 700, 800, 1500];
export const AD_COINS = 100;
export const AD_DAILY_MAX = 5;
export const ENTRY_FEES = [0, 50, 100, 250, 500, 1000];
export const XP_PER_MATCH = 10; // +10 more for a win
export const XP_PER_LEVEL = 100;
export const RAKE_RATE = 0.10; // 10% of every table pot stays with the house
export const DAY7_DIAMONDS = 10; // day 7 of the daily streak also grants diamonds

// Cosmetic shop: card backs and table felts, bought with coins. Nothing
// here affects winning or losing — looks only. Kinds: 'back' | 'felt' |
// 'avatar' | 'boost' | 'coins' | 'sticker'. `currency` is 'coins' or
// 'diamonds' (default 'coins'). Luxury items cost a lot (25,000–100,000
// coins or 25–100 diamonds) so they effectively need a future in-app
// purchase; cheap items (300–1,200) stay too. 'coins' packs are bought
// WITH diamonds and are repeat-buy; 'boost' multiplies XP for a number
// of matches; 'sticker' is the VIP sticker pack for a number of days.
export const SHOP_ITEMS = [
  { id: 'back-classic', kind: 'back', name: 'پشت کلاسیک', desc: 'نقش سرمه‌ای کلاسیک', price: 0, currency: 'coins' },
  { id: 'back-red', kind: 'back', name: 'پشت سرخ', desc: 'سرخ تیره با لوزی طلایی', price: 300, currency: 'coins' },
  { id: 'back-gold', kind: 'back', name: 'پشت طلایی', desc: 'طلایی براق', price: 800, currency: 'coins' },
  { id: 'back-night', kind: 'back', name: 'پشت شب', desc: 'آبی نیمه‌شب', price: 500, currency: 'coins' },
  { id: 'back-flower', kind: 'back', name: 'پشت گل', desc: 'سبز با گل', price: 400, currency: 'coins' },
  { id: 'back-royal', kind: 'back', name: 'پشت سلطنتی', desc: 'طلایی و قرمز سلطنتی', price: 25000, currency: 'coins' },
  { id: 'back-diamond', kind: 'back', name: 'پشت الماسی', desc: 'الماسی براق', price: 50, currency: 'diamonds' },
  { id: 'felt-classic', kind: 'felt', name: 'نمد کلاسیک', desc: 'نمد پیش‌فرض هر بازی', price: 0, currency: 'coins' },
  { id: 'felt-emerald', kind: 'felt', name: 'نمد زمردی', desc: 'سبز زمردی عمیق', price: 600, currency: 'coins' },
  { id: 'felt-crimson', kind: 'felt', name: 'نمد سرخ', desc: 'سرخ مخملی', price: 600, currency: 'coins' },
  { id: 'felt-midnight', kind: 'felt', name: 'نمد نیمه‌شب', desc: 'آبی تیرهٔ شب', price: 900, currency: 'coins' },
  { id: 'felt-gold', kind: 'felt', name: 'نمد طلایی', desc: 'طلایی اشرافی', price: 1200, currency: 'coins' },
  { id: 'felt-royal', kind: 'felt', name: 'نمد سلطنتی', desc: 'سرخ سلطنتی با گلدوزی طلایی', price: 100000, currency: 'coins' },
  { id: 'felt-diamond', kind: 'felt', name: 'نمد الماسی', desc: 'نمد سیاه با الماس', price: 100, currency: 'diamonds' },
  { id: 'avatar-classic', kind: 'avatar', name: 'آواتار کلاسیک', desc: 'آواتار پیش‌فرض', price: 0, currency: 'coins' },
  { id: 'avatar-fox', kind: 'avatar', name: 'پیر دانا', desc: 'پیر خردمند با دستار زرین', price: 500, currency: 'coins' },
  { id: 'avatar-lion', kind: 'avatar', name: 'بانوی دربار', desc: 'بانوی دربار با تاج فیروزه', price: 1500, currency: 'coins' },
  { id: 'avatar-royal', kind: 'avatar', name: 'آواتار سلطنتی', desc: 'شاه با تاج زرین', price: 50000, currency: 'coins' },
  { id: 'avatar-crown', kind: 'avatar', name: 'آواتار تاج الماس', desc: 'شاهزاده با نشان تاج الماس', price: 75, currency: 'diamonds' },
  { id: 'boost-x2-5', kind: 'boost', name: 'تقویت تجربه ×۲', desc: '۵ مسابقه تجربه دو برابر', price: 1200, currency: 'coins', matches: 5, mult: 2 },
  { id: 'boost-x3-10', kind: 'boost', name: 'تقویت تجربه ×۳', desc: '۱۰ مسابقه تجربه سه برابر', price: 25, currency: 'diamonds', matches: 10, mult: 3 },
  { id: 'coins-500', kind: 'coins', name: 'بسته ۵۰۰ سکه', desc: '۵۰۰ سکه با الماس', price: 2, currency: 'diamonds', coins: 500 },
  { id: 'coins-2000', kind: 'coins', name: 'بسته ۲٬۰۰۰ سکه', desc: '۲٬۰۰۰ سکه با الماس', price: 8, currency: 'diamonds', coins: 2000 },
  { id: 'coins-5000', kind: 'coins', name: 'بسته ۵٬۰۰۰ سکه', desc: '۵٬۰۰۰ سکه با الماس', price: 20, currency: 'diamonds', coins: 5000 },
  { id: 'diamonds-5', kind: 'diamonds', name: '۵ الماس', desc: 'کیسهٔ فیروزه', price: 1500, currency: 'coins', diamonds: 5 },
  { id: 'diamonds-20', kind: 'diamonds', name: '۲۰ الماس', desc: 'صندوق فیروزه', price: 5500, currency: 'coins', diamonds: 20 },
  { id: 'diamonds-60', kind: 'diamonds', name: '۶۰ الماس', desc: 'گنج فیروزه', price: 15500, currency: 'coins', diamonds: 60 },
  { id: 'vip-7', kind: 'vip', name: 'عضویت ویژهٔ ۷ روزه', desc: 'قاب زرین، نشان ویژه و شکلک‌های مهمان', price: 10, currency: 'diamonds', days: 7 },
  { id: 'vip-30', kind: 'vip', name: 'عضویت ویژهٔ ۳۰ روزه', desc: 'قاب زرین، نشان ویژه و شکلک‌های مهمان', price: 35, currency: 'diamonds', days: 30 },
  { id: 'sticker-vip-7', kind: 'sticker', name: 'بستهٔ شکلک ویژه', desc: 'شکلک‌های ویژه برای ۷ روز', price: 1000, currency: 'coins', days: 7 },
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
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2,'0')).join('');
}

export function validPlayerId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(id);
}

function newPlayer(id, name) {
  return {
    id,
    name: String(name || 'بازیکن').slice(0, 24) || 'بازیکن',
    coins: START_COINS,
    diamonds: 0,
    xp: 0,
    gamesPlayed: 0,
    wins: 0,
    losses: 0,
    achievements: {},
    daily: { lastClaim: null, streak: 0 },
    ads: { date: null, count: 0 },
    shop: { owned: ['back-classic', 'felt-classic', 'avatar-classic'], back: 'back-classic', felt: 'felt-classic', avatar: 'avatar-classic' },
    boost: null, // { mult, matchesLeft } while an XP boost is active
    stickers: { vipUntil: 0 }, // timestamp (ms) until the VIP sticker pack expires
    createdAt: Date.now(),
  };
}

// Records saved before 0.7.0 lack the new fields; fill them in so old
// players.json files keep working without a migration step.
export function normalizePlayer(p) {
  initializeSocial(p);
  if (p.diamonds === undefined) p.diamonds = 0;
  if (!p.shop) p.shop = { owned: [], back: 'back-classic', felt: 'felt-classic', avatar: 'avatar-classic' };
  if (!Array.isArray(p.shop.owned)) p.shop.owned = [];
  for (const def of ['back-classic', 'felt-classic', 'avatar-classic']) {
    if (!p.shop.owned.includes(def)) p.shop.owned.push(def);
  }
  if (!p.shop.back) p.shop.back = 'back-classic';
  if (!p.shop.felt) p.shop.felt = 'felt-classic';
  if (!p.shop.avatar) p.shop.avatar = 'avatar-classic';
  if (p.boost === undefined) p.boost = null;
  if (!p.stickers || typeof p.stickers.vipUntil !== 'number') p.stickers = { vipUntil: 0 };
  return p;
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

export function makeWallet({players, save, file, backupFile, checkWritable}) {
  function persist(ids, update) {
    const snapshot = [...new Set(ids)].map((id) => {
      const current = players.get(id);
      return [id, current, current && structuredClone(current)];
    });
    try {
      const result = update();
      save();
      return result;
    } catch (error) {
      for (const [id, current, previous] of snapshot) {
        if (current) { for (const key of Object.keys(current)) delete current[key]; Object.assign(current, previous); }
        else players.delete(id);
      }
      throw error;
    }
  }

  const community = clubOperations(players, persist, checkAchievements, levelFor);
  const store = {
    ...community,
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
        p = normalizePlayer(newPlayer(id, name));
        persist([id], () => players.set(id, p));
      } else if (name && String(name).trim() && p.name !== String(name).slice(0, 24)) {
        persist([id], () => { p.name = String(name).slice(0, 24); });
      }
      return p;
    },
    save,

    // -- coins ---------------------------------------------------------------
    charge(id, amount) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('invalid amount');
      if (p.coins < amount) throw new Error('not enough coins');
      return persist([id], () => { p.coins -= amount; return p.coins; });
    },
    credit(id, amount) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('invalid amount');
      return persist([id], () => {
        p.coins += amount;
        checkAchievements(p);
        return p.coins;
      });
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
      // Day 7 of the streak also grants diamonds (on top of the coins).
      const diamonds = streak === DAILY_LADDER.length ? DAY7_DIAMONDS : 0;
      return persist([id], () => {
        p.daily.lastClaim = today;
        p.daily.streak = streak;
        p.coins += amount;
        p.diamonds += diamonds;
        const unlocked = checkAchievements(p);
        return { granted: true, amount, streak, day: streak, unlocked, diamonds };
      });
    },
    dailyStatus(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) return null;
      const canClaim = p.daily.lastClaim !== today;
      const nextStreak = canClaim
        ? (p.daily.lastClaim === dayBefore(today) ? (p.daily.streak || 0) + 1 : 1)
        : p.daily.streak;
      const day = nextStreak > DAILY_LADDER.length ? 1 : Math.max(nextStreak, 1);
      return {
        canClaim,
        streak: p.daily.streak,
        day,
        nextAmount: DAILY_LADDER[day - 1],
        nextDiamonds: day === DAILY_LADDER.length ? DAY7_DIAMONDS : 0,
      };
    },

    // -- rewarded ad (placeholder slot; real network plugs in later) ---------
    grantAd(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      return persist([id], () => {
        if (p.ads.date !== today) p.ads = { date: today, count: 0 };
        if (p.ads.count >= AD_DAILY_MAX) {
          return { granted: false, coins: 0, remaining: 0 };
        }
        p.ads.count += 1;
        p.coins += AD_COINS;
        checkAchievements(p);
        return { granted: true, coins: AD_COINS, remaining: AD_DAILY_MAX - p.ads.count };
      });
    },
    adStatus(id, today = todayStr()) {
      const p = players.get(id);
      if (!p) return null;
      const count = p.ads.date === today ? p.ads.count : 0;
      return { remaining: Math.max(0, AD_DAILY_MAX - count), coins: AD_COINS };
    },

    // -- shop ------------------------------------------------------------------
    // Charges the item's currency ('coins' by default, 'diamonds' for
    // luxury/diamond items). 'coins' packs and 'boost'/'sticker' items are
    // repeat-buy (never 'owned'); backs, felts and avatars are one-time
    // purchases that auto-equip. Buying a boost replaces any active one;
    // buying a sticker pack (re)sets its expiry.
    buyItem(id, itemId) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      const item = SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) throw new Error('unknown item');
      const currency = item.currency || 'coins';
      const repeatable = ['coins','diamonds','boost','sticker','vip'].includes(item.kind);
      if (!repeatable && p.shop.owned.includes(itemId)) {
        return { bought: false, reason: 'owned' };
      }
      return persist([id], () => {
        if (currency === 'diamonds') {
          if ((p.diamonds || 0) < item.price) throw new Error('not enough diamonds');
          p.diamonds -= item.price;
        } else {
          if (p.coins < item.price) throw new Error('not enough coins');
          p.coins -= item.price;
        }
        if (item.kind === 'coins') {
          p.coins += item.coins || 0;
        } else if (item.kind === 'diamonds') {
          p.diamonds += item.diamonds;
        } else if (item.kind === 'vip') {
          p.vipUntil = Math.max(p.vipUntil, Date.now()) + item.days * 86400000;
          p.stickers.vipUntil = Math.max(p.stickers.vipUntil, p.vipUntil);
        } else if (item.kind === 'boost') {
          p.boost = { mult: item.mult, matchesLeft: item.matches };
        } else if (item.kind === 'sticker') {
          p.stickers = { vipUntil: Math.max(Date.now(),p.stickers.vipUntil) + (item.days || 7) * 24 * 60 * 60 * 1000 };
        } else {
          p.shop.owned.push(itemId);
          if (item.kind === 'back') p.shop.back = itemId;
          else if (item.kind === 'felt') p.shop.felt = itemId;
          else if (item.kind === 'avatar') p.shop.avatar = itemId;
        }
        if (!p.achievements['shop-first']) p.achievements['shop-first'] = true;
        checkAchievements(p);
        return { bought: true, item };
      });
    },
    equipItem(id, itemId) {
      const p = players.get(id);
      if (!p) throw new Error('unknown player');
      const item = SHOP_ITEMS.find((i) => i.id === itemId);
      if (!item) throw new Error('unknown item');
      if (item.kind !== 'back' && item.kind !== 'felt' && item.kind !== 'avatar') {
        throw new Error('cannot equip');
      }
      if (!p.shop.owned.includes(itemId)) throw new Error('not owned');
      return persist([id], () => {
        if (item.kind === 'back') p.shop.back = itemId;
        else if (item.kind === 'felt') p.shop.felt = itemId;
        else p.shop.avatar = itemId;
        return { equipped: true, item };
      });
    },

    // -- match settlement --------------------------------------------------------
    // seats: [{ playerId, team, paid, stillHuman }]
    // The pot is all entry fees paid. 10% of the pot stays with the house
    // (rake = floor(pot * 0.10)); the rest is the payout, split evenly
    // among the winning team's human players (still seated — leavers gave
    // their seat to a bot). The remainder of an uneven split goes to the
    // first winner so the whole payout is always paid out. An active XP
    // boost multiplies the XP earned and loses one match per match played.
    settleMatch({ entryFee, winnerTeam, seats, game }) {
      const paid = seats.filter((s) => s.playerId && s.paid);
      const pot = paid.length * entryFee;
      const rake = Math.floor(pot * RAKE_RATE);
      const payout = pot - rake;
      const winners = paid.filter((s) => s.stillHuman && s.team === winnerTeam);
      const share = winners.length > 0 ? Math.floor(payout / winners.length) : 0;
      const result = { pot, rake, payout, share, paid: [], winners: [] };
      const sides=community.duelOwners(seats);
      return persist([...seats.map(s=>s.playerId), ...sides.map(p=>p.id)], () => {
        sides.forEach(({group:g},i)=>{
          const against=sides[1-i].group;
          const row=g.duels[against.id]??={name:against.name,games:0,wins:0};
          row.games++; if (i===winnerTeam) row.wins++;
        });
        for (let i = 0; i < winners.length; i++) {
          const amount = share + (i === 0 ? payout - share * winners.length : 0);
          const p = players.get(winners[i].playerId);
          if (p) {
            p.coins += amount;
            result.winners.push({ playerId: p.id, amount });
          }
        }
        for (const s of seats) {
          if (!s.stillHuman && !s.paid) continue;
          const p = players.get(s.playerId);
          if (!p) continue;
          p.gamesPlayed += 1;
          const won = s.stillHuman && s.team === winnerTeam;
          countMatch(p, game, won);
          let xpGain = won ? XP_PER_MATCH * 2 : XP_PER_MATCH;
          if (p.boost && p.boost.matchesLeft > 0) {
            xpGain *= p.boost.mult;
            p.boost.matchesLeft -= 1;
            if (p.boost.matchesLeft <= 0) p.boost = null;
          }
          if (won) {
            p.wins += 1;
            p.xp += xpGain;
          } else {
            p.losses += 1;
            p.xp += xpGain;
          }
          if (entryFee > 0 && !p.achievements['first-table']) {
            p.achievements['first-table'] = true;
          }
          checkAchievements(p);
          if (s.paid) result.paid.push({ playerId: p.id, team: s.team });
        }
        return result;
      });
    },

    // -- leaderboard ---------------------------------------------------------------
    // Top players by wins (most wins first). Public, no auth.
    topPlayers(limit = 20) {
      return [...players.values()]
        .filter((p) => p.gamesPlayed > 0)
        .sort((a, b) => b.wins - a.wins || b.gamesPlayed - a.gamesPlayed)
        .slice(0, limit)
        .map((p) => ({
          name: p.name,
          level: levelFor(p.xp),
          wins: p.wins,
          gamesPlayed: p.gamesPlayed,
        }));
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
        diamonds: p.diamonds || 0,
        level: levelFor(p.xp),
        xp: p.xp,
        xpIntoLevel: p.xp % XP_PER_LEVEL,
        xpPerLevel: XP_PER_LEVEL,
        gamesPlayed: p.gamesPlayed,
        wins: p.wins,
        losses: p.losses,
        code: p.publicCode,
        referred: Boolean(p.referredBy),
        stats: p.stats, claims: p.claims,
        vip: p.vipUntil > Date.now() ? p.vipUntil : 0,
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
          avatar: p.shop.avatar || 'avatar-classic',
          boost: p.boost ? { ...p.boost } : null,
          // 0 when there is no sticker pack or it has expired.
          vipStickersUntil:
            p.stickers && p.stickers.vipUntil > Date.now() ? p.stickers.vipUntil : 0,
          catalog: SHOP_ITEMS.map((i) => ({ currency: 'coins', ...i })),
        },
      };
    },
  };

  return store;
}
