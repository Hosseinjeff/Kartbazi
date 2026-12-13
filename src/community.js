// Public codes are independent of the private guest IDs used by the socket.
// The clan record lives with its leader, so wallet and group edits are atomic.
import { filterProfanity } from './social.js';

export const referralSteps = [[1,200],[3,700],[5,1500],[10,3000]];
export const achievementBonus = 100;
export function newCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from(crypto.getRandomValues(new Uint8Array(10)),n=>chars[n%chars.length]).join('');
}
export function initializeSocial(p) {
  p.publicCode ??= newCode();
  p.claims ??= [];
  p.vipUntil ??= 0;
  p.stats ??= {};
  p.referredBy ??= '';
  p.group ??= null;
  p.week ??= null;
  p.duels ??= {};
}

function saturday() {
  const now=new Date();
  now.setDate(now.getDate()-(now.getDay()+1)%7);
  now.setHours(0,0,0,0);
  return now.getTime();
}
export function countMatch(p, game, won) {
  const since = saturday();
  if (p.week?.since !== since) p.week={since};
  for (const record of [p.stats,p.week]) {
    for (const scope of ['all',...(['hokm','shelem'].includes(game)?[game]:[])]) {
      const totals = record[scope] ??= {games:0, wins:0};
      totals.games++;
      if (won) totals.wins++;
    }
  }
}

export function clubOperations(players, persist, checkAchievements, levelFor) {
  const present=new Set();
  const all=()=>Array.from(players.values());
  const people=()=>new Map(all().map(p=>[p.publicCode,p]));
  const groups=()=>all().filter(p=>p.group);
  const owner=code=>groups().find(p=>p.group.members.some(m=>m.code===code));
  const text=(value,max)=>filterProfanity(String(value||'').trim().slice(0,max)).text;
  const fail=message=>{ throw new Error(message) };
  function card(p){
    return {code:p.publicCode, name:p.name, avatar:p.shop.avatar, level:levelFor(p.xp),
      wins:p.wins, games:p.gamesPlayed, vip:p.vipUntil>Date.now(),
      online:Array.from(present).some(session=>session.playerId===p.id)};
  }
  const participants=p=>all().filter(other=>other.referredBy===p.publicCode);
  const inClub=(group,code)=>group.members.find(m=>m.code===code);

  function clanView(p){
    const byCode=people();
    const person=code=>card(byCode.get(code));
    const entries=groups().map(({group:g})=>{
      const role=inClub(g,p.publicCode)?.role;
      const officer=role==='leader'||role==='officer';
      const members=g.members.map(m=>({...person(m.code),role:m.role}));
      const wins=members.reduce((s,m)=>s+m.wins,0);
      return {id:g.id, name:g.name, rule:g.rule, minimum:g.minimum, emblem:g.emblem, description:g.description,
        announcement:g.announcement,role,members,wins,level:1+Math.floor(wins/20),
        invited:g.invited.includes(p.publicCode),pending:g.requests.includes(p.publicCode),
        requests:officer?g.requests.map(person):[],chat:role?g.chat:[],duels:g.duels};
    }).sort((a,b)=>b.wins-a.wins);
    return {groups:entries};
  }
  function ranking(p,game,weekly){
    const since=saturday();
    const rows=all().map(player=>{
      const stat=weekly?(player.week?.since===since?player.week[game]:null)
        :game==='all'?{wins:player.wins,games:player.gamesPlayed}:player.stats[game];
      return {...card(player),games:stat?.games||0,wins:stat?.wins||0};
    }).filter(r=>r.games).sort((a,b)=>b.wins-a.wins||b.games-a.games||a.code.localeCompare(b.code));
    rows.forEach((r,i)=>r.rank=i+1);
    return {rows:rows.slice(0,50), mine:rows.find(r=>r.code===p.publicCode)||null};
  }
  function action(p,msg){
    const code=p.publicCode, op=msg.op;
    if (op==='create') {
      if(owner(code)) fail('ابتدا از اتحاد خود خارج شوید.');
      const name=text(msg.name,30);
      if(name.length<2||groups().some(o=>o.group.name===name)) fail('نامی با دست‌کم دو حرف و غیرتکراری انتخاب کنید.');
      const minimum=Number(msg.minimum);
      if(!Number.isInteger(minimum)||minimum<1||minimum>100) fail('حداقل سطح باید بین ۱ و ۱۰۰ باشد.');
      const rule=['open','request','invite'].includes(msg.rule)?msg.rule:'request';
      const emblem=[0,1,2,3,4,5].includes(msg.emblem)?msg.emblem:0;
      const description=text(msg.description,160);
      return persist([p.id],()=>{
        p.group={id:newCode(),name,rule,emblem,minimum,description,announcement:'',requests:[],invited:[],
          members:[{code,role:'leader'}],chat:[],duels:{}};
        return 'اتحاد ساخته شد.';
      });
    }
    const leader=groups().find(x=>x.group.id===msg.group);
    if(!leader)fail('این اتحاد دیگر در دسترس نیست.');
    const g=leader.group, member=inClub(g,code);
    const isLeader=leader===p, officer=isLeader||member?.role==='officer';
    const target=people().get(msg.target), other=inClub(g,msg.target);
    const requireEligible=player=>{
      if(!player||owner(player.publicCode))fail('این بازیکن عضو اتحاد دیگری است.');
      if(levelFor(player.xp)<g.minimum)fail('سطح بازیکن به حداقل ورود نرسیده است.');
      if(g.members.length>=40)fail('ظرفیت این اتحاد تکمیل شده است.');
    };
    // Remove obsolete requests and invitations when somebody joins a group.
    const affected=groups().filter(o=>[code,msg.target].some(k=>o.group.requests.includes(k)||o.group.invited.includes(k)));
    const join=key=>{
      for(const o of affected){
        o.group.requests=o.group.requests.filter(k=>k!==key);
        o.group.invited=o.group.invited.filter(k=>k!==key);
      }
      g.members.push({code:key,role:'member'});
      return 'عضویت ثبت شد.';
    };
    const successor=g.members.find(m=>m.role==='officer')||g.members.find(m=>m.role==='member');
    const heir=successor&&people().get(successor.code);
    return persist([leader.id,...affected.map(o=>o.id),...(heir?[heir.id]:[])],()=>{
      if(op==='join'){
        requireEligible(p);
        if(g.invited.includes(code)||g.rule==='open')return join(code);
        if(g.rule==='invite')fail('ورود فقط با دعوت یکی از مدیران ممکن است.');
        if(!g.requests.includes(code))g.requests.push(code);
        return 'درخواست عضویت ارسال شد.';
      }
      if(op==='withdraw'){
        g.requests=g.requests.filter(c=>c!==code);
        return 'درخواست پس گرفته شد.';
      }
      if(!member)fail('ابتدا عضو اتحاد شوید.');
      if(op==='leave'){
        g.members=g.members.filter(m=>m!==member);
        if(isLeader){
          if(heir){successor.role='leader'; heir.group=g}
          p.group=null;
        }
        return 'از اتحاد خارج شدید.';
      }
      if(op==='chat'||op==='announce'){
        const line=text(msg.text,200);
        if(!line)fail('متن خالی است.');
        if(op==='announce'){
          if(!officer)fail('فقط مدیر می‌تواند اطلاعیه ثبت کند.');
          g.announcement=line;
          return 'اطلاعیه ثبت شد.';
        }
        const at=Date.now();
        if(g.chat.some(m=>m.code===code&&at-m.at<1600)) fail('چند لحظه تا پیام بعدی صبر کنید.');
        g.chat=[...g.chat.slice(-39),{code,name:p.name,text:line,at}];
        return '';
      }
      if(!officer)fail('این کار فقط برای مدیران مجاز است.');
      if(op==='invite'){
        if(!target)fail('کد بازیکن پیدا نشد.');
        requireEligible(target);
        if(!g.invited.includes(target.publicCode))g.invited.push(target.publicCode);
        return 'دعوت‌نامه فرستاده شد.';
      }
      if((op==='approve'||op==='reject')&&target&&g.requests.includes(msg.target)){
        if(op==='approve'){requireEligible(target); return join(msg.target)}
        g.requests=g.requests.filter(c=>c!==msg.target);
        return 'درخواست رد شد.';
      }
      if(!other||other===member||other.role==='leader'||(!isLeader&&other.role!=='member'))fail('این تغییر نقش مجاز نیست.');
      if(op==='kick'){
        g.members=g.members.filter(m=>m!==other);
        return 'عضو از اتحاد حذف شد.';
      }
      if(isLeader&&['promote','demote'].includes(op)){
        other.role=op==='promote'?'officer':'member';
        return 'نقش عضو تغییر کرد.';
      }
      fail('درخواست معتبر نیست.');
    });
  }
  return {
    presence:present,
    duelOwners(seats) {
      // A clan match requires two complete, opposing, distinct clan teams.
      const sides=[0,1].map(team=>seats.filter(s=>s.stillHuman&&s.team===team)
        .map(s=>owner(players.get(s.playerId)?.publicCode)));
      if(sides.some(t=>t.length!==2||!t[0]||t[0]!==t[1])||sides[0][0]===sides[1][0])return [];
      return sides.map(t=>t[0]);
    },
    club(id,msg) {
      const p=players.get(id);
      if(!p)fail('ابتدا حساب خود را باز کنید.');
      if(msg.page==='rank') return ranking(p,['shelem','hokm'].includes(msg.game)?msg.game:'all',!!msg.weekly);
      if(msg.page==='clan') {
        const notice=msg.op?action(p,msg):'';
        return {...clanView(p),notice};
      }
      if(msg.page==='invite'||msg.page==='achievements'){
        const friends=participants(p).map(card);
        let amount=0, notice='';
        if(msg.op==='redeem'){
          const ref=people().get(msg.code);
          if(!ref||ref===p||p.referredBy||p.gamesPlayed||ref.referredBy===p.publicCode)fail('این کد معتبر نیست یا فرصت ثبت دعوت گذشته است.');
          persist([id],()=>{p.referredBy=ref.publicCode});
          notice='کد دعوت ثبت شد.';
        } else if(msg.op==='claim'){
          if(typeof msg.reward!=='string')fail('این جایزه قابل دریافت نیست.');
          const step=referralSteps.find(([n])=>msg.reward==='invite-'+n&&friends.filter(f=>f.games>0).length>=n);
          if(step) amount=step[1];
          else if(Object.hasOwn(p.achievements,msg.reward)&&p.achievements[msg.reward]===true)amount=achievementBonus;
          if(!amount||p.claims.includes(msg.reward))fail('این جایزه قابل دریافت نیست.');
          persist([id],()=>{p.coins+=amount;p.claims.push(msg.reward);checkAchievements(p)});
        }
        return {friends,amount,notice};
      }
      fail('درخواست ناشناخته است.');
    },
  };
}
