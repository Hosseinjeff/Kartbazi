// Build pasur-preview-single.html — the single-file bot-only preview.
// Rebuilds the two embedded game docs (Shelem + Hokm vs bots) from the
// CURRENT sources, so the preview always matches the project:
//   - template HTML: public/shelem.html / public/hokm.html
//   - CSS: public/style.css (inlined; the new red/gold theme comes free)
//   - JS: engine + bots + table-ui + bot driver, bundled as one classic
//     script (imports stripped, `export ` prefixes stripped).
// Styles, textures, and font are embedded once in the launcher.
// Run with: node tools/build-preview.js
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

const css = ['public/style.css', 'public/kartbazi.css', 'public/play-table.css'].map(read).join('\n')
  .replace(/url\((['"]?)(scenes\/[a-z]+\.webp|table-art\/[a-z-]+\.svg|fonts\/Vazirmatn-wght\.woff2)\1\)/g, (_, quote, path) => {
    const mime = path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.webp') ? 'image/webp' : 'font/woff2';
    const encoded = readFileSync(join(root, 'public', path)).toString('base64');
    return `url("data:${mime};base64,${encoded}")`;
  });
if (css.includes('</style')) throw new Error('CSS contains a closing style tag');

function buildDoc(templatePath, bundleFiles) {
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
  html = html.replace('<link rel="stylesheet" href="style.css">', '<style>/* game stylesheet */</style>')
    .replace('<link rel="stylesheet" href="kartbazi.css">', '')
    .replace('<link rel="stylesheet" href="play-table.css">', '');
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
  ['ROUND_TRICKS', 'HOKM_ROUND_TRICKS'],
];

const shelemDoc = buildDoc('public/shelem.html', [
  ['src/shelem.js'],
  ['src/bot.js'],
  ['public/table-settings.js'],
  ['public/table-audio.js'],
  ['public/playing-cards.js'],
  ['public/table-motion.js'],
  ['public/table-ui.js'],
  ['public/app.js'],
]);

const hokmDoc = buildDoc('public/hokm.html', [
  ['src/shelem.js'],
  ['src/bot.js'],
  ['src/hokm.js', HOKM_RENAMES],
  ['src/hokmSearch.js', [['ROUND_TRICKS', 'HOKM_ROUND_TRICKS']]],
  ['src/hokmBot.js'],
  ['public/table-settings.js'],
  ['public/table-audio.js'],
  ['public/playing-cards.js'],
  ['public/table-motion.js'],
  ['public/table-ui.js'],
  // hokm-app.js declares its own top-level SUITS for the trump-pick
  // buttons; shelem.js already declares SUITS in this bundle.
  ['public/hokm-app.js', [['SUITS', 'HOKM_APP_SUITS']]],
]);

const literal = JSON.stringify({ shelem: shelemDoc, hokm: hokmDoc }).replace(/<\/script/gi, '<\\/script');
const out = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>کارت‌بازی — بازی با بات‌ها</title>
  <style>
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    body { margin: 0; min-height: 100dvh; background: #111a17; color: #faf0dc; font: 16px Tahoma, sans-serif; }
    #picker { width: min(460px, calc(100% - 32px)); margin: 14vh auto; }
    h1 { font-size: clamp(42px, 12vw, 78px); margin-block: 0 16px; }
    p { color: #c9c4b4; line-height: 1.8; }
    button { min-height: 48px; padding: 8px 18px; border: 0; border-radius: 8px; background: #e7bd7b; color: #24231b; font: inherit; font-weight: bold; cursor: pointer; }
    button:focus-visible { outline: 2px solid #fff3d4; outline-offset: 3px; }
    .choices { display: flex; gap: 12px; }
    .choices button { flex: 1; }
    iframe { display: block; width: 100%; height: 100dvh; border: 0; }
  </style>
</head>
<body>
  <main id="picker">
    <h1>کارت‌بازی</h1>
    <p>حکم و شلم را با بات‌ها بازی کنید.</p>
    <div class="choices">
      <button type="button" data-game="hokm">♠ حکم</button>
      <button type="button" data-game="shelem">♦ شلم</button>
    </div>
  </main>
  <iframe id="gameFrame" title="میز کارت‌بازی" hidden></iframe>
  <script>
var GAMES = ${literal};
const gameStyles = ${JSON.stringify(css)};
const frame = document.getElementById('gameFrame');
const picker = document.getElementById('picker');
let lastButton = null;
for (const button of picker.querySelectorAll('button[data-game]')) {
  button.addEventListener('click', () => {
    lastButton = button;
    picker.hidden = true;
    frame.hidden = false;
    frame.srcdoc = GAMES[button.dataset.game].replace('/* game stylesheet */', () => gameStyles);
  });
}
frame.addEventListener('load', () => {
  for (const link of frame.contentDocument.querySelectorAll('a[href="index.html"]')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      frame.hidden = true;
      frame.srcdoc = '';
      picker.hidden = false;
      lastButton?.focus();
    });
  }
});
  </script>
</body>
</html>
`;
writeFileSync(join(root, 'pasur-preview-single.html'), out, 'utf8');
console.log(`Preview generated (${Buffer.byteLength(out)} bytes).`);
