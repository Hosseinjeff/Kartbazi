// Build pasur-preview-single.html — the single-file bot-only preview.
// Rebuilds the two embedded game docs (Shelem + Hokm vs bots) from the
// CURRENT sources, so the preview always matches the project:
//   - template HTML: public/shelem.html / public/hokm.html
//   - CSS: public/style.css (inlined; the new red/gold theme comes free)
//   - JS: engine + bots + table-ui + bot driver, bundled as one classic
//     script (imports stripped, `export ` prefixes stripped).
// The outer launcher shell (picker + iframe srcdoc) is reused verbatim
// from the existing preview file. Run with: node tools/build-preview.js
// Verify with: node --check on the extracted bundles (as .cjs, classic)
//   and node tools/smoke-preview.js (DOM-stub drive of both games).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function stripModule(src) {
  // Remove ES import statements (single- or multi-line, ending with
  // `from '...';`). The bundle order below resolves the imports.
  let out = src.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '');
  // Strip `export ` from declarations (const/let/var/function/class).
  out = out.replace(/^export\s+(?=const|let|var|function|class)/gm, '');
  // Drop bare `export { ... };` statements if any appear.
  out = out.replace(/^export\s*\{[\s\S]*?\};?\s*$/gm, '');
  if (/^\s*(import|export)\s/m.test(out)) {
    throw new Error('stripModule left an import/export behind:\n' +
      out.split('\n').filter((l) => /^\s*(import|export)\s/.test(l)).join('\n'));
  }
  return out;
}

function renameWord(src, from, to) {
  return src.replace(new RegExp(`\\b${from}\\b`, 'g'), to);
}

const css = read('public/style.css');
if (css.includes('</style')) throw new Error('style.css contains </style');

function buildDoc(templatePath, scriptSrc, bundleFiles) {
  let bundle = '';
  for (const [path, renames] of bundleFiles) {
    let src = read(path);
    for (const [from, to] of renames || []) src = renameWord(src, from, to);
    bundle += `\n/* ===== ${path} ===== */\n` + stripModule(src);
  }
  if (bundle.includes('</script')) {
    throw new Error(`bundle for ${templatePath} contains </script`);
  }
  let html = read(templatePath);
  html = html.replace(
    '<link rel="stylesheet" href="style.css">',
    `<style>\n${css}\n</style>`,
  );
  html = html.replace(
    /<script type="module" src="[^"]+"><\/script>/,
    `<script>\n${bundle}\n</script>`,
  );
  if (!html.includes('<style>') || !html.includes('<script>')) {
    throw new Error(`template ${templatePath} was not inlined as expected`);
  }
  return html;
}

// Hokm's engine re-declares NUM_PLAYERS / HAND_SIZE / MATCH_TARGET with
// Hokm values (13 cards, 7 points); shelem.js already declares them with
// Shelem values (12 cards, 115 points). Rename only inside hokm.js.
const HOKM_RENAMES = [
  ['NUM_PLAYERS', 'HOKM_NUM_PLAYERS'],
  ['HAND_SIZE', 'HOKM_HAND_SIZE'],
  ['MATCH_TARGET', 'HOKM_MATCH_TARGET'],
];

const shelemDoc = buildDoc('public/shelem.html', 'app.js', [
  ['src/shelem.js'],
  ['src/bot.js'],
  ['public/table-ui.js'],
  ['public/app.js'],
]);

const hokmDoc = buildDoc('public/hokm.html', 'hokm-app.js', [
  ['src/shelem.js'],
  ['src/bot.js'],
  ['src/hokm.js', HOKM_RENAMES],
  ['src/hokmBot.js'],
  ['public/table-ui.js'],
  // hokm-app.js declares its own top-level SUITS for the trump-pick
  // buttons; shelem.js already declares SUITS in this bundle.
  ['public/hokm-app.js', [['SUITS', 'HOKM_APP_SUITS']]],
]);

// Reuse the outer launcher shell verbatim: everything before `var GAMES`
// and everything from `function showGame` onward (the launcher code
// after the GAMES literal). This stays valid no matter how the literal
// itself was formatted by an earlier build.
const oldPreview = read('pasur-preview-single.html');
const gamesIdx = oldPreview.indexOf('var GAMES');
if (gamesIdx === -1) throw new Error('old preview has no var GAMES');
const tailIdx = oldPreview.indexOf('function showGame', gamesIdx);
if (tailIdx === -1) throw new Error('old preview launcher code not found');
const head = oldPreview.slice(0, gamesIdx);
const tail = oldPreview.slice(tailIdx);

let literal = JSON.stringify({ shelem: shelemDoc, hokm: hokmDoc });
// `</script>` inside the string would close the outer <script> element.
literal = literal.replace(/<\/script/gi, '<\\/script');

const out = head + 'var GAMES = ' + literal + ';\n' + tail;
writeFileSync(join(root, 'pasur-preview-single.html'), out, 'utf8');
console.log(`preview rebuilt: ${out.length} bytes ` +
  `(shelem doc ${shelemDoc.length}, hokm doc ${hokmDoc.length})`);
