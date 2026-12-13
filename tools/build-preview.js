// Build pasur-preview-single.html — the single-file offline club and bot tables.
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
  out = out.replace(/^export\s+(?=const|let|var|function|class|async function)/gm, '');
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

const assets = new Map();
function stylesheet(paths) {
  return paths.map(read).join('\n').replace(/url\((['"]?)((?:scenes|royal|table-art|fonts)\/[\w.-]+)\1\)/g,(_,quote,path)=>{
    if(!assets.has(path)){
      const mime = path.endsWith('.svg') ? 'image/svg+xml' : path.endsWith('.webp') ? 'image/webp' : 'font/woff2';
      const data = readFileSync(join(root,'public',path)).toString('base64');
      assets.set(path, 'url("data:'+mime+';base64,'+data+'")');
    }
    return 'var(--image-'+path.replace(/[^a-zA-Z]/g,'-')+')';
  });
}
const css=stylesheet(['public/style.css','public/kartbazi.css','public/play-table.css']);
const hall=stylesheet(['public/royal.css']);
// Share a single embedded font between the lobby and the two table documents.
const font=assets.get('fonts/Vazirmatn-wght.woff2');
const imageVars=':root{'+Array.from(assets,([key,value])=>key.startsWith('fonts/')?'':'--image-'+key.replace(/[^a-zA-Z]/g,'-')+':'+value+';').join('')+'}';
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
  ['public/icons.js'],
  ['public/radif.js'],
  ['public/gift-art.js'],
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
  ['public/icons.js'],
  ['public/radif.js'],
  ['public/gift-art.js'],
  ['public/table-audio.js'],
  ['public/playing-cards.js'],
  ['public/table-motion.js'],
  ['public/table-ui.js'],
  // hokm-app.js declares its own top-level SUITS for the trump-pick
  // buttons; shelem.js already declares SUITS in this bundle.
  ['public/hokm-app.js', [['SUITS', 'HOKM_APP_SUITS']]],
]);

const literal = JSON.stringify({ shelem: shelemDoc, hokm: hokmDoc }).replace(/<\/script/gi, '<\\/script');
const shell=['src/social.js','src/community.js','src/player-core.js','public/client-config.js','public/icons.js',
  'public/radif.js','public/table-audio.js','public/table-settings.js','public/club-session.js','public/club-views.js','public/club.js']
  .map(path=>stripModule(read(path))).join('\n');
const fontFace=hall.match(/@font-face\{[^}]+\}/)[0].replace(/var\(--image-fonts-[A-Za-z-]+\)/,()=>font);
const styleText=css=>css.replace(/@font-face\{[^}]+\}/g,'');
const globals='var GAMES = '+literal+';\nconst gameStyles = document.getElementById("shared").textContent + '+JSON.stringify(styleText(css))+';';
const out=read('public/index.html').replace('<link rel="stylesheet" href="royal.css">',()=>'<style id="shared">'+fontFace+imageVars+'</style><style>'+styleText(hall)+'</style>')
  .replace('<script type="module" src="club.js"></script>',()=>'<script>\n'+globals+'\n(()=>{\n'+shell+'\n})();\n</script>');
writeFileSync(join(root, 'pasur-preview-single.html'), out, 'utf8');
console.log(`Preview generated (${Buffer.byteLength(out)} bytes).`);
