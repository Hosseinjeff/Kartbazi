// UI smoke test: imports the browser drivers in Node with a minimal DOM
// stub, lets the bot turns run for a few seconds, and fails if any render
// or driver step throws. It does not simulate human clicks.
// Run with: node test/ui-smoke.js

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
}

const byId = new Map();
globalThis.document = {
  getElementById(id) {
    if (!byId.has(id)) byId.set(id, new FakeEl());
    return byId.get(id);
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
