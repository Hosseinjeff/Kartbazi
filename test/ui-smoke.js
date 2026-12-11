// UI smoke test: imports the browser drivers in Node with a DOM stub
// populated from the actual game pages, so missing markup IDs fail loudly.
// Run with: node test/ui-smoke.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
