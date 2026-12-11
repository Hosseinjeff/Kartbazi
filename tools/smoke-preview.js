// Smoke-test the built pasur-preview-single.html in Node with a minimal
// DOM stub (same approach as test/ui-smoke.js, extended with click
// listeners so the human flow can be driven). Extracts each embedded game
// doc's bundled <script>, syntax-checks it as a classic script (.cjs),
// runs it in a vm context, lets the bot turns run, asserts the game
// actually reaches play — and for Shelem drives the full human-bidder
// flow (bid 165 -> discard 4 -> lead) and asserts the first led card
// sets the trump on the badge (regression: the driver used to crash
// there and the game froze). Run with: node tools/smoke-preview.js
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'pasur-preview-single.html'), 'utf8');

const gamesIdx = html.indexOf('var GAMES = ');
if (gamesIdx === -1) throw new Error('no var GAMES in preview');
const semiIdx = html.indexOf(';\n', gamesIdx);
const games = JSON.parse(html.slice(gamesIdx + 'var GAMES = '.length, semiIdx));

class FakeEl {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = { add() {}, remove() {}, toggle() {} };
    this._listeners = {};
    this._innerHTML = '';
    this.textContent = '';
    this.disabled = false;
    this.hidden = false;
  }
  set innerHTML(v) { this._innerHTML = v; if (v === '') this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(child) { this.children.push(child); return child; }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  setAttribute() {}
  click() { for (const fn of (this._listeners.click || [])) fn(); }
  remove() {}
}

function makeDoc() {
  const byId = new Map();
  const doc = {
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, new FakeEl());
      return byId.get(id);
    },
    createElement() { return new FakeEl(); },
    createTextNode(text) { const el = new FakeEl(); el.textContent = text; return el; },
  };
  return { doc, byId };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const v = fn();
    if (v) return v;
    await sleep(150);
  }
  throw new Error('timeout waiting for ' + label);
}

const checks = {
  // Status is now the turn banner / short prompt (no bot-play sentences):
  // bidding prompt, discard prompt, or the human's turn banner.
  shelem: /پیشنهاد|دور بریزید|نوبت شماست|پاس/,
  hokm: /حکم|حاکم|نوبت شماست/,
};

for (const key of ['shelem', 'hokm']) {
  const docHtml = games[key];
  const s = docHtml.indexOf('<script>');
  const e = docHtml.lastIndexOf('</script>');
  if (s === -1 || e === -1) throw new Error(`${key}: no bundled script in doc`);
  const bundle = docHtml.slice(s + '<script>'.length, e);
  const tmpPath = join('/tmp', `preview-${key}-bundle.cjs`);
  writeFileSync(tmpPath, bundle, 'utf8');
  execFileSync('node', ['--check', tmpPath], { stdio: 'inherit' });
  console.log(`${key}: node --check OK (${bundle.length} chars)`);

  const { doc, byId } = makeDoc();
  const ctx = vm.createContext({
    document: doc,
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    Promise, Math, JSON, Object, Array, String, Number, Boolean,
    Error, TypeError, RangeError, Set, Map, WeakMap, Symbol,
    Date, RegExp, parseInt, parseFloat, isNaN, isFinite,
  });
  vm.runInContext(bundle, ctx, { filename: `preview-${key}.cjs` });
  await sleep(6000);
  const status = byId.get('status');
  const text = status ? status.textContent : '';
  console.log(`${key}: status after 6s: «${text}»`);
  if (!checks[key].test(text)) {
    throw new Error(`${key}: game did not reach play (status: «${text}»)`);
  }
  console.log(`${key}: reached play OK`);

  if (key === 'hokm') {
    // Hand must be sorted like the video: suit groups H, S, D, C,
    // ascending rank inside each group (never mixed up).
    const handCards = byId.get('hand0').children
      .map((c) => c.dataset.card)
      .filter(Boolean);
    if (handCards.length < 5) throw new Error(`preview: hokm hand has ${handCards.length} cards`);
    const order = { H: 0, S: 1, D: 2, C: 3 };
    let prevSuit = -1;
    let prevRank = 0;
    for (const id of handCards) {
      const suit = id.slice(-1);
      const rank = Number(id.slice(0, -1));
      const so = order[suit];
      if (so < prevSuit || (so === prevSuit && rank < prevRank)) {
        throw new Error(`preview: hokm hand not sorted like the video: ${handCards.join(' ')}`);
      }
      if (so !== prevSuit) prevRank = 0; // new suit group: rank restarts
      prevSuit = so;
      prevRank = rank;
    }
    console.log(`hokm: preview hand sorted like the video (${handCards.length} cards): ${handCards.join(' ')}`);
  }

  if (key === 'shelem') {
    // Drive the human-bidder flow end to end in the preview bundle.
    const bidPanel = byId.get('bidPanel');
    const bidBtns = await waitFor(
      () => {
        const b = bidPanel.children.filter((c) => /شلم|پیشنهاد/.test(c.textContent || ''));
        return b.length ? b : null;
      },
      20000, 'preview bid buttons',
    );
    const shelemBtn = bidBtns.find((b) => b.textContent.includes('شلم'));
    shelemBtn.click();
    await sleep(400);
    for (let i = 0; i < 4; i++) {
      const hand = byId.get('hand0').children;
      if (!hand.length) throw new Error('preview: hand0 empty during discard');
      hand[i].click();
      await sleep(50);
    }
    const discardPanel = byId.get('discardPanel');
    const confirm = await waitFor(
      () => discardPanel.children.find((c) => (c.textContent || '').includes('زمین')),
      5000, 'preview discard confirm',
    );
    confirm.click();
    await sleep(400);
    const hand = byId.get('hand0').children;
    const first = hand[0];
    const ledCard = first.dataset.card;
    first.click(); // tap 1: select
    await sleep(100);
    const same = byId.get('hand0').children.find((c) => c.dataset.card === ledCard);
    if (!same) throw new Error('preview: led card vanished after select');
    same.click(); // tap 2: play — trump must be set, no crash
    await sleep(500);
    const badgeSuit = byId.get('trumpBadgeSuit').textContent || '';
    const ledSuitSymbol = { S: '♠', H: '♥', D: '♦', C: '♣' }[ledCard.slice(-1)];
    if (badgeSuit !== ledSuitSymbol) {
      throw new Error(`preview: trump badge shows «${badgeSuit}», led card ${ledCard} (expected ${ledSuitSymbol})`);
    }
    console.log(`shelem: preview trump flow OK — led ${ledCard}, badge ${badgeSuit}`);
  }
}
console.log('Preview smoke OK: both games open and play vs bots; Shelem trump flow verified.');
