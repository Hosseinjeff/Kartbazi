// UI smoke test: imports the browser drivers in Node with a DOM stub
// populated from the actual game pages, so missing markup IDs fail loudly.
// Run with: node test/ui-smoke.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { createDeck } from '../src/shelem.js';
import { rankShort } from '../public/table-ui.js';
import { printCard, suitMark } from '../public/playing-cards.js';
import { fanPose } from '../public/table-motion.js';

// Both indices and the entire pip field must agree with the dealt card.
const designs = new Set();
for (const card of createDeck()) {
  const label = rankShort(card.rank);
  const design = printCard(card, label);
  assert.equal(design.split(`>${label}</text>`).length - 1, 2);
  assert.ok(design.includes(suitMark(card.suit, 12, 33, .85)));
  if (card.rank <= 10 || card.rank === 14) {
    const pips = card.rank === 14 ? 1 : card.rank;
    assert.equal(design.match(/<path /g).length, pips + 2);
  }
  designs.add(design);
}
assert.equal(designs.size, 52);

// Include Shelem's four-card pickup and the selected extremities of the fan.
for (let n = 1; n <= 16; n++) {
  let prev = -Infinity;
  for (let i = 0; i < n; i++) {
    const { x, y, angle } = fanPose(i, n, true);
    const opposite = fanPose(n - i - 1, n, true);
    assert.ok(x > prev && Math.abs(x + opposite.x) < 1e-6);
    assert.equal(y, opposite.y);
    const width = n > 14 ? 21.3 : 24;
    const rad = Math.abs(angle) * Math.PI / 180;
    const edge = Math.abs(x) + width * (.5 * Math.cos(rad) + .69 * 1.42 * Math.sin(rad));
    assert.ok(edge < 50, `selected card ${i + 1} of ${n} must stay in the viewport`);
    prev = x;
  }
}

const pageSources = ['shelem.html', 'hokm.html'].map((name) =>
  readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8'),
);
for (const html of pageSources) {
  assert.doesNotMatch(html, /\bid="(?:scores|matchInfo|newMatchBtn|hint)"|انتخاب بازی/);
  // Corner controls: panel ids exist once and start closed.
  for (const id of ['tableMenuBtn', 'musicBtn', 'settingsBtn', 'settingsPanel', 'musicToggle']) {
    const found = html.match(new RegExp(`\\bid="${id}"`, 'g')) || [];
    assert.equal(found.length, 1, `corner control #${id} must appear exactly once`);
  }
  assert.match(html, /id="tableMenu"[^>]*\bhidden\b/, 'menu panel starts closed');
  assert.match(html, /id="settingsPanel"[^>]*\bhidden\b/, 'settings panel starts closed');
}

class FakeEl {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = {
      add: () => {},
      remove: () => {},
      toggle: () => {},
    };
    this.textContent = '';
    this.innerHTML = '';
    this.disabled = false;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  addEventListener() {}
  setAttribute() {}
}

const byId = new Map();
for (const html of pageSources) {
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    if (!byId.has(id)) byId.set(id, new FakeEl());
  }
}

globalThis.document = {
  getElementById(id) {
    return byId.get(id) || null;
  },
  createElement() {
    return new FakeEl();
  },
};

const which = process.argv[2] || 'both';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (which === 'both' || which === 'shelem') {
  await import('../public/app.js');
  console.log('shelem UI imported OK');
}
if (which === 'both' || which === 'hokm') {
  await import('../public/hokm-app.js');
  console.log('hokm UI imported OK');
}

// Let bot turns run: bidding, kitty/discard, several tricks, trump pick.
await sleep(6000);
console.log('UI smoke OK: drivers ran 6s with no exception.');
