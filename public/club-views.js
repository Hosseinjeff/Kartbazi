import { icon } from './icons.js';
import { soundPrefs, mixerMarkup } from './table-audio.js';
import { tableSurfaces, readAppearance } from './table-settings.js';
import { referralSteps, achievementBonus } from '../src/community.js';
import { DAILY_LADDER, DAY7_DIAMONDS, ENTRY_FEES } from '../src/player-core.js';

export const pages={home:'خانه',lobby:'تالار',shop:'فروشگاه',profile:'پروفایل',clan:'اتحاد',rank:'رده‌بندی',daily:'هدیهٔ روزانه',settings:'تنظیمات',invite:'دعوت از دوستان',achievements:'تالار افتخارات',local:'دورهمی حضوری',rules:'راهنمای بازی'};
export const games={hokm:'حکم',shelem:'شلم'};
export const modes={silent:'سکوت',voice:'ویس‌چت'};
export const roles={leader:'رهبر',officer:'مدیر',member:'عضو'};
export const rules={open:'آزاد',request:'با درخواست',invite:'فقط با دعوت'};
export const shopKinds={coins:'سکه',diamonds:'الماس',vip:'ویژه',back:'پشت ورق',felt:'میز',avatar:'آواتار',boost:'تجربه',sticker:'شکلک'};
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digits=v=>String(v).replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
export const num=v=>v==null?'–':Number(v).toLocaleString('fa-IR');
export const art=(n,className='')=>'<i class="art a'+n+' '+className+'" aria-hidden="true"></i>';
export const chip=(n,kind='coins')=>'<span class="chip '+kind+'" aria-label="'+num(n)+' '+(kind==='coins'?'سکه':'الماس')+'">'+art(kind==='coins'?8:9)+'<bdi>'+num(n)+'</bdi></span>';
export const btn=(act,label,cls='',arg='',disabled=false)=>'<button type="button" class="'+cls+'" data-act="'+act+'" data-arg="'+esc(arg)+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
export const go=(page,label,cls='')=>'<a href="#'+page+'" class="'+cls+'">'+label+'</a>';
export const meter=(a,b)=>'<progress value="'+Math.min(Math.max(a||0,0),b)+'" max="'+b+'"></progress>';
export const select=(name,labels,value,title='')=>'<label class="field">'+(title?'<span>'+title+'</span>':'')+'<select name="'+name+'" aria-label="'+(title||'انتخاب')+'">'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'"'+(String(value)===k?' selected':'')+'>'+v+'</option>').join('')+'</select></label>';
export const tabs=(name,choices,current)=>'<div class="tabs" role="group">'+Object.entries(choices).map(([key,label])=>'<button type="button" data-act="tab" data-arg="'+name+':'+key+'" aria-pressed="'+(key===current)+'">'+label+'</button>').join('')+'</div>';
export const plate=(title,inside,extra='')=>'<section class="panel '+extra+'">'+(title?'<h2>'+title+'</h2>':'')+inside+'</section>';
export const block=(title,message,control='',pic='info')=>'<div class="empty">'+icon(pic,36)+'<h3>'+title+'</h3><p>'+message+'</p>'+control+'</div>';
const avatarIndex={'avatar-fox':3,'avatar-lion':2,'avatar-royal':1,'avatar-crown':0};
export function portrait(p,large=false){
  const avatar=p?.avatar||p?.shop?.avatar||'avatar-classic';
  const i=avatarIndex[avatar]??0;
  return '<span class="portrait '+(p?.vip?'vip ':'')+(large?'large':'')+'">'+art(i)+(avatar!=='avatar-classic'?'<i class="crest">'+icon(avatar==='avatar-crown'?'crown':'star',13)+'</i>':'')+'</span>';
}
const progressLine=p=>'<div class="xp"><span>سطح '+num(p.level)+'</span><bdi dir="ltr">'+num(p.xpIntoLevel)+' / '+num(p.xpPerLevel)+'</bdi></div>'+meter(p.xpIntoLevel,p.xpPerLevel);
export function accountBar(s){
  const p=s.p, wallet=(kind,val)=>'<a class="balance" href="#shop" data-kind="'+kind+'">'+chip(val,kind)+'<span>'+icon('plus',15)+'</span></a>';
  return '<div class="bar">'+go('profile',portrait(p)+'<span class="bio"><span class="identity-name"><b>'+esc(digits(p.name))+'</b>'+(s.demo&&s.page==='home'?'<small>تمرینی</small>':'')+'</span>'+progressLine(p)+'</span>','identity')+
    '<div class="funds">'+wallet('coins',p.coins)+wallet('diamonds',p.diamonds)+'</div>'+
    '<a class="special '+(p.vip?'on':'')+'" href="#shop" data-kind="vip" aria-label="عضویت ویژه">'+art(7)+'<span>ویژه</span></a>'+
    '<a href="#settings" class="square" aria-label="تنظیمات">'+icon('gear',24)+'</a></div>';
}
export function dock(s){
  const labels={home:icon('home'),lobby:art(12),shop:art(11),profile:art(0),clan:art(10),rank:art(4)};
  return '<div class="dockbar">'+Object.entries(labels).map(([k,mark])=>'<a href="#'+k+'" '+(s.page===k?'aria-current="page"':'')+'><span>'+mark+'</span>'+pages[k]+'</a>').join('')+'</div>';
}
export function titleBar(s){
  return '<div class="page-heading"><a href="#home" class="square" aria-label="بازگشت به خانه">'+icon('back')+'</a><h1>'+pages[s.page]+'</h1><span class="mode-label">'+(s.demo?'تمرینی':s.online?'آنلاین':'آفلاین')+'</span></div>';
}

const divider='<i class="filigree" aria-hidden="true"></i>';
const events=[
  ['daily','هفت روز، هفت هدیه','روز هفتم، پاداش الماس',5],
  ['invite','جشن دوستان','جایزهٔ اولین دعوت',14],
  ['achievements','چالش بردها','نشان ده پیروزی',4],
];
export function homeScreen(s){
  const modesHTML=['hokm','shelem'].flatMap(game=>['silent','voice'].map(mode=>{
    const suit=game==='hokm'?'M12 1C8 5 2 9 2 14Q3 21 11 17L8 23H16L13 17Q21 21 22 14C22 9 16 5 12 1':'M12 22C-7 8 6-3 12 6 18-3 31 8 12 22';
    return btn('filter','<span class="mini-fan" aria-hidden="true"><i></i><i></i><i><svg viewBox="0 0 24 24"><path d="'+suit+'"/></svg></i></span><span class="mode-copy"><strong>'+games[game]+'</strong><span>'+icon(mode==='voice'?'mic':'mute',17)+modes[mode]+'</span></span>','mode-card '+game+' '+mode,game+':'+mode);
  })).join('');
  const links=[['daily',6,'هدیهٔ روزانه'],['invite',13,'دعوت دوستان'],['achievements',4,'افتخارات']];
  const [to,caption,sub,n]=events[s.banner];
  return '<section class="palace">'+
    '<div class="hero"><div class="hero-content">'+divider+'<h1>کارت‌بازی</h1><p>حکم و شلم</p>'+
      btn('play',icon('play',22)+'شروع بازی','gold start')+
      go('local',icon('people',18)+'دورهمی (حضوری)','local-link')+'</div><i class="glint g1"></i><i class="glint g2"></i></div>'+
    '<div class="extras"><div class="rewards">'+links.map(([url,index,label])=>go(url,art(index)+'<strong>'+label+'</strong>'+(url==='daily'&&s.p.daily?.canClaim&&s.notify?'<i class="badge"></i>':''),'reward '+url)).join('')+'</div>'+
    '<section class="event" aria-label="رویدادها">'+go(to,art(n)+'<span><b>'+caption+'</b><small>'+sub+'</small></span>','offer')+
    '<div class="dots">'+events.map((e,i)=>'<button data-act="banner" data-arg="'+i+'" aria-label="'+e[1]+'" aria-pressed="'+(s.banner===i)+'"></button>').join('')+'</div></section></div></section>'+
    '<section class="modes"><div class="strip"><h2>'+icon('table')+'میزهای بازی</h2>'+go('lobby','همهٔ میزها','more')+'</div><div class="mode-grid">'+modesHTML+'</div></section>';
}
export function lobbyScreen(s){
  const filters=select('game',{all:'همهٔ بازی‌ها',...games},s.game,'بازی')+select('mode',{all:'همهٔ حالت‌ها',...modes},s.mode,'صدا')+
    select('fee',{all:'همهٔ ورودی‌ها',free:'رایگان',afford:'در حد موجودی'},s.fee,'ورودی');
  return plate('','<div class="actions">'+btn('create',icon('plus')+'ساخت میز','gold')+btn('code',icon('lock',18)+'ورود با کد','ruby')+'</div><div class="filters">'+filters+'</div>')+
    '<div class="strip"><h2>میزهای باز</h2>'+btn('refresh',icon('refresh',18)+'تازه‌سازی','more')+'</div><div id="tables">'+roomList(s)+'</div>';
}
export function roomList(s){
  if(!s.online||s.rooms===null)return block('تالار آفلاین است',s.demo?'این نسخه برای تمرین با ربات‌هاست. برای دیدن بازیکنان و ساخت میز، به سرور بازی وصل شوید.':'ارتباط با سرور برقرار نیست. پس از اتصال، میزهای باز همین‌جا نمایش داده می‌شوند.',btn('play','بازی با ربات‌ها','gold'),'offline');
  const rooms=s.rooms.filter(r=>(s.game==='all'||r.game===s.game)&&(s.mode==='all'||r.mode===s.mode)&&(s.fee==='all'||Number(r.entryFee)<=(s.fee==='free'?0:s.p.coins)));
  return rooms.map(r=>plate('','<div class="row"><strong>'+games[r.game]+'</strong><span class="line">'+icon(r.mode==='silent'?'mute':'mic',16)+modes[r.mode]+'</span><span class="line">'+icon('people',17)+num(r.humanCount)+'/۴</span>'+chip(r.entryFee)+'</div><div class="row"><span class="grow">'+r.players.map(name=>esc(digits(name))).join('، ')+'</span>'+btn('join','پیوستن','gold compact',r.id)+'</div>')).join('')||block('میز بازی پیدا نشد',s.rooms.length?'فیلترها را تغییر دهید یا میز تازه‌ای بسازید.':'اولین میز را شما بسازید.',btn('create','ساخت میز','ruby'),'table');
}
export function createTableForm(s){
  const fees=Object.fromEntries(ENTRY_FEES.map(f=>[f,f?num(f)+' سکه':'رایگان']));
  return '<form id="createForm">'+select('game',games,s.game==='all'?'hokm':s.game,'بازی')+select('mode',modes,s.mode==='all'?'silent':s.mode,'نوع گفتگو')+
   select('fee',fees,0,'ورودی')+select('access',{public:'عمومی',private:'خصوصی'},'public','دسترسی')+
   select('difficulty',{easy:'آسان',normal:'معمولی',hard:'سخت'},readAppearance().difficulty,'سطح ربات‌ها')+
   '<div class="row"><span>جایزهٔ میز چهارنفره</span><span id="pot">'+chip(0)+'</span></div><small>۱۰٪ ورودی‌ها سهم میز است.</small>'+networkSubmit(s,'ساخت میز')+'</form>';
}
export function networkSubmit(s,title){
  return (s.online?'':'<p class="muted">این گزینه به سرور بازی نیاز دارد.</p>')+'<button class="gold wide" '+(!s.online?'disabled':'')+'>'+title+'</button>';
}

const targets={'first-win':['wins',1],'win-10':['wins',10],'win-50':['wins',50],'games-10':['gamesPlayed',10],'games-100':['gamesPlayed',100],'streak-7':['streak',7],'rich-5000':['coins',5000],'first-table':['paid',1],'shop-first':['purchase',1]};
function rewardRow(s,id,name,done,current,total,amount,visual){
  const claimed=s.p.claims.includes(id);
  return '<div class="row task">'+visual+'<div class="grow"><b>'+name+'</b><small><bdi dir="ltr">'+num(done?total:Math.min(current,total))+' / '+num(total)+'</bdi></small>'+meter(done?total:current,total)+'</div>'+
    '<div class="claim">'+chip(amount)+btn('claim',claimed?'دریافت شد':done?'دریافت':'قفل',done&&!claimed?'gold compact':'quiet compact',id,!done||claimed)+'</div></div>';
}
export function achievementPage(s){
  const p=s.p, count=p.achievements.filter(a=>a.unlocked).length;
  return plate('', '<div class="row">'+art(4)+'<div class="grow"><h2>'+num(count)+' از '+num(p.achievements.length)+' نشان</h2>'+meter(count,p.achievements.length)+'</div></div>','highlight')+
  plate('',p.achievements.map(a=>{
    const [key,total]=targets[a.id];
    return rewardRow(s,a.id,a.name,a.unlocked,(key==='streak'?p.daily.streak:p[key])||0,total,achievementBonus,art(a.unlocked?4:10,a.unlocked?'':'locked'));
  }).join(''));
}
export function dailyPage(s){
  const d=s.p.daily;
  const calendar=DAILY_LADDER.map((n,i)=>{
    const complete=i+1<d.day||i+1===d.day&&!d.canClaim,active=i+1===d.day&&d.canClaim;
    return '<div class="day '+(complete?'earned':active?'today':'')+'"><b>روز '+num(i+1)+'</b>'+art(i===6?5:i>3?14:8)+chip(n)+(i===6?chip(DAY7_DIAMONDS,'diamonds'):'')+(complete?icon('tick'):active?'<small>امروز</small>':icon('lock',16))+'</div>';
  }).join('');
  return plate('','<div class="row">'+art(6)+'<div class="grow"><h2>'+num(d.canClaim?d.day-1:d.day)+' روز پیاپی</h2><small>هفت روز سر بزنید و روز آخر الماس بگیرید.</small>'+meter(d.canClaim?d.day-1:d.day,7)+'</div></div>','highlight')+
   plate('','<div class="calendar">'+calendar+'</div>'+btn('daily',d.canClaim?'گرفتن هدیهٔ امروز '+chip(d.nextAmount):'هدیهٔ امروز را گرفتید','gold wide','',!d.canClaim))+
   plate('جایزهٔ تمرینی','<div class="row"><small>نمایش آزمایشی تبلیغ · '+num(s.p.ads.remaining)+' فرصت باقی مانده</small>'+btn('ad','تماشا '+chip(s.p.ads.coins),'ruby compact','',!s.p.ads.remaining)+'</div>');
}
export function invitePage(s){
  const p=s.p, friends=s.data?.friends||[], qualified=friends.filter(f=>f.games).length;
  return plate('','<div class="row">'+art(13)+'<div class="grow"><h2>کد دعوت شما</h2><bdi class="code">'+p.code+'</bdi></div>'+btn('copy',icon('copy')+'کپی','ruby compact','code')+'</div><input dir="ltr" readonly aria-label="لینک دعوت" value="'+esc(s.link)+'"><div class="actions">'+btn('share',icon('share',19)+'اشتراک‌گذاری','gold')+btn('copy','کپی لینک','ruby','link')+'</div>'+(p.referred?'<small>دعوت شما ثبت شده است.</small>':!p.gamesPlayed?btn('redeem','کد معرف دارم','quiet wide'):'') ,'highlight')+
   plate('جوایز دعوت','<p>با اولین مسابقهٔ کامل هر دوست، یک دعوت موفق ثبت می‌شود.</p>'+referralSteps.map(([n,amount])=>rewardRow(s,'invite-'+n,num(n)+' دوست',qualified>=n,qualified,n,amount,art(5))).join(''))+
   plate('دوستان دعوت‌شده',(s.demo?'<small>نمونهٔ تمرینی</small>':'')+(friends.map(f=>'<div class="row">'+portrait(f)+'<b class="grow">'+esc(digits(f.name))+'</b><span class="tag">'+(f.games?'بازی کرده':'منتظر اولین بازی')+'</span></div>').join('')||'<p>هنوز کسی با کد شما وارد نشده است.</p>'));
}

export function itemArt(item){
  if(item.kind==='back'||item.kind==='felt') return '<span class="display-item '+item.kind+' '+item.id+'"><i></i></span>';
  if(item.kind==='avatar')return portrait({avatar:item.id},true);
  return art(({coins:14,diamonds:15,vip:7,sticker:6,boost:10})[item.kind]);
}
export function catalog(s,ownedOnly=false){
  const p=s.p, shop=p.shop;
  const cards=shop.catalog.filter(i=>ownedOnly?shop.owned.includes(i.id):i.kind===s.kind).map(item=>{
    const own=shop.owned.includes(item.id), equipped=shop[item.kind]===item.id;
    const rare=(item.currency==='diamonds'?item.price>=25:item.price>=25000);
    return '<article class="product '+(equipped?'current ':'')+(rare?'rare':'')+'">'+(rare?'<span class="rare-badge">'+icon('crown',16)+'ممتاز</span>':'')+
      '<div class="showcase">'+itemArt(item)+'</div><h3>'+esc(item.name)+'</h3><small>'+esc(item.desc)+'</small>'+
      (own?btn('equip',equipped?icon('tick',18)+'فعال':'انتخاب',equipped?'quiet':'ruby',item.id,equipped):btn('buy',chip(item.price,item.currency),'gold',item.id))+'</article>';
  }).join('');
  return '<div class="products">'+cards+'</div>';
}
export function shopScreen(s){
  const vip=s.p.vip, boost=s.p.shop.boost;
  return tabs('kind',shopKinds,s.kind)+
   (s.kind==='vip'?plate('','<div class="row">'+art(7)+'<div><b>'+(vip?'ویژه تا '+new Date(vip).toLocaleDateString('fa-IR'):'عضویت ویژه')+'</b><small>قاب زرین پروفایل و دسترسی به شکلک‌ها</small></div></div>','highlight'):'')+
   (s.kind==='boost'&&boost?'<p>ضریب '+num(boost.mult)+' برای '+num(boost.matchesLeft)+' مسابقهٔ دیگر فعال است.</p>':'')+
   (s.kind==='sticker'&&s.p.shop.vipStickersUntil?'<p>بسته تا '+new Date(s.p.shop.vipStickersUntil).toLocaleDateString('fa-IR')+' فعال است.</p>':'')+
   catalog(s)+'<p class="footnote">'+(s.demo?'خریدهای تمرینی فقط روی این دستگاه ذخیره می‌شوند.':'خرید فقط با سکه و الماس داخل بازی است.')+'</p>';
}
const gameTotals=p=>['all','hokm','shelem'].map(k=>{
  const stats=k==='all'?{games:p.gamesPlayed,wins:p.wins}:p.stats[k];
  return '<tr><th>'+(games[k]||'کل')+'</th><td>'+num(stats?.games||0)+'</td><td>'+num(stats?.wins||0)+'</td><td>'+(stats?.games?num(Math.round(100*stats.wins/stats.games))+'٪':'–')+'</td></tr>';
}).join('');
export function profileScreen(s){
  const p=s.p;
  return plate('', '<div class="row">'+portrait(p,true)+'<div class="grow"><h2>'+esc(digits(p.name))+'</h2>'+progressLine(p)+'</div>'+btn('rename',icon('edit',18)+'نام','ruby compact')+'</div><div class="actions">'+go('achievements',icon('trophy')+'افتخارات','quiet')+go('settings',icon('gear')+'تنظیمات','quiet')+'</div>','highlight')+
   plate('کارنامه','<table><thead><tr><th>بازی</th><th>مسابقه</th><th>برد</th><th>درصد برد</th></tr></thead><tbody>'+gameTotals(p)+'</tbody></table>'+(p.gamesPlayed>(p.stats.hokm?.games||0)+(p.stats.shelem?.games||0)?'<small>مسابقات قدیمی فقط در مجموع ثبت شده‌اند.</small>':''))+
   plate('گنجینهٔ من',catalog(s,true)+go('shop','دیدن فروشگاه','ruby wide'))+go('invite','دعوت از دوستان','quiet wide');
}
function medal(place){
  const mark=place>0&&place<=3?'<svg viewBox="0 0 40 44" aria-hidden="true"><path d="M6 2h11l10 17-9 4ZM34 2H23L13 19l9 4Z" fill="#c83b37"/><circle cx="20" cy="26" r="16"/><circle cx="20" cy="26" r="12.7" stroke="#663419" opacity=".44" fill="none"/><path d="M8 20Q16 6 30 18" fill="none" stroke-width="2.3" stroke-linecap="round"/></svg>':'';
  return '<span class="medal m'+(place||0)+'">'+mark+'<b>'+num(place)+'</b></span>';
}
function placeRow(p,mine=false){
  return '<div class="row standing '+(mine?'mine':'')+'">'+medal(p.rank)+
    portrait(p)+'<span class="grow"><b>'+esc(digits(p.name))+(mine?' (شما)':'')+'</b><small>سطح '+num(p.level)+'</small></span><span class="chip">'+icon('trophy',19)+num(p.wins)+'</span></div>';
}
export function ranks(s){
  const data=s.data||{}, rows=data.rows||[];
  const me=data.mine||{...s.p,wins:0};
  return tabs('period',{week:'هفتگی',all:'همیشگی'},s.period)+tabs('rankGame',{all:'همه',...games},s.rankGame)+
   '<div class="strip"><h2>بیشترین برد</h2><small>'+(s.demo?'جدول نمونه':s.period==='week'?'از شنبه':'همهٔ مسابقات')+'</small></div>'+
   (rows.length?plate('',rows.map(p=>placeRow(p)).join('')):block('هنوز رتبه‌ای ثبت نشده','پس از اولین مسابقه، امتیازها اینجا دیده می‌شوند.','','rank'))+placeRow(me,true);
}

const emblems=[10,4,7,12,13,5];
export function coat(i){return '<div class="coat e'+i+'">'+art(emblems[i])+'</div>'}
export function groupForm(){
  return '<form id="groupForm"><label>نام اتحاد<input name="name" required minlength="2" maxlength="30" placeholder="نامی برای گروه"></label><fieldset><legend>نشان اتحاد</legend><div class="emblems">'+emblems.map((_,i)=>'<label><input type="radio" name="emblem" value="'+i+'" '+(i===0?'checked':'')+' aria-label="نشان '+num(i+1)+'">'+coat(i)+'</label>').join('')+'</div></fieldset><label>توضیحات<textarea name="description" rows="2" maxlength="160"></textarea></label>'+
    select('rule',rules,'open','قانون عضویت')+select('minimum',{1:'سطح ۱',3:'سطح ۳',5:'سطح ۵',10:'سطح ۱۰',20:'سطح ۲۰',50:'سطح ۵۰'},'1','حداقل سطح ورود')+'<button class="gold wide">ساخت اتحاد</button></form>';
}
const badgeText=g=>'<div class="grow"><h2>'+esc(digits(g.name))+'</h2><div class="line"><small>سطح '+num(g.level)+'</small><span class="chip">'+icon('people',16)+num(g.members.length)+'/۴۰</span></div></div>';
const ruleText=g=>'<div class="line"><span class="tag">'+rules[g.rule]+'</span><small>ورود از سطح '+num(g.minimum)+'</small></div>';
function groupActions(g){
  return btn(g.pending?'withdraw':'joinClan',g.invited?'قبول دعوت':g.pending?'لغو درخواست':g.rule==='request'?'درخواست عضویت':g.rule==='invite'?'نیاز به دعوت':'پیوستن',g.pending?'quiet compact':'gold compact',g.id,g.rule==='invite'&&!g.invited);
}
export function clanPage(s){
  const list=s.data?.groups||[], mine=list.find(g=>g.role);
  const tab=mine?'mine':'find';
  const sub=['standing','wars'].includes(s.clanTab)?s.clanTab:tab;
  let html=tabs('clanTab',{[tab]:mine?'اتحاد من':'عضویت',standing:'برترین‌ها',wars:'رقابت‌ها'},sub);
  if(s.demo)html+='<small class="note">اتحادها و اعضای نمونه برای تمرین مدیریت گروه</small>';
  if(sub==='standing'){
    return html+(list.length?plate('رده‌بندی اتحادها',list.map((g,i)=>'<div class="row">'+medal(i+1)+coat(g.emblem)+badgeText(g)+'<span class="chip">'+icon('trophy',17)+num(g.wins)+'</span></div>').join('')):block('هنوز اتحادی ثبت نشده','اولین گروه را بسازید.'));
  }
  if(sub==='wars'){
    const duels=list.flatMap(g=>Object.entries(g.duels).filter(([id])=>id>g.id||!list.some(x=>x.id===id)).map(([,d])=>
      '<div class="row duel"><b>'+esc(digits(g.name))+'</b><span>'+num(d.wins)+' – '+num(d.games-d.wins)+'</span><b>'+esc(digits(d.name))+'</b></div>'));
    return html+plate('رویارویی اتحادها','<p>وقتی هر تیم دو هم‌اتحادی داشته باشد، نتیجهٔ مسابقه اینجا ثبت می‌شود.</p>'+(duels.join('')||'<small>هنوز رقابتی ثبت نشده است.</small>'));
  }
  if(!mine){
    return html+btn('newGroup',icon('plus')+'ساخت اتحاد','gold wide new-group')+(list.length?list.map(g=>plate('','<div class="row">'+coat(g.emblem)+badgeText(g)+'</div><p>'+esc(digits(g.description))+'</p><div class="row">'+ruleText(g)+groupActions(g)+'</div>')).join(''):block('اتحاد تازه بسازید','دوستانتان را به یک گروه دعوت کنید.','','shield'));
  }
  const g=mine, can=g.role!=='member', lead=g.role==='leader';
  html+=plate('','<div class="row">'+coat(g.emblem)+badgeText(g)+'<span class="chip">'+icon('trophy',18)+num(g.wins)+'</span></div>'+
    '<p>'+esc(digits(g.description))+'</p><div class="row">'+ruleText(g)+'<b>'+roles[g.role]+'</b></div>'+meter(g.wins%20,20)+
    '<div class="actions">'+btn('clanSection',icon('people',18)+'اعضا',s.clanPanel==='members'?'gold':'ruby','members')+btn('clanSection',icon('chat',18)+'گفتگو',s.clanPanel==='chat'?'gold':'ruby','chat')+'</div>', 'highlight');
  html+=plate('','<div class="row">'+icon('bell')+'<span class="grow">'+esc(digits(g.announcement||'هنوز اطلاعیه‌ای ثبت نشده است.'))+'</span>'+(can?btn('announce','ویرایش','quiet compact'):'')+'</div>');
  if(s.clanPanel==='chat')return html+plate('گفتگوی گروه','<div id="messages">'+(g.chat.map(m=>'<div class="bubble '+(m.code===s.p.code?'my':'')+'"><small>'+esc(digits(m.name))+' · '+new Date(m.at).toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit'})+'</small>'+esc(digits(m.text))+'</div>').join('')||'<p>گفتگو را شروع کنید.</p>')+'</div><form class="row" id="chatForm"><input class="grow" name="text" aria-label="پیام" maxlength="200" required placeholder="پیام شما"><button class="gold compact" aria-label="ارسال">'+icon('send')+'</button></form>');
  if(can&&g.requests.length)html+=plate('درخواست‌های عضویت',g.requests.map(p=>'<div class="row">'+portrait(p)+'<b class="grow">'+esc(digits(p.name))+'</b>'+btn('approve','پذیرش','gold compact',p.code)+btn('reject','رد','quiet compact',p.code)+'</div>').join(''));
  html+=plate('اعضای گروه',g.members.map(m=>'<div class="row">'+portrait(m)+'<div class="grow"><b>'+esc(digits(m.name))+'</b><small>'+roles[m.role]+' · '+(m.online?'آنلاین':'آفلاین')+'</small></div><small>سطح '+num(m.level)+'</small>'+
    ((lead&&m.role!=='leader'||can&&m.role==='member')?btn('manage','مدیریت','quiet compact',m.code):'')+'</div>').join('')+(can?btn('inviteMember','دعوت با کد بازیکن','ruby wide'):''));
  return html+btn('leave','خروج از اتحاد','quiet wide');
}
const switcher=(name,title,checked,svg)=>'<label class="row switch">'+icon(svg)+'<span class="grow">'+title+'</span><input type="checkbox" data-key="'+name+'" '+(checked?'checked':'')+'></label>';
export function settingsPage(s){
  const pref=soundPrefs(),looks=readAppearance();
  const appearances={surface:tableSurfaces,face:{classic:'کلاسیک',miniature:'نقش ایرانی',contrast:'خوانا'},back:{equipped:'گنجینه',lapis:'لاجوردی',pomegranate:'اناری',tile:'فیروزه‌ای'}};
  return '<div class="pairs"><div>'+plate('صدای بازی',switcher('effects','افکت‌ها',pref.effects,'audio')+switcher('music','موسیقی',pref.music,'music')+mixerMarkup()+
   '<details><summary>دربارهٔ آهنگ‌ها</summary><p>بازنوازی بی‌کلام پنج تصنیف از مجموعهٔ «دوازده ترانهٔ ایرانی» گردآوری بلر فرچایلد، چاپ ۱۹۰۴. هر قطعه به‌صورت پیوسته پخش می‌شود.</p><a href="https://hdl.handle.net/1802/24631" rel="noopener noreferrer" target="_blank">نت‌ها در کتابخانهٔ سیبلی</a></details>')+
   plate('حساب و برنامه',switcher('notify','اعلان‌های درون بازی',s.notify,'bell')+
    select('language',{fa:'فارسی',auto:'خودکار (فارسی)'},s.language,'زبان')+
    '<div class="actions">'+btn('rename','تغییر نام','ruby')+go('profile','حساب من','quiet')+'</div>'+go('rules','راهنمای حکم و شلم','quiet wide'))+'</div>'+
   plate('میز و ورق',Object.entries(appearances).map(([field,opts])=>'<h3>'+({surface:'سطح میز',face:'روی ورق',back:'پشت ورق'})[field]+'</h3><div class="samples '+field+'">'+Object.entries(opts).map(([value,label])=>'<button data-act="look" data-arg="'+field+':'+value+'" aria-pressed="'+(looks[field]===value)+'"><i class="'+value+'">'+(field==='face'?'A':'')+'</i>'+label+'</button>').join('')+'</div>').join('')+
   switcher('motion','پویانمایی',looks.motion==='on','play')+select('difficulty',{easy:'آسان',normal:'معمولی',hard:'سخت'},looks.difficulty,'سطح ربات‌ها'))+'</div>';
}
export function localPage(s){
  const game=s.score.game, entries=s.score.rows, totals=entries.reduce((t,r)=>[t[0]+r[0],t[1]+r[1]],[0,0]);
  return tabs('localGame',games,game)+plate('امتیازشمار حضوری','<div class="scoreboard">'+totals.map((n,i)=>'<div><h3>'+(i?'حریف':'تیم ما')+'</h3><strong>'+num(n)+'</strong></div>').join('')+'</div>'+
    '<form id="pointsForm"><div class="actions"><input name="a" required inputmode="text" maxlength="4" placeholder="امتیاز ما" aria-label="امتیاز ما"><input name="b" required inputmode="text" maxlength="4" placeholder="امتیاز حریف" aria-label="امتیاز حریف"></div><button class="gold wide">ثبت دست</button></form>'+
    (entries.length?'<div class="actions">'+btn('undo','برگرداندن','ruby')+btn('resetScore','شروع دوباره','quiet')+'</div>':'')+
    (Math.max(...totals)>=(game==='hokm'?7:115)&&totals[0]!==totals[1]?'<h2>'+(totals[0]>totals[1]?'تیم ما':'حریف')+' برنده شد</h2>':'')+entries.map((r,i)=>'<div class="row"><small>دست '+num(i+1)+'</small><bdi>'+num(r[0])+' – '+num(r[1])+'</bdi></div>').join(''))+btn('private','میز خصوصی با دوستان','ruby wide');
}
export const screenMap={home:homeScreen,lobby:lobbyScreen,profile:profileScreen,clan:clanPage,shop:shopScreen,rank:ranks,invite:invitePage,daily:dailyPage,achievements:achievementPage,settings:settingsPage,local:localPage,
  rules:()=>plate('حکم','<p>حاکم با پنج ورق اول خال حکم را انتخاب می‌کند. اگر از خال آغازگر ورق دارید، باید همان خال را بازی کنید. بالاترین حکم یا در نبود آن بالاترین ورق از خال آغازگر، دست را می‌برد. تیمی که ۷ دست بگیرد برندهٔ دور است. برد یک امتیاز، کت دو امتیاز و کت کردن حاکم سه امتیاز دارد. هدف مسابقه ۷ امتیاز است.</p>')+
  plate('شلم','<p>هر نفر ۱۲ ورق می‌گیرد. پیشنهاد از ۱۰۰ تا ۱۶۵ با گام ۵ است. برندهٔ پیشنهاد چهار ورق زمین را برمی‌دارد و چهار ورق کنار می‌گذارد. اولین ورق او خال حکم را مشخص می‌کند. هر آس و ۱۰، ده امتیاز و هر ۵ و هر دست، پنج امتیاز دارد. زمین هم یک دست به حساب می‌آید. اگر تیم پیشنهاددهنده به تعهدش نرسد به اندازهٔ پیشنهاد امتیاز از دست می‌دهد. هدف مسابقه ۱۱۵ امتیاز است.</p>')};
