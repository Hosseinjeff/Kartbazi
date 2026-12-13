// Animation is a projection of visible state only. It never deals, ranks or plays a card.
import { playTableSound } from './table-audio.js';
import { suitMark } from './playing-cards.js';

function animated(board) {
  return board?.animate && document.body.dataset.motion !== 'off'
    && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// Work in the fan's local coordinates, where +y points towards the wrist.
// CSS rotates the fan and both layers of its grip together at each seat.
export function fanPose(i, count, own) {
  const pos = i - (count - 1) / 2;
  const maxAngle = own ? 24 : 23;
  const angle = pos * Math.min(count <= 6 ? 14 : 8, maxAngle * 2 / Math.max(1, count - 1));
  const radius = own ? Math.min(72, 50 + Math.max(0, count - 5) * 6.4) : Math.min(68, 42 + count * 2.65);
  const rad = angle * Math.PI / 180;
  return { angle, x: radius * Math.sin(rad), y: radius * (1 - Math.cos(rad)) };
}

export function fanOut(holder, own) {
  const cards = Array.from(holder.children);
  holder.dataset.count = cards.length;
  cards.forEach((card, i) => {
    const { angle, x, y } = fanPose(i, cards.length, own);
    card.style.setProperty('--tilt', angle + 'deg');
    card.style.setProperty('--dx', x.toFixed(3));
    card.style.setProperty('--dy', y.toFixed(3));
  });
}

export function fillBacks(holder, count) {
  if (!holder || holder.children.length === count) return;
  const before = holder.children.length;
  // Keep the remaining backs in place so their CSS transitions close the gap.
  if (count < before) {
    if (holder.lastElementChild) {
      while (holder.children.length > count) holder.lastElementChild.remove();
    } else holder.innerHTML = '';
  }
  for (let i = holder.children.length; i < count; i++) {
    const card = document.createElement('div');
    card.className = 'card-back';
    holder.appendChild(card);
  }
  fanOut(holder, false);
}

// Capture the original position before a selected card leaves the fan. The
// geometry is also useful for closing gaps and changing discard selections.
let lastHand = new Map();
export function rememberHand(holder) {
  if (!animated(holder)) return;
  lastHand = new Map(Array.from(holder.children, card => [card.dataset.card, {
    box: card.getBoundingClientRect(), width: card.offsetWidth, transform: getComputedStyle(card).transform,
    angle: card.style.getPropertyValue('--tilt'),
  }]));
}

export function settleHand(holder) {
  if (!animated(holder)) return;
  for (const card of holder.children) {
    const prev = lastHand.get(card.dataset.card);
    if (!prev) continue;
    const transform = getComputedStyle(card).transform;
    if (prev.transform !== transform) card.animate([{ transform: prev.transform }, { transform }],
      { duration: 205, easing: 'cubic-bezier(.16,.76,.32,1)' });
  }
}

function fanAt(seat) {
  return document.getElementById(seat === 0 ? 'hand0' : 'cards' + seat);
}

let stopDeal;
let dealDone;
export function waitingForDeal() { return dealDone; }

export function dealPackets(rounds, suit, live = false) {
  stopDeal?.();
  const board = document.getElementById('felt');
  if (!animated(board)) return;
  const deck = document.getElementById('deck');
  const fans = [0, 1, 2, 3].map(fanAt);
  const pause = suit ? (live ? 180 : 495) : (live ? 140 : 530);
  const rhythm = live ? 80 : [0, 330, 405, 244][rounds];
  const flight = live ? 200 : 415;
  const openAt = pause + (rounds * 4 - 1) * rhythm + flight;
  const layer = document.createElement('div');
  layer.className = 'air';
  layer.setAttribute('aria-hidden', 'true');
  board.appendChild(layer);
  board.classList.add('dealing');
  if (!live) board.inert = true;
  deck.hidden = false;
  const deckBox = deck.getBoundingClientRect();
  const targets = fans.map(fan => fan.getBoundingClientRect());
  const temps = [];
  playTableSound('deal');
  // Split the pack, interleave both halves, then square them for the deal.
  if(!suit)for(const side of [-1,1]){
    const half=document.createElement('div');
    half.className='packet';
    layer.appendChild(half);
    half.animate([
      {transform:'translate(0)'},
      {transform:'translate('+side*68+'%,-14%) rotate('+side*13+'deg)',offset:.32},
      {transform:'translate('+side*31+'%,1%) rotate('+side*3+'deg)',offset:.64},
      {transform:'translate('+side*9+'%,-3%) rotate('+side*4+'deg)',offset:.78},
      {transform:'translate(0)'}
    ],{duration:pause,easing:'ease-in-out'}).onfinish=()=>half.remove();
  }
  if (suit) {
    const badge = document.getElementById('trumpBadgeSuit').getBoundingClientRect();
    const flash = document.createElement('div');
    flash.className = 'suit-flight';
    flash.innerHTML = `<svg viewBox="-12 -12 24 24"><g stroke="#ffc761" stroke-width=".34">${suitMark(suit, 0, 0)}</g></svg>`;
    layer.appendChild(flash);
    flash.animate([
      { opacity: 0, transform: 'scale(.32)' },
      { opacity: 1, transform: 'scale(1.05)', offset: .28 },
      { opacity: 1, transform: 'scale(1)', offset: .52 },
      { opacity: .9, transform: `translate(${badge.x + badge.width/2 - deckBox.x - deckBox.width/2}px, ${badge.y + badge.height/2 - deckBox.y - deckBox.height/2}px) scale(.28)` },
    ], { duration: pause + 125, easing: 'ease-in-out', fill: 'backwards' }).onfinish = () => flash.remove();
  }
  for (let packet = 0; packet < rounds * 4; packet++) {
    const seat = packet % 4;
    const target = targets[seat];
    const x = target.x + target.width / 2 - deckBox.x - deckBox.width / 2;
    const y = target.y + target.height / 2 - deckBox.y - deckBox.height / 2;
    const delay = pause + packet * rhythm;
    const tilt = [0, -90, 180, 90][seat];
    const stack = document.createElement('div');
    stack.className = 'packet';
    layer.appendChild(stack);
    stack.animate([
      { transform: 'translate(0,0) rotate(0deg)' },
      { offset: .52, transform: `translate(${x * .54 - y * .065}px, ${y * .54 + x * .065}px) rotate(${tilt * .55 + 42}deg) scale(1.03)` },
      { transform: `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(${seat === 0 ? 1 : .79})` },
    ], { duration: flight, delay, fill: 'forwards', easing: 'cubic-bezier(.38,.01,.32,1)' });
  }
  for (const fan of fans) {
    for (const card of fan.children) {
      temps.push(card.animate([
        { transform: fan === fans[0] ? 'translate(-50%, -50%) rotateY(180deg)' : 'translate(-50%, -50%)' },
        { transform: fan === fans[0] ? 'translate(-50%, -50%) rotateY(90deg)' : 'translate(-50%, -50%)', offset: .22 },
        { transform: getComputedStyle(card).transform },
      ], { duration: live ? 190 : 435, delay: openAt - 15, fill: 'backwards', easing: 'ease-out' }));
    }
  }
  const reveal = setTimeout(() => {
    deck.hidden = true;
    layer.remove();
    board.classList.add('unfold');
  }, openAt - 15);
  dealDone = new Promise(resolve => {
    const done = () => {
      clearTimeout(reveal);
      clearTimeout(end);
      layer.remove();
      deck.hidden = true;
      for (const move of temps) move.cancel();
      board.classList.remove('dealing', 'unfold');
      board.inert = false;
      stopDeal = dealDone = null;
      resolve();
    };
    const end = setTimeout(done, openAt + (live ? 180 : 420));
    stopDeal = done;
  });
}

// Never keep live actions behind a deal when a newer server move arrives.
export function finishDeal() { stopDeal?.(); }

export function landCard(who, seat, id) {
  if (!animated(who)) return;
  const card = who.firstElementChild;
  const target = card.getBoundingClientRect();
  const source = seat === 0 && lastHand.get(id);
  const box = source?.box || fanAt(seat).getBoundingClientRect();
  // The card moves inside a tilted wrapper. Rotate the screen-space offset
  // back into its coordinates so the first frame coincides with the grip.
  const rest = parseFloat(getComputedStyle(who).getPropertyValue('--rest')) || 0;
  const rad = rest * Math.PI / 180;
  const dx = box.x + box.width/2 - target.x - target.width/2;
  const dy = box.y + box.height/2 - target.y - target.height/2;
  const x = dx * Math.cos(rad) + dy * Math.sin(rad);
  const y = dy * Math.cos(rad) - dx * Math.sin(rad);
  const angle = (source ? parseFloat(source.angle) : [0,-90,180,90][seat]) - rest;
  const scale = source ? source.width / card.offsetWidth : 1;
  const lift = seat === 0 ? 1.36 : 1.13;
  who.animate([{ zIndex: 4 }, { zIndex: 4 }], 305);
  card.animate([
    { transform: `translate(${x}px, ${y}px) rotate(${angle}deg) rotateY(${seat ? 180 : 0}deg) scale(${scale})` },
    { transform: `translate(${x*.45}px, ${y*.52}px) rotate(-5deg) rotateY(0deg) scale(${lift})`, offset: .45 },
    { transform: 'translate(0,0) rotate(0deg) scale(1)' },
  ], { duration: 390, easing: 'cubic-bezier(.37,.1,.18,1)' });
  const fan = fanAt(seat);
  fan.animate([{ translate: '0' }, { translate: `${dx * -.032}px ${dy * -.032}px` }, { translate: '0' }], 300);
}

export function collectCards(trick, winner) {
  if (!animated(trick)) return;
  const end = fanAt(winner).getBoundingClientRect();
  const center = trick.getBoundingClientRect();
  const dx = end.x + end.width/2 - center.x - center.width/2;
  const dy = end.y + end.height/2 - center.y - center.height/2;
  for (const who of trick.children) {
    const box = who.getBoundingClientRect();
    const x = center.x + center.width/2 - box.x - box.width/2;
    const y = center.y + center.height/2 - box.y - box.height/2;
    who.animate([
      { translate: '0 0', scale: '1', rotate: '0deg', opacity: 1 },
      { translate: `${x}px ${y}px`, scale: '.95', rotate: '-6deg', offset: .44, opacity: 1 },
      { translate: `${x + dx}px ${y + dy}px`, scale: '.32', rotate: '32deg', opacity: 0 },
    ], { delay: 510, duration: 410, fill: 'forwards', easing: 'ease-in-out' });
  }
}
