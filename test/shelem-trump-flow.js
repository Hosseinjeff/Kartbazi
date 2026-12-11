// Regression test: Shelem human-bidder flow — the bidder takes the kitty,
// discards 4, leads the first trick, and that first led card MUST set the
// trump (first-lead-sets-trump rule). The driver must not throw when the
// trump is set, the trump badge must show the led suit, and the game must
// advance (bots play the rest of the trick).
// Drives public/app.js in Node with a minimal DOM stub that records click
// listeners (same approach as test/ui-smoke.js, extended with clicks).
// Run: node test/shelem-trump-flow.js
import { readFileSync } from 'node:fs';

class FakeEl {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    this._listeners = {};
    this._innerHTML = '';
    this.textContent = '';
    this.disabled = false;
  }
  set innerHTML(v) { this._innerHTML = v; if (v === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  setAttribute() {}
  click() { for (const fn of (this._listeners.click || [])) fn(); }
}

const byId = new Map();
const shelemMarkup = readFileSync(new URL('../public/shelem.html', import.meta.url), 'utf8');
for (const [, id] of shelemMarkup.matchAll(/\bid="([^"]+)"/g)) byId.set(id, new FakeEl());
globalThis.document = {
  getElementById(id) {
    return byId.get(id) || null;
  },
  createElement(tag) { return new FakeEl(tag); },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'OK: ' : 'FAIL: '}${name}${extra ? ` — ${extra}` : ''}`);
  if (!ok) failures += 1;
}

async function waitFor(fn, timeout, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const v = fn();
    if (v) return v;
    await sleep(150);
  }
  throw new Error('timeout waiting for ' + label);
}

await import('../public/app.js');

// 1. Human bids 165 (Shelem) to win the bid outright.
const bidPanel = byId.get('bidPanel');
const bidBtns = await waitFor(
  () => {
    const b = bidPanel.children.filter((c) => /شلم|پیشنهاد/.test(c.textContent || ''));
    return b.length ? b : null;
  },
  20000, 'bid buttons',
);
const shelemBtn = bidBtns.find((b) => b.textContent.includes('شلم'));
shelemBtn.click();

// 2. Discard 4 distinct cards.
await sleep(400);
for (let i = 0; i < 4; i++) {
  const hand = byId.get('hand0').children;
  if (!hand.length) throw new Error('hand0 empty during discard');
  hand[i].click();
  await sleep(50);
}
const discardPanel = byId.get('discardPanel');
const confirm = await waitFor(
  () => discardPanel.children.find((c) => (c.textContent || '').includes('تأیید')),
  5000, 'discard confirm',
);
confirm.click();
await sleep(400);

// 3. Lead the first card (two-tap: select, then play). The led suit must
// become the trump; the driver must not throw (regression: SUIT_SYMBOL
// was not imported, so render() crashed here and the game froze).
let hand = byId.get('hand0').children;
const first = hand[0];
const ledCard = first.dataset.card;
let crashed = null;
try {
  first.click(); // tap 1: select
} catch (e) { crashed = e; }
check('first tap (select) does not throw', crashed === null, crashed ? crashed.message : '');
await sleep(100);
hand = byId.get('hand0').children;
const same = hand.find((c) => c.dataset.card === ledCard);
check('led card still in hand after select', !!same);
if (same) {
  try {
    same.click(); // tap 2: play — trump is set inside this call
  } catch (e) { crashed = e; }
  check('leading the first card does not throw', crashed === null, crashed ? crashed.message : '');
}

// 4. Trump must now be shown (badge suit), and the game must advance:
// at least one trick completes (tricks chips) within 12s.
await sleep(500);
const badgeSuit = byId.get('trumpBadgeSuit').textContent || '';
const ledSuitSymbol = { S: '♠', H: '♥', D: '♦', C: '♣' }[ledCard.slice(-1)];
check(
  'trump badge shows the led suit',
  badgeSuit === ledSuitSymbol,
  `badge suit: «${badgeSuit}», led card: ${ledCard}`,
);
const FA = { '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9 };
const totalTricks = () => [0, 1, 2, 3].reduce((sum, p) => {
  const t = byId.get('tricks' + p).textContent || '';
  const m = t.match(/[۰-۹0-9]/);
  return sum + (m ? (FA[m[0]] ?? Number(m[0])) : 0);
}, 0);
let advanced = false;
try {
  await waitFor(() => (totalTricks() >= 1 ? true : null), 12000, 'first trick to complete');
  advanced = true;
} catch (e) {
  advanced = false;
}
check('game advanced: first trick completed', advanced, `tricks total: ${totalTricks()}`);

if (failures > 0) {
  console.log(`Shelem trump flow: ${failures} failure(s).`);
  process.exit(1);
}
console.log('Shelem trump flow OK: bidder leads, first card sets trump, game advances.');
