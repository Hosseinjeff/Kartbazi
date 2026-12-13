import { makeWallet, normalizePlayer, newPlayerId, validPlayerId } from '../src/player-core.js';
import { wsUrl } from './client-config.js';

// Only the explicit offline build ever creates a sample wallet. An unreachable
// game server does not change the user's identity, credit or membership.
export function demoAccounts(){
  const key='kartbazi-demo-v2', id='practice-you';
  let initial;
  try{initial=JSON.parse(localStorage.getItem(key))}catch{}
  const players=new Map();
  for(const [key,p] of Object.entries(initial||{}))if(p.id===key)players.set(key,normalizePlayer(p));
  let seed=!players.has(id);
  const save=()=>{if(!seed)try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(players)))}catch{}};
  const db=makeWallet({players,save});
  if(seed){
    const guest=db.getOrCreate(id,'بازیکن');
    guest.coins=12500;guest.diamonds=45;guest.xp=735;
    guest.shop.owned.push('back-red','felt-emerald');
    const names=['آرمان','نوشین','کیان','آزاده','رادین','سحر','امیر','سارا','شهاب','یاسمن','نیما','یلدا','برنا','شیدا','آرش','ستاره'];
    const demo=names.map((name,i)=>db.getOrCreate('practice-'+i,name));
    const ref=new Date();ref.setDate(ref.getDate()-(ref.getDay()+1)%7);ref.setHours(0,0,0,0);
    [guest,...demo].forEach((p,i)=>{
      let h=i?i*9%33+1:14,s=i?i*17%38+1:10;
      if(i){
        p.xp=(i*157)%2200+145;
        p.shop.avatar=['avatar-classic','avatar-lion','avatar-royal','avatar-fox'][i%4];
        if(!p.shop.owned.includes(p.shop.avatar))p.shop.owned.push(p.shop.avatar);
      }
      if(i===16)h=s=0;
      p.gamesPlayed=i===16?0:h+s+17;
      p.wins=h+s;p.losses=p.gamesPlayed-p.wins;
      p.stats={hokm:{wins:h,games:h+(i===16?0:8)},shelem:{wins:s,games:s+(i===16?0:9)}};
      const a=h%7,b=s%6;
      p.week={since:ref.getTime(),hokm:{wins:a,games:a+1},shelem:{wins:b,games:b+1},all:{wins:a+b,games:a+b+2}};
      if(i===16)p.week=null;
      if(i>=14)p.referredBy=guest.publicCode;
      db.credit(p.id,0);
    });
    ['شاهین‌های پارس','دلیران البرز','تاج‌داران'].forEach((name,i)=>{
      const head=demo[i*3], rule=['open','request','invite'][i];
      db.club(head.id,{page:'clan',op:'create',name,rule,minimum:1,emblem:i,description:['بازی دوستانه و تمرین حکم و شلم','برای مسابقات هفتگی هم‌تیمی می‌پذیریم.','گروه خصوصی دوستان'][i]});
      const g=head.group;
      for(let j=1;j<3;j++)g.members.push({code:demo[i*3+j].publicCode,role:j===1?'officer':'member'});
      if(i===2)g.invited.push(guest.publicCode);
      g.announcement='به جمع ما خوش آمدید. بازی جوانمردانه قانون اول گروه است.';
      g.chat=[{name:head.name,code:head.publicCode,text:'برای یک دست حکم چه کسی آماده است؟',at:Date.now()-420000}];
    });
    const a=demo[0].group,b=demo[3].group,c=demo[6].group;
    a.duels[b.id]={name:b.name,wins:5,games:8};b.duels[a.id]={name:a.name,wins:3,games:8};
    b.duels[c.id]={name:c.name,wins:4,games:6};c.duels[b.id]={name:b.name,wins:2,games:6};
    seed=false;save();
  }
  const me=players.get(id);
  db.presence.add({playerId:id});
  const profile=()=>db.publicProfile(id);
  function handle(msg){
    switch(msg.type){
      case 'identify': db.getOrCreate(id,msg.name);break;
      case 'shopBuy':return {type:'shopResult',action:'buy',...db.buyItem(id,msg.itemId)};
      case 'shopEquip':return {type:'shopResult',action:'equip',...db.equipItem(id,msg.itemId)};
      case 'daily':return {type:'dailyResult',...db.claimDaily(id)};
      case 'adWatch':return {type:'adResult',...db.grantAd(id)};
      case 'club':{
        let data=db.club(id,msg);
        if(msg.page==='clan'&&msg.op==='create'){
          // Three clearly labeled sample accounts exercise the admin controls.
          const g=me.group;
          const free=[...players.values()].filter(p=>p!==me&&!data.groups.some(c=>c.members.some(m=>m.code===p.publicCode))&&Math.floor(p.xp/100)+1>=g.minimum);
          if(free[0])g.members.push({code:free[0].publicCode,role:'officer'});
          if(free[1])g.members.push({code:free[1].publicCode,role:'member'});
          if(free[2]&&g.rule==='request')g.requests.push(free[2].publicCode);
          save();data={...db.club(id,{page:'clan'}),notice:data.notice};
        }
        return {type:'club',page:msg.page,request:msg.request,data};
      }
      default:throw new Error('میزهای چندنفره به سرور بازی نیاز دارند.');
    }
  }
  return {profile,handle,finish(game,won){
    db.settleMatch({game,entryFee:0,winnerTeam:won?0:1,seats:[{playerId:id,team:0,paid:false,stillHuman:true}]});
  }};
}

export function clubSession({demo,receive}){
  const uuid=()=>{
    const prior=localStorage.getItem('pasur-player-id');
    if(validPlayerId(prior))return prior;
    const id=newPlayerId();localStorage.setItem('pasur-player-id',id);return id;
  };
  let socket,timer,closed=false;
  const sample=demo?demoAccounts():null;
  const localProfile=()=>receive({type:'profile',profile:sample.profile()});
  function send(msg) {
    if(sample){
      try{
        const answer=sample.handle(msg);
        if(msg.type!=='club'||msg.op)localProfile();
        if(answer)receive(answer);
      }catch(error){receive({type:'error',message:error.message})}
    }else if(socket?.readyState===1)socket.send(JSON.stringify(msg));
    else receive({type:'error',message:'ارتباط با سرور برقرار نیست.'});
  }
  function connect(){
    if(demo){localProfile();return}
    if(socket&&socket.readyState<2)return;
    clearTimeout(timer);
    socket=new WebSocket(wsUrl());
    socket.onopen=()=>send({type:'identify',playerId:uuid(),name:localStorage.getItem('pasur-name')||'بازیکن'});
    socket.onmessage=ev=>{
      const msg=JSON.parse(ev.data);
      if(msg.type==='profile')localStorage.setItem('pasur-player-id',msg.profile.id);
      if(msg.type==='joined'){
        closed=true;
        localStorage.setItem('pasur-token-'+msg.roomId,msg.token);
        location.assign('table-online.html?'+new URLSearchParams({game:msg.game,room:msg.roomId}));
      }else receive(msg);
    };
    socket.onclose=()=>{
      if(closed)return;
      receive({type:'disconnected'});
      timer=setTimeout(connect,4500);
    };
  }
  return {send,connect,finish(game,won){if(sample){sample.finish(game,won);localProfile()}},
    close(){closed=true;clearTimeout(timer);socket?.close()}};
}
