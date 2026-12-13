// The corner marks, spots and court figures share the same 100 × 142 drawing grid.
// Outlined suit shapes avoid OS-dependent emoji and mismatched suit widths.
const emblems = {
  H: 'M0 10C-2 5-10 0-10-5C-10-11-3-12 0-6C3-12 10-11 10-5C10 0 2 5 0 10Z',
  D: 'M0-11Q3-5 9 0Q3 5 0 11Q-3 5-9 0Q-3-5 0-11Z',
  S: 'M0-11C-2-7-10-3-10 2C-10 8-4 9-1 4Q-1 8-5 10H5Q1 8 1 4C4 9 10 8 10 2C10-3 2-7 0-11Z',
  C: 'M-2-1C-11-14 11-14 2-1C12-7 13 9 5 7Q2 7 1 4Q1 8 5 10H-5Q-1 8-1 4Q-2 7-5 7C-13 9-12-7-2-1Z',
};
export function suitMark(suit, x, y, scale = 1) {
  return `<path transform="translate(${x} ${y}) scale(${scale})" fill="currentColor" d="${emblems[suit]}"/>`;
}

const rowsOfTwo = (ys) => ys.flatMap(y => [[33, y], [67, y]]);
const fourSpots = rowsOfTwo([19, 123]);
const sixSpots = rowsOfTwo([19, 71, 123]);
const eightOuter = rowsOfTwo([19, 54, 88, 123]);
const spotLayouts = {
  2: [[50, 19], [50, 123]],
  3: [[50, 19], [50, 71], [50, 123]],
  4: fourSpots,
  5: [...fourSpots, [50, 71]],
  6: sixSpots,
  7: [...sixSpots, [50, 45]],
  8: [...sixSpots, [50, 45], [50, 97]],
  9: [...eightOuter, [50, 71]],
  10: [...eightOuter, [50, 36.5], [50, 105.5]],
};

// Small, two-way woodcut portraits. Each rank has its own regalia and profile.
function courtPortrait(suit, rank) {
  const king = rank === 13;
  const queen = rank === 12;
  const velvet = { H: '#c92c24', S: '#243c75', D: '#bf2032', C: '#0a635b' }[suit];
  const gold = '#ffcb47';
  const ink = '#16192a';
  const hair = queen ? '#e5a436' : king ? '#303044' : '#773331';
  const ivory = '#fff4cc';
  const crown = rank === 11
    ? `<path fill="${velvet}" d="M37 24Q31 14 47 12Q58 12 64 19L65 23Z"/>
       <path fill="${gold}" d="M32 25Q36 20 64 19L69 23Q43 24 32 28Z"/>
       <path fill="${ivory}" d="M57 21Q59 7 73 9L68 16L64 15L65 18Z"/>`
    : `<path fill="${gold}" d="M37 26L34 11L43 17L45 9L50 15L55 7L59 16L68 10L64 26Z"/>
       <path fill="${velvet}" d="M37 20Q51 17 65 20L64 24Q50 22 38 25Z"/>
       <path fill="${ivory}" d="M47 21L52 17L56 21L52 26Z"/>
       <circle fill="${gold}" cx="34" cy="10" r="2"/><circle fill="${gold}" cx="68" cy="9" r="2"/>`;
  const prop = queen
    ? `<path stroke="#166047" stroke-width="2" d="M72 68L75 41M74 56L66 48M73 61L80 57"/>
       <path fill="#d82429" d="M75 39Q68 30 71 42Q61 44 71 46Q71 55 76 48Q84 52 80 44Q87 37 78 41Q80 31 75 39Z"/>
       <circle cx="75" cy="44" r="3" fill="${gold}"/>`
    : `<path fill="${gold}" d="M70 71L72 23H76L75 71Z"/>
       <path fill="${king ? gold : ivory}" d="M74 11L80 21L74 28L68 21Z"/>
       <circle fill="${velvet}" cx="74" cy="21" r="2.6"/><path d="M68 31H80M68 34H80"/>`;
  const half = `<g stroke="${ink}" stroke-linejoin="round" stroke-width="1.15">
    <path fill="${velvet}" d="M22 71L25 56L49 44L76 54L78 71Z"/>
    <path fill="${ink}" d="M32 51L66 71H47L24 57ZM40 48L52 62L66 50Z"/>
    <path fill="${gold}" d="M22 54L27 51L61 71H53ZM36 49L40 46L75 69L70 71Z"/>
    <path fill="none" stroke="${ivory}" stroke-width="3" stroke-dasharray="2 3" d="M31 53L59 70M48 51L71 66"/>
    <path fill="${hair}" d="M38 21C24 39 40 38 30 48Q38 51 41 43Q40 52 47 52L63 47Q69 52 71 42C63 38 71 30 62 22Z"/>
    <path fill="${ivory}" d="M41 24L40 30L36 36L40 37Q37 44 46 44L47 50L55 53L61 45L57 34L56 24Z"/>
    <path d="M41 29Q44 26 49 30M44 31H48M50 33L48 39L44 41M56 31Q59 26 60 31T57 35" fill="none"/>
    <circle cx="44" cy="31" r="1.1"/><path stroke="#a31626" d="M40 39H45"/>
    <path fill="none" stroke="${king ? gold : ink}" d="M38 28Q33 40 38 43M61 26Q67 33 63 42M60 36Q59 43 65 46"/>
    ${king ? `<path fill="${hair}" d="M39 41Q49 47 56 34L59 43L46 58L36 48ZM37 39Q41 35 45 37L52 41L44 40Z"/>
     <path stroke="${gold}" d="M40 45L44 52M55 41L47 52" fill="none"/>` :
       `<circle cx="58" cy="37" r="2.6" fill="${gold}"/><path fill="${ivory}" d="M38 48L42 44L53 52L62 43L65 48L54 57Z"/>`}
    ${crown}${prop}
    <path fill="${ivory}" d="M63 68L64 61Q65 54 70 54L71 57L78 56L77 65L70 69Z"/>
    <path d="M71 59L77 58M71 62L77 61M71 65L77 64"/>
    <path fill="${gold}" d="M58 71L65 62L73 71Z"/>
    </g>`;
  return `<rect x="22" y="6" width="56" height="130" fill="#fffae9" stroke="${ink}" stroke-width="1.2"/>
    ${half}<g transform="rotate(180 50 71)">${half}</g>
    ${suitMark(suit, 13, 54, .77)}${suitMark(suit, 87, 88, -.77)}`;
}

export function printCard({ rank, suit }, label) {
  const index = `<text x="12" y="22" text-anchor="middle" font-family="${rank <= 10 ? 'Vazirmatn' : 'Arial'},sans-serif" font-weight="700" font-size="24" fill="currentColor" textLength="${rank === 10 ? 20 : 16}" lengthAdjust="spacingAndGlyphs">${label}</text>${suitMark(suit, 12, 33, .85)}`;
  const body = rank === 14 ? suitMark(suit, 50, 71, 2.62)
    : rank > 10 ? courtPortrait(suit, rank)
      : spotLayouts[rank].map(([x, y]) => suitMark(suit, x, y, (y > 71 ? -1 : 1) * (rank < 4 ? 1.21 : 1))).join('');
  return `<svg aria-hidden="true" viewBox="0 0 100 142" xmlns="http://www.w3.org/2000/svg">${index}<g transform="rotate(180 50 71)">${index}</g>${body}</svg>`;
}
