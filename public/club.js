import { icon, celebrate } from './icons.js';
import { clubSession } from './club-session.js';
import { mountAppearance, readAppearance } from './table-settings.js';
import { playTableSound, setSound, setGameAudioActive, unlockSound } from './table-audio.js';
import { pages, games, modes, screenMap, roomList, btn, esc, go, num, chip, art, block, tabs, accountBar, titleBar, dock, groupForm, createTableForm, networkSubmit, itemArt } from './club-views.js';

const byId=id=>document.getElementById(id);
const sheet=byId('sheet'),page=byId('page'),frame=byId('gameFrame');
const get=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('club:'+key))??fallback}catch{return fallback}};
const save=(key,value)=>{try{localStorage.setItem('club:'+key,JSON.stringify(value))}catch{}};
const demo=typeof GAMES!=='undefined';
const params=new URLSearchParams(location.search);
const looks=mountAppearance(null,{practice:true});
const emptyPlayer={name:'بازیکن',level:1,xpIntoLevel:0,xpPerLevel:100,coins:null,diamonds:null};
const state={demo,page:'home',online:false,p:emptyPlayer,data:null,link:'',rooms:null,
  banner:0,period:'week',rankGame:'all',kind:'coins',clanPanel:'members',clanTab:'find',
  game:Object.hasOwn(games,params.get('game'))?params.get('game'):'all',
  mode:Object.hasOwn(modes,params.get('mode'))?params.get('mode'):'all',
  fee:'all',notify:get('notify',true),language:get('language','fa'),score:get('scores',{game:'hokm',rows:[]})};
const session=clubSession({demo,receive});
let msgTimer,adTimer,request=0,inviteChecked=false,openGame='',waiting=false;
function toast(text){
  if(!text)return;
  const el=byId('notice');
  el.textContent=String(text).replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
  el.hidden=false;clearTimeout(msgTimer);msgTimer=setTimeout(()=>el.hidden=true,3500);
}
function prize(text){
  toast(text);
  celebrate();playTableSound('win');
}
function dialog(title,content){
  sheet.innerHTML='<div class="sheet-title"><h2 id="sheetTitle">'+title+'</h2><button class="square" aria-label="بستن" data-act="close">'+icon('close')+'</button></div>'+content;
  if(!sheet.open)sheet.showModal();
}
function close(){if(sheet.open)sheet.close();clearInterval(adTimer)}
sheet.addEventListener('close',()=>clearInterval(adTimer));
sheet.addEventListener('click',e=>{
  if(e.target!==sheet)return;
  const r=sheet.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();
});
function approve(title,desc,act,arg,label='تأیید'){
  dialog(title,desc+'<div class="actions">'+btn(act,label,'gold',arg)+btn('close','انصراف','quiet')+'</div>');
}
function updateAccount(p){
  state.p=p;
  const base=/^https?:/.test(location.protocol)&&(!demo||!['localhost','127.0.0.1'].includes(location.hostname))?location.origin+location.pathname:'https://kartbazi-practice.growntune8.chatgpt.site/';
  state.link=base+'?ref='+p.code;
  try{
    localStorage.setItem('kb-gear-'+(demo?'practice':'real'),JSON.stringify({back:p.shop.back,felt:p.shop.felt,avatar:p.shop.avatar,vip:p.vip}));
  }catch{}
  if(!inviteChecked){
    inviteChecked=true;
    const ref=params.get('ref')?.toUpperCase();
    if(ref&&ref!==p.code&&!p.referred){
      if(!p.gamesPlayed)approve('دعوت به کارت‌بازی','<p>کد <bdi>'+esc(ref)+'</bdi> به‌عنوان معرف شما ثبت شود؟</p>','acceptCode',ref);
      else if(demo)toast('دعوت دوستان در این نسخه نمایشی است.');
    }
  }
}
function receive(msg){
  const s=state;
  if(msg.type==='profile'){
    const first=s.p===emptyPlayer;
    s.online=!s.demo;
    updateAccount(msg.profile);
    if(!s.demo)try{localStorage.setItem('pasur-name',s.p.name)}catch{}
    if(first||!['clan','invite','rank','local'].includes(s.page))render();
    else byId('account').innerHTML=accountBar(s);
    if(first)refresh();
  }else if(msg.type==='club'){
    if(msg.data.amount)prize('جایزهٔ '+num(msg.data.amount)+' سکه‌ای دریافت شد.');
    if(msg.data.notice)toast(msg.data.notice);
    if(msg.request===request&&msg.page===s.page){
      if(!msg.data.notice&&JSON.stringify(s.data)===JSON.stringify(msg.data))return;
      s.data=msg.data;render();
    }
  }else if(msg.type==='disconnected'){
    s.online=false;s.rooms=null;s.p=emptyPlayer;s.data=null;waiting=false;
    close();render();
  }else if(msg.type==='dailyResult'){
    if(msg.granted)prize('هدیهٔ امروز · '+num(msg.amount)+' سکه'+(msg.diamonds?' و '+num(msg.diamonds)+' الماس':''));
    else toast('هدیهٔ امروز قبلاً دریافت شده است.');
  }else if(msg.type==='shopResult'){
    if(msg.action==='buy'&&msg.bought)prize('خرید انجام شد.');
    else toast(msg.action==='buy'?'این مورد را دارید.':'انتخاب شما ذخیره شد.');
    const kind=msg.item?.kind;
    if(kind==='back')looks.set('back','equipped');
    if(kind==='felt')looks.set('surface','felt');
  }else if(msg.type==='adResult'){
    if(msg.granted)prize(num(msg.coins)+' سکه به حساب شما اضافه شد.');
  }else if(msg.type==='error'){
    waiting=false;
    toast(/[آ-ی]/.test(msg.message)?msg.message:'درخواست انجام نشد. موجودی یا دسترسی را بررسی کنید.');
  }
}
async function rooms(){
  if(!state.online||state.page!=='lobby')return;
  try{
    const res=await fetch('/api/rooms',{cache:'no-store',signal:AbortSignal.timeout(4200)});
    if(!res.ok)throw Error();
    state.rooms=await res.json();
  }catch{state.rooms=null}
  if(byId('tables'))byId('tables').innerHTML=roomList(state);
}
function query(extra={}){
  const group=state.data?.groups?.find(g=>g.role);
  session.send({type:'club',request:++request,page:state.page,game:state.rankGame,weekly:state.period==='week',group:group?.id,...extra});
}
function refresh(){
  if(state.p===emptyPlayer)return;
  if(['clan','invite','rank'].includes(state.page))query();
  if(state.page==='lobby')rooms();
}
function render(transition=false){
  const s=state;
  if(openGame)return;
  document.title=pages[s.page]+' | کارت‌بازی';
  document.body.dataset.route=s.page;
  byId('account').innerHTML=accountBar(s);
  byId('dock').innerHTML=dock(s);
  const needAccount=!['home','lobby','rules','settings','local'].includes(s.page)&&s.p===emptyPlayer;
  const compose=()=>needAccount?block('حساب در دسترس نیست','پس از اتصال، حساب شما از سرور خوانده می‌شود.',btn('retry','اتصال دوباره','gold'),'offline'):screenMap[s.page](s);
  let draft=byId('chatForm')?.elements.text.value,editing=document.activeElement===byId('chatForm')?.elements.text;
  const tabScroll=Array.from(page.querySelectorAll('.tabs'),el=>el.scrollLeft);
  page.innerHTML=(s.page==='home'?'':titleBar(s))+compose();
  if(!transition)page.querySelectorAll('.tabs').forEach((el,i)=>el.scrollLeft=tabScroll[i]||0);
  if(s.page==='clan'&&byId('messages')){
    byId('messages').scrollTop=byId('messages').scrollHeight;
    const input=byId('chatForm').elements.text;
    input.value=draft||'';
    if(editing)input.focus({preventScroll:true});
  }
  if(transition){
    window.scrollTo(0,0);
    if(document.body.dataset.motion!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      page.animate([{opacity:.35,transform:'translate3d(-14px,0,0)'},{opacity:1,transform:'none'}],{duration:210,easing:'cubic-bezier(.2,.72,.32,1)'});
    }
  }
}
function goPage(dest){
  if(location.hash==='#'+dest){render(true);refresh()}
  else location.hash=dest;
}
function route(){
  close();
  const dest=location.hash.slice(1);
  if(demo&&['play-hokm','play-shelem'].includes(dest)){
    const game=dest.slice(5);
    openGame=game; byId('hall').hidden=true;
    byId('notice').hidden=true;frame.hidden=false;
    setGameAudioActive(true);
    frame.srcdoc=GAMES[game].replace('/* game stylesheet */',()=>gameStyles);
    return;
  }
  if(openGame){
    openGame='';frame.hidden=true;frame.srcdoc='';byId('hall').hidden=false;
    Object.assign(looks.values,readAppearance());
    document.body.dataset.motion=looks.values.motion;
    setGameAudioActive(false);
  }
  state.page=Object.hasOwn(pages,dest)?dest:'home';
  state.data=null;state.clanPanel='members';state.clanTab='find';
  render(true);refresh();
}
frame.addEventListener('load',()=>{
  if(!openGame)return;
  const doc=frame.contentDocument;
  for(const a of doc.querySelectorAll('a[href="index.html"]'))a.addEventListener('click',ev=>{ev.preventDefault();history.replaceState(null,'','#home');route()});
  doc.addEventListener('kartbazi:finished',ev=>{
    session.finish(openGame,ev.detail.won);
  });
});
function playMenu(){
  dialog('شروع بازی','<div class="choose-games">'+['hokm','shelem'].map((game,i)=>btn('bot',art(i?12:7)+'<strong>'+games[game]+'</strong><small>با ربات‌ها</small>','choice',game)).join('')+
    '<div class="line"><span>سطح ربات‌ها</span>'+tabs('level',{easy:'آسان',normal:'معمولی',hard:'سخت'},readAppearance().difficulty)+'</div>'+go('lobby','تالار چندنفره','ruby wide')+go('rules','راهنمای بازی','quiet wide'));
}
function transact(itemId){
  const p=state.p,item=p.shop.catalog.find(i=>i.id===itemId);
  if(!item)return;
  const balance=p[item.currency],enough=balance>=item.price;
  const body='<div class="purchase"><div class="showcase">'+itemArt(item)+'</div><h3>'+esc(item.name)+'</h3><p>'+esc(item.desc)+'</p></div><div class="row">موجودی'+chip(balance,item.currency)+'</div><div class="row">هزینه'+chip(item.price,item.currency)+'</div>';
  if(enough)approve('تأیید خرید',body+'<div class="row">مانده'+chip(balance-item.price,item.currency)+'</div>','purchase',itemId,'خرید');
  else dialog('موجودی کافی نیست',body+'<p>برای خرید این مورد '+num(item.price-balance)+' '+(item.currency==='coins'?'سکه':'الماس')+' دیگر نیاز دارید.</p>'+go('daily','هدیهٔ روزانه','gold wide'));
}
function confirmJoin(msg,fee=0){
  if(waiting)return;
  if(fee>state.p.coins){toast('سکهٔ کافی برای ورود ندارید.');return}
  waiting=true;session.send({...msg,name:state.p.name});
  setTimeout(()=>waiting=false,4000);
}
function startAd(){
  let i=5;
  dialog('تبلیغ آزمایشی','<div class="purchase">'+art(14)+'<p>این نمایش تمرینی است.</p><strong id="timer">'+num(i)+'</strong></div>'+btn('close','انصراف','quiet wide'));
  adTimer=setInterval(()=>{
    if(!sheet.open||!byId('timer'))return clearInterval(adTimer);
    byId('timer').textContent=num(--i);
    if(i===0){close();session.send({type:'adWatch'})}
  },1000);
}
async function copyText(t){
  try{await navigator.clipboard.writeText(t);toast('کپی شد.')}
  catch{dialog('کپی دستی','<input readonly dir="ltr" id="manual" value="'+esc(t)+'">');byId('manual').select()}
}
function formCode(id,title,n=10){
  dialog(title,'<form id="'+id+'"><input name="code" dir="ltr" required maxlength="'+n+'" minlength="'+n+'" pattern="[a-zA-Z]{'+n+'}" autocomplete="off" aria-label="'+title+'" placeholder="کد '+num(n)+' حرفی">'+(id==='codeForm'?networkSubmit(state,'پیوستن'):'<button class="gold wide">ثبت</button>')+'</form>');
}
async function act(action,arg,el){
  const s=state;
  const mine=s.data?.groups?.find(g=>g.role);
  const [a,b]=arg.split(':');
  switch(action){
    case 'close':close();break;
    case 'banner':s.banner=+arg;render();break;
    case 'play':playMenu();break;
    case 'bot':close();if(s.demo)goPage('play-'+arg);else location.assign(arg+'.html');break;
    case 'tab':
      if(a==='level'){looks.set('difficulty',b);playMenu();return}
      if(a==='localGame'){s.score=get('score-'+b,{game:b,rows:[]});storeScore();return}
      s[a]=b;
      if(a==='period'||a==='rankGame'){s.data=null;refresh()}
      render();break;
    case 'filter':s.game=a;s.mode=b;s.fee='all';goPage('lobby');break;
    case 'refresh':if(!s.demo&&!s.online)session.connect();else if(s.demo)toast('نسخهٔ تمرینی به تالار آنلاین متصل نیست.');rooms();break;
    case 'retry':session.connect();break;
    case 'create':dialog('ساخت میز',createTableForm(s));break;
    case 'private':
      s.game=s.score.game;dialog('میز دوستان',createTableForm(s));byId('createForm').elements.access.value='private';break;
    case 'join':{
      const r=s.rooms.find(r=>r.id===arg);
      if(r.entryFee)approve('ورود به میز','<div class="row">'+games[r.game]+' · '+modes[r.mode]+chip(r.entryFee)+'</div>','enter',arg,'پیوستن');
      else confirmJoin({type:'join',roomId:arg});break;
    }
    case 'enter':close();confirmJoin({type:'join',roomId:arg},s.rooms.find(r=>r.id===arg)?.entryFee);break;
    case 'code':formCode('codeForm','ورود با کد میز',5);break;
    case 'daily':session.send({type:'daily'});break;
    case 'ad':startAd();break;
    case 'claim':query({op:'claim',reward:arg});break;
    case 'buy':transact(arg);break;
    case 'purchase':close();session.send({type:'shopBuy',itemId:arg});break;
    case 'equip':session.send({type:'shopEquip',itemId:arg});break;
    case 'rename':dialog('نام بازیکن','<form id="renameForm"><input name="name" aria-label="نام" required maxlength="24" value="'+esc(s.p.name)+'"><button class="gold wide">ذخیره</button></form>');break;
    case 'copy':await copyText(arg==='code'?s.p.code:s.link);break;
    case 'share':
      if(navigator.share){
        try{await navigator.share({title:'کارت‌بازی',text:'با هم حکم و شلم بازی کنیم. کد دعوت من '+s.p.code,url:s.link})}
        catch(err){if(err.name!=='AbortError')await copyText(s.link)}
      }else await copyText(s.link);
      break;
    case 'redeem':formCode('inviteForm','کد معرف');break;
    case 'acceptCode':close();session.send({type:'club',op:'redeem',page:'invite',code:arg});break;
    case 'look':looks.set(a,b);render();break;
    case 'newGroup':dialog('ساخت اتحاد',groupForm());break;
    case 'joinClan':case 'withdraw':s.clanPanel='members';query({op:action==='joinClan'?'join':'withdraw',group:arg});break;
    case 'clanSection':s.clanPanel=arg;render();break;
    case 'inviteMember':formCode('memberForm','کد دعوت بازیکن');break;
    case 'announce':dialog('اطلاعیهٔ اتحاد','<form id="announceForm"><textarea name="text" maxlength="200" required>'+esc(mine.announcement)+'</textarea><button class="gold wide">انتشار</button></form>');break;
    case 'manage':{
      const m=mine.members.find(m=>m.code===arg);
      dialog('مدیریت '+esc(m.name),(mine.role==='leader'?btn(m.role==='officer'?'demote':'promote',m.role==='officer'?'تغییر به عضو':'ارتقا به مدیر','gold wide',arg):'')+btn('kick','حذف از گروه','ruby wide',arg));
      break;
    }
    case 'kick':approve('حذف عضو','<p>'+esc(mine.members.find(m=>m.code===arg).name)+' از اتحاد حذف شود؟</p>','removeMember',arg,'حذف');break;
    case 'leave':approve('خروج از اتحاد','<p>'+(mine.role==='leader'?(mine.members.length>1?'رهبری به مدیر یا عضو بعدی منتقل می‌شود.':'شما آخرین عضو هستید. این اتحاد حذف می‌شود.'):'عضویت شما پایان می‌یابد.')+'</p>','leaveNow','','خروج');break;
    case 'approve':case 'reject':case 'removeMember':case 'leaveNow':case 'promote':case 'demote':
      close();query({op:({removeMember:'kick',leaveNow:'leave'})[action]||action,target:arg});break;
    case 'undo':s.score.rows.pop();storeScore();break;
    case 'resetScore':approve('شروع دوباره','<p>امتیازهای این دورهمی پاک شوند؟</p>','resetNow','');break;
    case 'resetNow':close();s.score.rows=[];storeScore();break;
  }
}
function storeScore(){save('scores',state.score);save('score-'+state.score.game,state.score);render()}
const latin=t=>t.trim().replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
document.addEventListener('submit',ev=>{
  ev.preventDefault();
  const form=ev.target,f=Object.fromEntries(new FormData(form));
  let code=f.code?.trim().toUpperCase();
  if(f.name!=null&&!f.name.trim()){form.elements.name.focus();return}
  if(f.text!=null&&!f.text.trim()){form.elements.text.focus();return}
  close();
  switch(form.id){
    case 'createForm':confirmJoin({type:'create',game:f.game,mode:f.mode,private:f.access==='private',botLevel:f.difficulty,entryFee:+f.fee},+f.fee);break;
    case 'codeForm':confirmJoin({type:'joinCode',code});break;
    case 'renameForm':session.send({type:'identify',name:f.name.trim(),playerId:state.p.id});break;
    case 'inviteForm':query({op:'redeem',code});break;
    case 'groupForm':state.clanPanel='members';query({...f,op:'create',minimum:+f.minimum,emblem:+f.emblem});break;
    case 'memberForm':query({op:'invite',target:code});break;
    case 'announceForm':query({op:'announce',text:f.text});break;
    case 'chatForm':form.reset();query({op:'chat',text:f.text});break;
    case 'pointsForm':{
      const v=[latin(f.a),latin(f.b)];
      const limit=state.score.game==='shelem'?165:3;
      if(!v.every(x=>/^-?\d+$/.test(x)&&Math.abs(+x)<=limit)){toast('امتیاز معتبر تا '+num(limit)+' وارد کنید.');return}
      state.score.rows.push(v.map(Number));storeScore();break;
    }
  }
});
document.addEventListener('input',({target:t})=>{
  if(t.dataset.channel){
    setSound(t.dataset.channel,t.value);
    if(t.dataset.channel==='track'){setSound('music',true);page.querySelector('[data-key=music]').checked=true}
  }
});
document.addEventListener('change',({target:t})=>{
  if(t.closest('#createForm')){
    if(t.name==='fee')byId('pot').innerHTML=chip(Math.floor(t.value*4*.9));
    return;
  }
  const name=t.dataset.key||t.name;
  if(['game','mode','fee'].includes(name)){
    state[name]=t.value;byId('tables').innerHTML=roomList(state);
  }else if(name==='language'||name==='notify'){
    save(name,state[name]=name==='notify'?t.checked:t.value);
    if(name==='language')toast('زبان بازی فارسی است.');
  }else if(name==='effects'||name==='music'){
    setSound(name,t.checked);if(t.checked)playTableSound('tap');
  }else if(name==='difficulty')looks.set(name,t.value);
  else if(name==='motion')looks.set(name,t.checked?'on':'off');
});
document.addEventListener('click',ev=>{
  const el=ev.target.closest('a,button');
  if(!el||el.disabled)return;
  unlockSound();playTableSound('tap');
  if(el.dataset.kind)state.kind=el.dataset.kind;
  if(el.dataset.act)act(el.dataset.act,el.dataset.arg||'',el);
  if(el.tagName==='A'&&el.hash===location.hash){ev.preventDefault();close();render(true);refresh()}
});
window.addEventListener('hashchange',route);
window.addEventListener('pagehide',()=>session.close());
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
setInterval(()=>{
  if(document.hidden||openGame||sheet.open||!state.online)return;
  if(['lobby','clan','invite','rank'].includes(state.page))refresh();
},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!openGame&&state.online)refresh()});
route();session.connect();
