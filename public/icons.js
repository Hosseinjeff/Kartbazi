// A single rounded stroke language for all controls; no icon fonts.
const strokes = {
  home:'M3 10 12 3l9 7v10H15v-7H9v7H3Z',
  back:'M9 5l7 7-7 7',
  gear:'M10 2h4l.6 2.6 2 .9 2.4-1.3 2 3.5-2 1.8v4.8l2 1.8-2 3.5-2.4-1.3-2 .9L14 22h-4l-.6-2.8-2-.9L5 19.6l-2-3.5 2-1.8V9.5L3 7.7l2-3.5 2.4 1.3 2-.9Z M15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0',
  close:'M5 5l14 14M19 5 5 19',plus:'M12 5v14M5 12h14',minus:'M5 12h14',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0Z',
  people:'M12 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M2 20a6.5 6 0 0 1 13 0ZM16 5a3.5 3.5 0 0 1 0 7M17 15q5 0 5 5h-4',
  invite:'M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M1.5 20a6.5 6 0 0 1 13 0ZM18 7v8m-4-4h8',
  table:'M9 4h6a8 8 0 0 1 0 16H9A8 8 0 0 1 9 4ZM9 7h6a5 5 0 0 1 0 10H9A5 5 0 0 1 9 7Z',
  mic:'M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6',
  mute:'M3 3l18 18M9 4a3 3 0 0 1 6 1v6M9 10q0 5 4 4M5 10v1a7 7 0 0 0 11 5.7M19 10v2M12 18v4m-3 0h6',
  music:'M9 18V5l12-2v13M9 9l12-2M9 18a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0M21 16a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0',
  audio:'M3 9h4l5-5v16l-5-5H3ZM16 9q3 3 0 6m3-9q6 6 0 12',
  bell:'M4 17h16l-2-4v-3a6 6 0 0 0-12 0v3ZM10 20q2 3 4 0M12 2v2',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.1',
  tick:'M4 12l5 5L20 6',play:'M6 3 21 12 6 21Z',pause:'M7 5v14M17 5v14',
  trophy:'M6 3h12v6a6 6 0 0 1-12 0ZM6 6H2q0 6 5 6m11-6h4q0 6-5 6M12 15v4m-5 2h10l-2-2H9Z',
  cards:'M6 5 3 6l3 15 5-1m-1-2L8 3l12-1 2 15ZM15 6l-2 4 3 3 2-4Z',
  shield:'M12 2 3 5v6q0 7 9 11 9-4 9-11V5ZM8 11l3 3 5-6',
  store:'M5 11v10h14V11M4 3h16l2 6q-2 5-5 1-2 4-5 0-3 4-5 0-3 4-5-1ZM10 21v-6h4v6',
  star:'M12 2l3 6.6 7 .9-5.2 5 1.4 7-6.2-3.6-6.2 3.6 1.4-7-5.2-5 7-.9Z',
  crown:'M3 6l4.8 5L12 4l4.2 7L21 6l-2 11H5ZM6 20h12',
  lock:'M6 10h12v11H6ZM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  copy:'M8 8h13v13H8ZM5 16H3V3h13v2',
  share:'M8 11l8-5M8 13l8 5M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  send:'M21 3 2 12l19 9-5-9ZM16 12H3',
  chat:'M4 4h16q2 0 2 2v10q0 2-2 2H9l-6 4 1-4q-2 0-2-2V6q0-2 2-2Zm3 7h.1m5 0h.1m5 0h.1',
  smile:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 14q4 5 8 0M8.5 9v.5m7-.5v.5',
  refresh:'M21 10a9 9 0 1 0-1 7M21 4v6h-6',
  menu:'M3 5h18M3 12h18M3 19h18',rank:'M3 21V10h6v11ZM9 21V3h6v18ZM15 21V14h6v7Z',
  edit:'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4',
  gift:'M2 8h20v4H2ZM4 12v9h16v-9M12 8v13M12 8Q3 8 6 4T12 8Q21 8 18 4T12 8',
  exit:'M10 4H3v16h7M8 12h13l-4-4m4 4-4 4',
  offline:'M3 3l18 18M4 7Q2 8 2 9m5-4q8-3 15 4M6 13q2-2 4-2m6 0 2 2M9 17q3-3 6 0m-3 3v.1',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zv14',
  arrow:'M5 9l7 7 7-7',
};
export function icon(name,size=22){
  return '<svg class="ico" aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(name==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+(strokes[name]||strokes.star)+'"/></svg>';
}
export function celebrate(win=false){
  if(!document.body||document.body.dataset.motion==='off'||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  const root=document.querySelector('dialog[open]')||document.body;
  if(!root.animate)return;
  for(let i=0;i<(win?20:12);i++){
    const coin=document.createElement('span');
    coin.className='coin-shower';
    const y= -(15 + Math.random()*23);
    const x=(i%2?-1:1)*(5+Math.random()*43);
    root.appendChild(coin);
    coin.animate([{opacity:0,transform:'scale(.5)'},{opacity:1,transform:'translate('+x*.65+'vw,'+y+'vh) rotateY(300deg)',offset:.39},
      {opacity:.9,offset:.75},{opacity:0,transform:'translate('+x+'vw,45vh) rotateY(830deg) rotateZ(120deg)'}],
    {duration:940+Math.random()*310,delay:i*20,easing:'cubic-bezier(.35,0,.65,1)',fill:'both'}).onfinish=()=>coin.remove();
  }
}

export function wireTableArt(){
  const commands={socialClose:'close',chatPackClose:'close',stickerClose:'close',giftClose:'close',tableMenuBtn:'menu',chatPanelBtn:'chat',giftBtn:'gift',stickerBtn:'smile',settingsBtn:'gear',musicBtn:'music',
    menuNewMatch:'refresh',menuHome:'home',leaveBtn:'exit',menuLobby:'table',chatPackBtn:'chat'};
  for(const [id,key] of Object.entries(commands)){
    const button=document.getElementById(id);
    button?.insertAdjacentHTML('afterbegin',icon(key,20));
  }
  for (const mic of document.querySelectorAll('.plate-mic'))mic.innerHTML=icon('mic',16);
  const badge=document.getElementById('trumpBadge');
  if(badge&&window.MutationObserver) {
    let previous=badge.dataset.suit;
    new MutationObserver(()=>{
      const suit=badge.dataset.suit;
      if(suit&&previous!==suit&&document.body.dataset.motion!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        badge.animate([{transform:'scale(.85)'},{transform:'scale(1.1)',offset:.48},{transform:'scale(1)'}],{duration:495,easing:'ease-out'});
      }
      previous=suit;
    }).observe(badge,{attributes:true,attributeFilter:['data-suit']});
  }
}
