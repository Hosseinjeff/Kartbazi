import { tunes, playRadif } from './radif.js';
import { icon } from './icons.js';
let audioCtx, musicBus, effectBus, stopLoop, activeTune=-1, mutedByGame=false;
const audioKeys={music:'pasur-music',effects:'pasur-sfx',track:'k-song',volume:'k-volume',sfxVolume:'k-sfx-volume'};
export function soundPrefs(){
  const stored=(key,def)=>{try{return localStorage.getItem(audioKeys[key])??def}catch{return def}};
  const level=(key,fallback)=>Math.min(100,Math.max(0,Number(stored(key,fallback))||0));
  return {music:stored('music','off')==='on', effects:stored('effects','on')==='on',
    track:Math.min(tunes.length-1,level('track',0)|0),volume:level('volume',35),sfxVolume:level('sfxVolume',65)};
}
function applySound(){
  const opts=soundPrefs();
  if(!audioCtx)return;
  musicBus.gain.setTargetAtTime(opts.volume/100,audioCtx.currentTime,.03);
  effectBus.gain.setTargetAtTime(opts.sfxVolume/100,audioCtx.currentTime,.02);
  const wanted=opts.music && !document.hidden && !mutedByGame && audioCtx.state==='running'?opts.track:-1;
  if(activeTune===wanted)return;
  stopLoop?.(); stopLoop=null;
  activeTune=wanted;
  if(wanted!==-1)stopLoop=playRadif(audioCtx,musicBus,wanted);
}
export function unlockSound(){
  try{
    if(!audioCtx){
      const Ctx=window.AudioContext||window.webkitAudioContext;
      if(!Ctx)return;
      audioCtx=new Ctx();
      musicBus=audioCtx.createGain(); effectBus=audioCtx.createGain();
      musicBus.connect(audioCtx.destination); effectBus.connect(audioCtx.destination);
      document.addEventListener('visibilitychange',applySound);
      window.addEventListener('pagehide',()=>{mutedByGame=true;applySound()});
      window.addEventListener('pageshow',()=>{mutedByGame=false;applySound()});
      window.addEventListener('storage',applySound);
    }
    if(audioCtx.state!=='running')audioCtx.resume().then(applySound).catch(()=>{});
    applySound();
  }catch{/* Audio is optional on older WebViews. */}
}
export function setGameAudioActive(flag){ mutedByGame=flag;applySound() }
export function setSound(name,value){
  if(!Object.hasOwn(audioKeys,name))return;
  try{localStorage.setItem(audioKeys[name],typeof value==='boolean'?(value?'on':'off'):String(value))}catch{}
  unlockSound();
}
export function playTableSound(event){
  if(audioCtx?.state!=='running'||!soundPrefs().effects)return;
  const ping=(f,delay,len,v)=>{
    const t=audioCtx.currentTime+delay,o=audioCtx.createOscillator(),g=audioCtx.createGain();
    o.type='triangle';o.frequency.value=f;
    g.gain.setValueAtTime(.001,t); g.gain.exponentialRampToValueAtTime(v,t+.007);
    g.gain.exponentialRampToValueAtTime(.0001,t+len);
    o.connect(g);g.connect(effectBus);o.start(t);o.stop(t+len+.01);
  };
  if(event==='win') [523,659,784,1046].forEach((f,i)=>ping(f,i*.086,.45,.085));
  else if(event==='trick'){ping(330,0,.18,.058);ping(440,.085,.2,.043)}
  else if(event==='deal'){[320,240,310,280].forEach((f,i)=>ping(f,i*.06,.055,.036))}
  else ping(event==='tap'?554:205,0,.082,.043);
}
export function mixerMarkup(){
  const opts=soundPrefs();
  const slider=(name,title)=>'<label class="sound-slide">'+title+'<input type="range" min="0" max="100" step="1" dir="ltr" data-channel="'+name+'" value="'+opts[name]+'"></label>';
  return '<label class="sound-song">آهنگ بازی<select data-channel="track">'+tunes.map(({name},i)=>'<option value="'+i+'" '+(i===opts.track?'selected':'')+'>'+name+'</option>').join('')+'</select></label>'+slider('volume','بلندی موسیقی')+slider('sfxVolume','بلندی افکت‌ها');
}
export function wireTableAudio(button,musicToggle,effectsToggle){
  if(!button||!musicToggle||!effectsToggle)return;
  const panel=musicToggle.closest?.('#settingsPanel');
  panel?.insertAdjacentHTML('beforeend', mixerMarkup());
  function refresh(){
    const a=soundPrefs();
    musicToggle.checked=a.music;effectsToggle.checked=a.effects;
    button.innerHTML=icon('music',24);
    button.setAttribute('aria-pressed',String(a.music));
    button.setAttribute('aria-label',a.music?'خاموش کردن موسیقی':'روشن کردن موسیقی');
  }
  button.addEventListener('click',()=>{setSound('music',!soundPrefs().music);refresh()});
  musicToggle.addEventListener('change',()=>{setSound('music',musicToggle.checked);refresh()});
  effectsToggle.addEventListener('change',()=>{setSound('effects',effectsToggle.checked);refresh();playTableSound('tap')});
  panel?.addEventListener('input',({target})=>{
    if(!target.dataset.channel)return;
    setSound(target.dataset.channel,target.value);
    if(target.dataset.channel==='track'){setSound('music',true);refresh()}
  });
  document.addEventListener('pointerdown',unlockSound,{once:true});
  document.addEventListener('keydown',unlockSound,{once:true});
  if(navigator.userActivation?.isActive)unlockSound();
  refresh();
}
