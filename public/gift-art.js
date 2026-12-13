// Tiny enamel miniatures for the table. No SVG ids, even when several
// copies of one gift appear together in the drawer and on the felt.
const gold = '#ffc34c', sun = '#ffeb98', amber = '#cf6819', cream = '#fff5dc';
const red = '#f63450', wine = '#ab113e', pink = '#ff99bc', violet = '#9461ee';
const blue = '#57daff', lapis = '#255aa9', mint = '#59ecad', jade = '#009576';
const ink = '#211934', slate = '#49486b';
const path = (c,d,s = 'none',w = 1.2) => `<path fill="${c}" d="${d}" stroke="${s}" stroke-width="${w}"/>`;
const line = (c,d,w = 1.6) => path('none',d,c,w);
const dot = (c,x,y,r,s = 'none') => `<circle fill="${c}" cx="${x}" cy="${y}" r="${r}" stroke="${s}"/>`;
const star = (x,y,s = 1,c = sun) => `<g transform="translate(${x} ${y}) scale(${s})">${path(c,'M0-6 2-2 6-2 3 1 4 5 0 3-4 5-3 1-6-2-2-2Z')}</g>`;
const stem = line(mint,'M16 14Q18 22 13 30',2)
  + path(jade,'M16 26Q17 18 28 18Q27 25 16 26M16 24Q7 24 5 17Q13 16 16 24',mint,1);
const handles = line(gold,'M10 8H3Q3 17 12 17M22 8H29Q29 17 20 17',2.5);
const wing = path(blue,'M16 15Q9 3 3 5Q0 13 8 18Q2 21 7 27Q14 29 16 18',sun)
  + path(violet,'M15 17Q8 16 6 10Q12 11 15 17M15 18Q6 20 9 25Q13 25 15 18')
  + dot(cream,6,9,1.6) + dot(pink,10,22,1.5);
const present = path(red,'M4 12H28V29H4Z',gold)
  + path(wine,'M4 16H28V19H4ZM2 9H30V16H2Z',gold)
  + line(gold,'M16 10V29',4) + line(sun,'M16 9C1 9 10-5 16 9C22-5 31 9 16 9',2.6);

const art = new Map(Object.entries({
  flower: stem + path(pink,'M16 5C22-3 29 6 23 11C32 16 23 25 16 18C9 25 0 16 9 11C3 6 10-3 16 5Z',sun)
    + path(red,'M16 12 10 6 13 12 8 16 16 14 23 17 20 12 22 7Z') + dot(gold,16,12,4,cream),
  trophy: handles + path(lapis,'M8 5H24Q24 18 17 20V25L24 28H8L15 25V20Q8 18 8 5Z',gold,2)
    + path(blue,'M10 7H15L13 16Z') + line(sun,'M7 5H25M9 28H23',2.5),
  clap: path(amber,'M4 21Q3 17 5 7Q7 5 8 8L9 4Q11 2 12 5L12 14 18 21 12 28Z',sun)
    + path(gold,'M10 24 6 14Q6 10 9 12L12 16 18 6Q21 4 21 8L23 6Q26 6 25 10Q29 9 27 14Q30 14 29 17L20 29Z',cream)
    + line(amber,'M16 16 21 8M19 19 25 10M22 21 27 14') + line(sun,'M14 2V5M2 10 3 12M25 27 28 29',2),
  heart: path(red,'M16 29 4 17C-3 7 9-2 16 8C23-2 35 7 28 17Z',sun)
    + path(wine,'M4 16 16 19 27 9 28 16 16 28Z') + path(pink,'M5 12 7 7 12 6 14 9Z'),
  crown: path(gold,'M3 9 10 15 16 5 22 15 29 9 26 26H6Z',sun)
    + path(amber,'M5 12 15 23 26 17 25 25H7Z') + line(sun,'M6 23H26',2)
    + path(red,'M16 12 20 17 16 22 12 17Z',cream) + dot(blue,3,8,2,gold) + dot(red,16,4,2,gold) + dot(blue,29,8,2,gold),

  football: dot(cream,16,16,13,sun)
    + path(ink,'M16 10 22 14 20 20H12L10 14ZM12 4H20L16 7ZM4 11 8 13 5 18ZM28 11 24 13 27 18ZM7 25 12 24 13 28ZM25 25 20 24 19 28Z')
    + line(slate,'M16 7V11M7 13 11 14M25 13 21 14M13 19 11 25M19 19 21 25',1),
  'american-football': path(amber,'M3 28Q3 2 29 4Q28 29 3 28Z',sun,1.6)
    + path('#8b3127','M5 27Q22 24 28 6Q27 28 5 27') + line(cream,'M5 19 12 27M20 5 27 12',2.5)
    + line(cream,'M11 21 21 11M11 18 14 21M15 14 18 17M18 11 21 14'),
  'red-car': path(red,'M2 23V16L7 14 11 7H21L26 14 30 16V23Z',sun)
    + path(blue,'M9 14 13 9H16V14ZM18 9H21L24 14H18Z',ink,1)
    + line(cream,'M26 17H29M4 17H6',2) + dot(ink,8,23,4,cream) + dot(ink,24,23,4,cream) + dot(gold,8,23,1.6) + dot(gold,24,23,1.6),
  headphones: line(gold,'M4 20V16C4-1 28-1 28 16V20',3) + line(cream,'M7 10Q16-1 25 10')
    + path(lapis,'M10 15H6Q2 15 2 21Q2 27 10 27ZM22 15H26Q30 15 30 21Q30 27 22 27Z',sun)
    + line(blue,'M10 15V27M22 15V27',4),
  'christmas-tree': path(amber,'M13 24H19V30H13Z',gold)
    + path(jade,'M16 4 7 14H11L5 20H9L3 26H29L23 20H27L21 14H25Z',mint)
    + line(gold,'M10 13Q15 17 24 17M7 23Q18 22 22 18') + dot(red,11,18,2,sun) + dot(blue,21,23,2,cream) + star(16,6,.85),
  butterfly: wing + `<g transform="translate(32) scale(-1 1)">${wing}</g>`
    + line(gold,'M13 4 16 10 19 4') + line(ink,'M16 11V23',3) + dot(gold,16,11,2),
  fish: path(lapis,'M11 16 16 5 23 6 21 15 19 25 13 27Z',blue)
    + path(blue,'M10 16 2 10 3 16 2 23 10 18Q20 29 30 16Q20 4 10 16Z',sun)
    + path(jade,'M10 17Q21 21 28 17Q19 27 10 17') + line(cream,'M16 13 14 18M20 12 18 18',2)
    + dot(ink,24,15,2,cream),
  saturn: dot(violet,16,16,11,sun)
    + path(blue,'M6 12Q14 15 23 8Q18 2 9 9ZM7 21Q14 25 26 16L25 20Q16 26 10 24Z')
    + line(gold,'M5 18C-11 34 44 8 27 12',2.6) + star(27,5,.55),
  rocket: path(red,'M13 10 7 11 2 17 12 18 15 29 21 24 22 17Z',gold)
    + path(cream,'M9 17Q15 3 29 3Q29 17 15 23Z',sun)
    + path(red,'M20 5 27 12 29 3Z') + dot(lapis,19,13,3.6,gold) + dot(blue,18,12,1.5)
    + path(gold,'M9 20 3 29 13 24Z',sun),
  skateboard: dot(gold,10,25,3,cream) + dot(gold,24,19,3,cream)
    + path(jade,'M2 18 6 18 24 10 28 6Q33 11 26 15L10 22Q3 25 2 18Z',sun,1.6)
    + line(mint,'M5 19 26 10',2) + line(red,'M12 16 14 20M17 13 19 17',2.6),
  rose: stem + path(red,'M7 5Q12 1 22 4L25 3Q26 17 16 18Q5 16 7 5Z',sun)
    + path(wine,'M8 9Q16 11 19 6L23 5Q24 12 16 17Q12 16 8 9')
    + line(pink,'M9 5Q18 3 18 7Q15 11 12 7M11 14Q11 11 21 8'),
  parrot: path(red,'M9 28 11 15Q6 1 19 3Q25 4 25 11L21 12Q24 23 9 28Z',gold)
    + path(gold,'M23 7Q31 9 27 16L22 12Z') + dot(cream,19,9,4) + dot(ink,20,9,2)
    + path(lapis,'M15 14 3 30 15 26 19 16Z',blue) + path(jade,'M17 13Q8 9 6 25Q16 24 17 13Z',mint),
  'fire-extinguisher': line(gold,'M15 11V5L21 2M14 5 22 7M14 5Q4 4 5 17',2)
    + path(red,'M10 29V15Q10 9 17 9Q24 9 24 15V29Z',sun)
    + path(wine,'M19 11Q22 15 19 29H23V15Z') + path(cream,'M11 16H22V23H11Z')
    + path(ink,'M3 14H7V22H3ZM9 27H25V30H9Z',gold),
  'cash-stack': path(jade,'M3 11 26 5 29 21 6 27Z',mint,2)
    + path(mint,'M3 11 26 5 28 17 5 23Z',cream)
    + dot(jade,16,14,4) + dot(jade,8,16,1.5) + dot(jade,23,12,1.5)
    + path(gold,'M10 9 15 8 18 24 13 25Z',sun),
  'trophy-gold': handles + path(gold,'M7 4H25Q25 17 18 20V24H14V20Q7 17 7 4Z',sun)
    + path(amber,'M22 5Q22 15 13 18Q23 22 24 5Z') + star(16,11,.8,cream)
    + path(lapis,'M10 23H22L25 29H7Z',gold,1.8) + line(cream,'M13 26H19'),
  medal: path(lapis,'M4 3H12L20 15H11Z',blue) + path(red,'M20 3H28L20 16H12Z',pink)
    + dot(gold,16,20,10,sun) + dot(amber,16,20,7,sun) + star(16,20,1,cream),
  hookah: line(gold,'M14 6V22M9 10H19M16 15C32 11 22 34 25 21L28 9',2)
    + path(red,'M9 3H19L17 7H11ZM26 10 28 3 30 4 29 11Z',gold)
    + path(blue,'M11 17H17Q16 21 22 24Q23 30 14 30Q5 30 6 24Q12 21 11 17Z',sun)
    + path(lapis,'M8 24Q14 26 20 24Q21 29 14 29Q7 29 8 24'),
  ashtray: path(lapis,'M3 17Q16 10 29 17L26 25Q16 30 6 25Z',blue)
    + path(ink,'M3 17C4 10 27 10 29 17C28 23 4 23 3 17Z',cream)
    + line(cream,'M14 17 28 10',3) + line(amber,'M24 12 29 10',3)
    + dot(red,13,17,2) + line(blue,'M10 12C4 9 14 6 8 3'),

  cake: line(blue,'M10 14V9M16 14V7M22 14V9',2)
    + path(gold,'M8 7 10 3 12 7ZM14 5 16 1 18 5ZM20 7 22 3 24 7Z')
    + path(pink,'M5 13H27V27H5Z',sun) + line(red,'M6 22H26',3)
    + path(cream,'M4 17V12H28V18Q25 22 22 16Q19 12 16 18Q13 21 10 16Q8 14 4 17')
    + line(gold,'M3 28H29',2),
  coffee: line(gold,'M20 13H28Q31 21 22 21M3 26Q15 31 27 26',2.6)
    + path(cream,'M4 13H24Q24 26 14 26Q4 26 4 13Z',gold)
    + path('#6d2e21','M5 13C5 10 23 10 23 13C23 16 5 16 5 13')
    + line(sun,'M11 9Q7 6 11 3M17 9Q14 5 18 2'),
  icecream: path(gold,'M8 15H24L16 30Z',sun) + line(amber,'M11 18 18 25M20 20 15 25')
    + dot(pink,16,11,9,cream) + path(red,'M8 13Q19 17 24 9Q25 19 16 18Q8 19 8 13')
    + line(cream,'M11 9Q12 6 15 6',2.4) + dot(cream,19,10,1.3),
  pizza: path(gold,'M4 8Q16 0 28 8L16 29Z',sun)
    + line(amber,'M5 8Q16 2 27 8',5) + line(sun,'M6 6Q16 1 26 6')
    + dot(red,12,12,3) + dot(red,21,12,2.6) + dot(red,16,20,2.6) + line(jade,'M16 15 18 13M20 18 21 17',2),
  strawberry: path(red,'M16 29C11 28-6 6 16 8C38 6 21 28 16 29Z',sun)
    + path(wine,'M16 28Q27 17 24 11Q32 15 16 28')
    + path(jade,'M15 8 6 5 9 10 14 10 16 14 19 10 24 10 26 5 18 8 20 2 16 3Z',mint)
    + line(sun,'M10 14V15M14 18V19M21 14V15M20 18V19M16 23V24'),
  burger: path(gold,'M4 21H28Q28 28 22 28H10Q4 28 4 21M4 13C4 1 28 1 28 13Z',sun)
    + line(amber,'M5 21H27',4) + line(red,'M5 18H27',3) + line(mint,'M4 15 9 14 15 16 22 14 28 15',3)
    + line(cream,'M10 9 11 8M16 8H17M21 10 22 9'),

  watch: path(jade,'M11 2H21V30H11Z',mint) + dot(gold,26,16,2)
    + dot(ink,16,16,10,gold) + line(sun,'M16 8V9M16 23V24M8 16H9M23 16H24')
    + line(cream,'M12 13 16 16 21 11',2) + dot(gold,16,16,1.7),
  sunglasses: line(gold,'M3 14 16 13 29 14M2 9 4 14M30 9 28 14',2)
    + path(ink,'M2 13Q8 10 14 13Q14 23 8 23Q2 23 2 13ZM18 13Q24 10 30 13Q30 23 24 23Q18 23 18 13Z',sun)
    + line(blue,'M5 17 8 14M8 19 12 15M21 17 24 14M24 19 28 15'),
  guitar: path(amber,'M12 19 24 4 29 3 28 8 14 22Z',sun)
    + path(red,'M3 22Q3 17 8 17Q8 10 15 12Q23 16 19 22Q15 22 15 26Q11 34 3 22Z',gold)
    + dot(ink,13,18,3.5,cream) + line(sun,'M7 22 10 25M22 5 27 10M25 3 29 7',2),
  book: path(lapis,'M4 21H26V27H4Z',blue) + path(jade,'M7 14H29V20H7Z',mint)
    + path(red,'M3 6H25V13H3Z',gold) + line(cream,'M8 10H25M7 17H25M9 24H26',3)
    + path(gold,'M12 9H16V16L14 14 12 16Z'),
  camera: path(slate,'M3 10H9L12 6H20L23 10H29V26H3Z',sun,1.6)
    + line(blue,'M4 14H28') + dot(ink,16,18,8,cream) + dot(lapis,16,18,5,blue)
    + dot(cream,14,16,2) + dot(gold,25,13,1.6) + line(red,'M5 8H8',2),
  'golden-key': path(gold,'M3 25 17 11 21 15 16 20 19 23 16 26 13 23 11 25 13 27 11 29 8 27 6 29H3Z',sun)
    + dot(gold,22,10,8,sun) + dot(amber,22,10,5) + dot(ink,22,10,3.8)
    + line(cream,'M6 25 15 16M17 7 20 5',2),
}));

// Only pre-drawn assets can be returned, including for unknown server ids.
export function giftIcon(id) {
  return `<svg class="gift-icon" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="1em" height="1em" viewBox="0 0 32 32" stroke-linejoin="round" stroke-linecap="round">${art.get(id) || present}</svg>`;
}
