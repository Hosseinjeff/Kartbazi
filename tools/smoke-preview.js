// Smoke-test the built pasur-preview-single.html in Node with a minimal
// DOM stub (same approach as test/ui-smoke.js). Extracts each embedded
// game doc's bundled <script>, syntax-checks it as a classic script
// (.cjs), runs it in a vm context, lets the bot turns run, and asserts
// the game actually reaches play. Run with: node tools/smoke-preview.js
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
    this.textContent = '';
    this.innerHTML = '';
    this.disabled = false;
    this.hidden = false;
  }
  appendChild(child) { this.children.push(child); return child; }
  addEventListener() {}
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

const checks = {
  shelem: /پیشنهاد|دور بریزید|بازی کرد|پاس/,
  hokm: /حکم|حاکم|بازی کرد|نوبت شماست/,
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
}
console.log('Preview smoke OK: both games open and play vs bots.');
