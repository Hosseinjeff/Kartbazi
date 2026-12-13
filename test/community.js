// Exercise the same account rules in the file-backed server and in the offline club.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccountsStore } from '../src/accounts.js';
import { createGameServer } from '../server.js';
import { TestClient } from './ws-client.js';
import { demoAccounts } from '../public/club-session.js';
import { pages, screenMap, roomList, shopKinds, groupForm, createTableForm } from '../public/club-views.js';

const dataDir = mkdtempSync(join(tmpdir(), 'kartbazi-club-'));
try {
  let db = createAccountsStore({dataDir});
  const [a,b,c,d,e] = Array.from({length:5},(_,i)=>db.getOrCreate('private-id-'+i,'بازیکن '+i));
  const invite = (p,op,extra) => db.club(p.id,{page:'invite',op,...extra});
  const clan = (p,op,group,extra) => db.club(p.id,{page:'clan',op,group,...extra});
  const rank = (p,game,weekly) => db.club(p.id,{page:'rank',game,weekly});
  const make = (p,name,rule) => clan(p,'create',null,{name,rule,minimum:1,emblem:3}).groups.find(g=>g.role).id;
  const first = make(a,'الف','request');
  const second = make(c,'دوم','invite');
  assert.throws(()=>clan(d,'join',second));
  clan(c,'invite',second,{target:d.publicCode});
  clan(d,'join',second);
  clan(b,'join',first);
  assert.equal(clan(e).groups.find(g=>g.id===first).requests.length,0);
  assert.equal(clan(a).groups.find(g=>g.id===first).requests[0].code,b.publicCode);
  clan(a,'approve',first,{target:b.publicCode});
  assert.throws(()=>clan(b,'announce',first,{text:'غیرمجاز'}));
  clan(a,'promote',first,{target:b.publicCode});
  clan(b,'announce',first,{text:'تمرین امشب'});
  clan(b,'chat',first,{text:'سلام'});
  assert.equal(clan(e).groups.find(g=>g.id===first).chat.length,0);
  assert.equal(clan(a).groups.find(g=>g.id===first).chat[0].text,'سلام');
  assert.throws(()=>clan(b,'kick',first,{target:a.publicCode}));
  clan(e,'join',first);
  clan(b,'approve',first,{target:e.publicCode});
  clan(b,'kick',first,{target:e.publicCode});
  assert.ok(!clan(e).groups.some(g=>g.role));
  assert.throws(()=>invite(a,'redeem',{code:a.publicCode}));
  invite(b,'redeem',{code:a.publicCode});
  assert.throws(()=>invite(b,'redeem',{code:c.publicCode}));
  const referral = () => invite(a,'claim',{reward:'invite-1'});
  assert.throws(referral);
  const seats=[a,c,b,d].map((p,i)=>({playerId:p.id,team:i%2,paid:false,stillHuman:true}));
  db.settleMatch({game:'hokm',winnerTeam:0,entryFee:0,seats});
  assert.equal(referral().amount,200);
  assert.throws(referral);
  assert.throws(()=>invite(a,'claim',{reward:['first-win']}));
  assert.equal(invite(a,'claim',{reward:'first-win'}).amount,100);
  assert.throws(()=>invite(a,'claim',{reward:'first-win'}));
  db.settleMatch({game:'shelem',winnerTeam:1,entryFee:0,seats});
  assert.equal(rank(a,'all',true).mine.games,2);
  assert.equal(rank(a,'hokm',false).mine.wins,1);
  assert.equal(rank(a,'shelem',false).mine.wins,0);
  assert.equal(rank(c,'shelem',true).mine.wins,1);
  for (const payload of [rank(a,'all'),clan(b),invite(a)]) assert.ok(!JSON.stringify(payload).includes('private-id-'));
  assert.deepEqual(a.group.duels[second],{name:'دوم',games:2,wins:1});
  clan(a,'leave',first);
  assert.equal(b.group.members[0].role,'leader');
  db.credit(a.id,6000);
  db.buyItem(a.id,'diamonds-20');
  db.buyItem(a.id,'vip-7');
  db.buyItem(a.id,'back-red');
  assert.equal(db.publicProfile(a.id).diamonds,10);
  assert.ok(db.publicProfile(a.id).vip>Date.now());
  assert.equal(db.publicProfile(a.id).shop.back,'back-red');
  db.equipItem(a.id,'back-classic');
  db=createAccountsStore({dataDir});
  assert.equal(db.publicProfile(a.id).shop.back,'back-classic');
  assert.equal(clan(b).groups.find(g=>g.role).announcement,'تمرین امشب');
  assert.throws(referral);
  const previous=JSON.parse(readFileSync(db.file,'utf8'));
  delete previous[e.id].publicCode;
  writeFileSync(db.file,JSON.stringify(previous));
  const migrated=createAccountsStore({dataDir}).get(e.id).publicCode;
  assert.equal(createAccountsStore({dataDir}).get(e.id).publicCode,migrated);

  const {ready,close}=createGameServer({dataDir,port:0});
  const port=await ready;
  const clients=[a,b].map(()=>new TestClient('ws://127.0.0.1:'+port+'/ws'));
  try {
    for (const [i,client] of clients.entries()){
      await client.open();
      client.send({type:'identify',playerId:[a,b][i].id,name:'کاربر'});
      await client.waitFor(m=>m.type==='profile',4000,'online profile');
    }
    const [host,peer]=clients;
    host.send({type:'club',page:'rank',game:'hokm',request:75});
    const msg=await host.waitFor(m=>m.type==='club'&&m.request===75,4000,'ranking');
    assert.equal(msg.data.mine.games,1);
    assert.equal(msg.data.rows.filter(r=>r.online).length,2);
    host.send({type:'create',game:'shelem',private:true,mode:'silent',entryFee:0});
    const joined=await host.waitFor(m=>m.type==='joined',4000,'private room');
    assert.deepEqual(await (await fetch('http://127.0.0.1:'+port+'/api/rooms')).json(),[]);
    peer.send({type:'joinCode',code:joined.code});
    const joined2=await peer.waitFor(m=>m.type==='joined',4000,'invite code');
    assert.equal(joined2.roomId,joined.roomId);
    assert.equal((await peer.waitForState(s=>s.mode==='silent',4000,'silent table')).game,'shelem');
  } finally {
    clients.forEach(c=>c.close());
    await close();
  }
} finally {
  rmSync(dataDir,{recursive:true,force:true});
}

const demo=demoAccounts();
const s={demo:true,p:demo.profile(),score:{game:'hokm',rows:[]},period:'week',rankGame:'all',kind:'coins',
  banner:0,game:'all',mode:'all',fee:'all',notify:true,language:'fa',clanTab:'find',clanPanel:'members',link:''};
for (const page of Object.keys(pages)) {
  s.page=page;
  s.data=['rank','invite','clan'].includes(page)?demo.handle({type:'club',page}).data:null;
  const out=screenMap[page](s);
  assert.ok(out.length>80,page);
  assert.doesNotMatch(out,/undefined|NaN|\p{Extended_Pictographic}/u,page);
}
for(const kind of Object.keys(shopKinds))assert.match(screenMap.shop({...s,kind}),/product/);
assert.match(roomList(s),/آفلاین/);
assert.match(createTableForm(s),/disabled/);
assert.match(groupForm(),/name="emblem"/);
const before=demo.profile().gamesPlayed;
demo.finish('hokm',true);
assert.equal(demo.profile().gamesPlayed,before+1);
console.log('Community OK: permissions, referrals, matches, rankings, private sockets, wallet, migration, 12 screens and all shop tabs.');
