import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createMultiplayer } from '../multiplayer.mjs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;
const loadout=[0,3,4,5,6,7,11,18,19,20];

function fixture(names,options={}){
  let time=0;
  const api=createMultiplayer(R,{now:()=>time,...options});
  const members=names.map(name=>api.register(name));
  const send=(player,action,extra={})=>api.dispatch(player.token,{action,...extra});
  const poll=player=>send(player,'poll');
  function step(seconds,heartbeat=true){
    for(let i=0;i<Math.round(seconds*40);i++){
      time+=25;
      if(heartbeat&&i%40===0){
        for(const player of members)poll(player);
      }
      api.tick(.025);
    }
  }
  function open(mode,inputMode='mixed'){
    const room=send(members[0],'host',{mode,inputMode}).room;
    assert.match(room.code,/^\d{5,6}$/);
    for(const member of members.slice(1))send(member,'join',{code:room.code});
    return room.code;
  }
  function ready(player){return send(player,'ready',{ready:true,loadout});}
  function controls(player,matchId,entries){return send(player,'input',{matchId,entries}).room;}
  return {members,send,poll,step,open,ready,controls};
}

test('completed Quick Matches update persistent player ratings and show the global leaderboard',()=>{
  const saved=[];
  const f=fixture(['A','B'],{store:data=>saved.push(data)});
  const [a,b]=f.members;
  f.open('quick');
  f.ready(a);
  f.ready(b);
  f.send(b,'leave');
  f.step(.1);
  const result=f.poll(a);
  assert.equal(result.room.phase,'results');
  assert.equal(result.me.rating,1012);
  assert.equal(result.me.wins,1);
  assert.equal(result.me.matches,1);
  const rival=f.poll(b);
  assert.equal(rival.me.rating,988);
  assert.equal(rival.me.losses,1);
  assert.equal(rival.me.matches,1);
  assert.deepEqual(result.leaderboard.map(player=>player.name),['A','B']);
  assert.equal(result.leaderboard[0].rank,1);
  assert.equal(result.leaderboard[0].rating,1012);
  const persisted=saved.at(-1).accounts;
  assert.equal(persisted.find(player=>player.id===a.id).rating,1012);
  assert.equal(persisted.find(player=>player.id===b.id).losses,1);
});

test('invites enter the waiting room, never start a match, and presence and rematch are shared',()=>{
  const f=fixture(['Alex','Jo']);
  const [alex,jo]=f.members;
  f.send(alex,'friend-request',{friendCode:jo.id});
  assert.equal(f.poll(jo).requests[0].id,alex.id);
  f.send(jo,'friend-answer',{friendCode:alex.id,accept:true});
  assert.equal(f.poll(alex).friends[0].online,true);
  const room=f.send(alex,'host',{mode:'quick',inputMode:'mixed'}).room;
  f.send(alex,'invite',{friendCode:jo.id});
  assert.equal(f.poll(jo).invites[0].code,room.code);
  const joined=f.send(jo,'invite-answer',{code:room.code,accept:true}).room;
  assert.equal(joined.phase,'waiting');
  assert.equal(joined.players.length,2);
  assert.equal(f.ready(alex).room.phase,'waiting');
  assert.equal(f.ready(jo).room.phase,'playing');
  assert(f.poll(alex).room.liveMatch.state.players.every(player=>!player.bot));
  // A completed draw permits a rematch without discarding the room.
  f.step(64);
  assert.equal(f.poll(alex).room.phase,'results');
  assert.equal(f.send(alex,'rematch').room.phase,'results');
  const rematch=f.send(jo,'rematch').room;
  assert.equal(rematch.phase,'waiting');
  assert(rematch.players.every(player=>!player.ready));
  assert.notEqual(rematch.code,room.code);
  assert.equal(f.poll(alex).room.code,rematch.code);
  assert.equal(f.send(alex,'join',{code:room.code}).room.code,rematch.code);
});

test('Quick Match waits for an even group, and four players get exactly one bout each',()=>{
  const f=fixture(['A','B','C','D']);
  const [a,b,c,d]=f.members;
  const {code}=f.send(a,'host',{mode:'quick',inputMode:'touch'}).room;
  for(const member of [b,c])f.send(member,'join',{code});
  for(const member of [a,b,c])assert.equal(f.ready(member).room.phase,'waiting');
  f.send(d,'join',{code});
  const room=f.ready(d).room;
  assert.equal(room.phase,'playing');
  assert.equal(room.matches.length,2);
  assert.equal(room.bye,null);
  assert.equal(new Set(room.matches.flatMap(match=>match.names)).size,4);
  const live=f.poll(a).room.liveMatch;
  f.step(3.1);
  f.controls(a,live.id,[{kind:'direction',source:'keyboard',x:1,y:0}]);
  f.step(.1);
  const restricted=f.poll(a).room.liveMatch.state.players.find(p=>p.id===a.id);
  assert.equal(restricted.x,live.state.players.find(p=>p.id===a.id).x);
});

test('odd tournament byes rotate, spectators cannot move fighters, and the bye fights next round',()=>{
  const f=fixture(['A','B','C','D','E']);
  f.open('tournament');
  f.members.forEach(player=>f.ready(player));
  const active=f.poll(f.members[0]).room;
  assert.equal(active.round,1);
  assert.equal(active.matches.length,2);
  const bye=f.members.find(player=>player.name===active.bye);
  assert.equal(f.poll(bye).room.liveMatch,null);
  const watched=f.send(bye,'spectate',{matchId:active.matches[0].id}).room.liveMatch;
  assert.equal(watched.spectating,true);
  f.controls(bye,watched.id,[{kind:'direction',source:'touch',x:1,y:0}]);
  f.step(.15);
  assert(watched.state.players.every(p=>p.input.x===0));
  for(const match of active.matches){
    f.send(f.members.find(player=>player.name===match.names[1]),'leave');
  }
  f.step(.05);
  assert.equal(f.poll(bye).room.roundBreak,true);
  const survivors=f.members.filter(player=>f.poll(player).room?.canAdvance);
  assert.equal(survivors.length,3);
  survivors.forEach(player=>f.send(player,'next-match'));
  const next=f.poll(bye).room;
  assert.equal(next.round,2);
  assert.notEqual(next.bye,bye.name);
  assert(next.matches.some(match=>match.names.includes(bye.name)));
  assert.equal(next.pastMatches.length,2);
  f.send(f.members.find(player=>player.name===next.matches[0].names.find(name=>name!==bye.name)),'leave');
  f.step(.05);
  const finalists=f.members.filter(player=>f.poll(player).room?.canAdvance);
  assert.equal(finalists.length,2);
  finalists.forEach(player=>f.send(player,'next-match'));
  assert.equal(f.poll(bye).room.bye,null);
  assert.equal(f.poll(bye).room.stage,'final');
  assert.equal(f.poll(bye).room.matches.length,1);
});

test('a lost connection forfeits after the grace period without blocking the other player',()=>{
  const f=fixture(['A','B']);
  f.open('quick');
  f.members.forEach(player=>f.ready(player));
  for(let i=0;i<47;i++){f.step(1,false);f.poll(f.members[0]);}
  const result=f.poll(f.members[0]).room;
  assert.equal(result.phase,'results');
  assert.equal(result.liveMatch.state.decision,'Opponent left the match');
  assert.equal(result.ranking[0].id,f.members[0].id);
  assert.equal(result.ranking[1].forfeit,true);
});

test('Quick Match awards 20 for a submission, tournament uses held control and last scorer on points ties',()=>{
  function newMatch(mode){
    const a=R.fighter('a','A',430,250,10,false,loadout);
    const b=R.fighter('b','B',478,250,10,false,loadout);
    const match=R.create(a,b,{mode,duration:60,drawWinner:'a'});
    R.tick(match,3.1);
    return {a,b,match};
  }
  const {a,match}=matchForArmbar();
  function matchForArmbar(){
    const seeded=newMatch('quick');
    seeded.match.position='mount';
    seeded.match.top='a';
    seeded.a.ground=seeded.b.ground=999;
    return seeded;
  }
  assert(R.act(match,a,1));
  assert.equal(match.contest.attackBonus,1);
  assert.equal(match.contest.attackTaps,0);
  assert(R.tapContest(match,a));
  R.tick(match,3.51);
  assert.equal(match.winner,'a');
  assert.equal(a.points,20);
  assert(match.scoreTimes.a>0);
  const tournament=newMatch('tournament');
  assert(R.act(tournament.match,tournament.a,0));
  R.tapContest(tournament.match,tournament.a);
  R.tick(tournament.match,2.01);
  assert.equal(tournament.a.points||0,0);
  R.tick(tournament.match,2.95);
  assert.equal(tournament.a.points||0,0);
  R.tick(tournament.match,.11);
  assert.equal(tournament.a.points,2);
  tournament.b.points=2;
  tournament.match.lastScorer='b';
  R.tick(tournament.match,60);
  assert.equal(tournament.match.winner,'b');
});

test('mutual opponent selection pairs those players, and returning to the match preserves its room',()=>{
  const f=fixture(['A','B','C','D']);
  const [a,b,c,d]=f.members;
  const code=f.open('quick');
  f.send(a,'opponent',{opponent:c.id});
  f.send(c,'opponent',{opponent:a.id});
  f.ready(a);f.ready(b);f.ready(c);
  const room=f.ready(d).room;
  assert.equal(room.matches.length,2);
  assert(room.matches.some(match=>match.names.includes('A')&&match.names.includes('C')));
  assert(room.matches.some(match=>match.names.includes('B')&&match.names.includes('D')));
  assert.equal(f.send(a,'join',{code}).room.liveMatch.id,f.poll(a).room.liveMatch.id);
});
test('discovery finds only public waiting rooms with the chosen input rule',()=>{
  const f=fixture(['Host','Guest']);
  const [host,guest]=f.members;
  const privateRoom=f.send(host,'host',{mode:'quick',inputMode:'touch'}).room;
  assert(!privateRoom.discoverable);
  assert.throws(()=>f.send(guest,'find-quick',{inputMode:'touch'}),/No open Quick Match room/);
  f.send(host,'options',{mode:'quick',inputMode:'touch',discoverable:true});
  assert.throws(()=>f.send(guest,'find-quick',{inputMode:'keyboard'}),/No open Quick Match room/);
  assert.equal(f.send(guest,'find-quick',{inputMode:'touch'}).room.code,privateRoom.code);
});

test('three-player round robin plays every pairing and only the next two competitors can continue',()=>{
  const f=fixture(['A','B','C']);
  f.open('tournament');
  f.members.forEach(player=>f.ready(player));
  const completed=[];
  for(let index=0;index<3;index++){
    const current=f.poll(f.members[0]).room;
    assert.equal(current.stage,'round-robin');
    assert.equal(current.bye,null);
    assert.equal(current.rest.length,1);
    assert.equal(current.matches.length,1);
    completed.push(current.matches[0].names.slice().sort().join('-'));
    if(index===0){
      const watcher=f.members.find(member=>member.name===current.rest[0]);
      assert.equal(f.send(watcher,'spectate',{matchId:current.matches[0].id}).room.liveMatch.spectating,true);
    }
    f.step(319);
    if(index===2)break;
    const next=f.poll(f.members[0]).room;
    assert.equal(next.nextStage,'round-robin');
    const advancing=f.members.filter(player=>f.poll(player).room.canAdvance);
    assert.equal(advancing.length,2);
    const waiting=f.members.find(player=>!advancing.includes(player));
    assert.throws(()=>f.send(waiting,'next-match'),/no next match/);
    f.send(advancing[0],'next-match');
    assert.equal(f.poll(advancing[0]).room.round,index+1);
    f.send(advancing[1],'next-match');
  }
  const results=f.poll(f.members[0]).room;
  assert.equal(results.phase,'results');
  assert.deepEqual(completed.sort(),['A-B','A-C','B-C']);
  assert.equal(results.roundRobin.standings.length,3);
  assert.deepEqual(results.roundRobin.standings.reduce((wins,row)=>wins+row.wins,0),3);
  assert.equal(new Set(results.podium.map(player=>player.id)).size,3);
});
test('four-player bracket lets both finalists watch the third-place match before readying for the final',()=>{
  const f=fixture(['A','B','C','D']);
  f.open('tournament');
  f.members.forEach(player=>f.ready(player));
  f.step(319);
  const semifinal=f.poll(f.members[0]).room;
  assert.equal(semifinal.nextStage,'bronze');
  const bronze=f.members.filter(player=>f.poll(player).room.canAdvance);
  const finalists=f.members.filter(player=>!bronze.includes(player));
  assert.equal(bronze.length,2);
  assert.throws(()=>f.send(finalists[0],'next-match'),/no next match/);
  bronze.forEach(player=>f.send(player,'next-match'));
  const bronzeRoom=f.poll(finalists[0]).room;
  assert.equal(bronzeRoom.stage,'bronze');
  assert.equal(bronzeRoom.matches.length,1);
  for(const finalist of finalists){
    const watching=f.send(finalist,'spectate',{matchId:bronzeRoom.matches[0].id}).room;
    assert.equal(watching.liveMatch.spectating,true);
  }
  f.step(319);
  const bronzeResult=f.poll(finalists[0]).room;
  assert.equal(bronzeResult.podium[0].place,3);
  assert.equal(bronzeResult.nextStage,'final');
  assert(finalists.every(player=>f.poll(player).room.canAdvance));
  finalists.forEach(player=>f.send(player,'next-match'));
  const final=f.poll(finalists[0]).room;
  assert.equal(final.stage,'final');
  assert(finalists.every(player=>final.matches[0].names.includes(player.name)));
});

test('separate world identities stay online independently and restore pending invites',()=>{
  let saved;
  let api=createMultiplayer(R,{now:()=>0,store:value=>{saved=JSON.parse(JSON.stringify(value));}});
  const pc=api.register('PC world');
  const phone=api.register('Phone world');
  const friend=api.register('Friend');
  const send=(player,action,extra={})=>api.dispatch(player.token,{action,...extra});
  assert.notEqual(pc.id,phone.id);
  for(const world of [pc,phone]){
    send(friend,'friend-request',{friendCode:world.id});
    send(world,'friend-answer',{friendCode:friend.id,accept:true,connection:world===pc?'pc-tab-1':'phone-tab'});
  }
  const presence=()=>Object.fromEntries(send(friend,'poll').friends.map(entry=>[entry.id,entry.online]));
  send(pc,'poll',{connection:'pc-tab-1'});
  send(pc,'poll',{connection:'pc-tab-2'});
  send(phone,'poll',{connection:'phone-tab'});
  send(pc,'offline',{connection:'pc-tab-1'});
  assert.deepEqual(presence(),{[pc.id]:true,[phone.id]:true});
  send(pc,'offline',{connection:'pc-tab-2'});
  assert.deepEqual(presence(),{[pc.id]:false,[phone.id]:true});

  const code=send(friend,'host',{mode:'quick',inputMode:'mixed'}).room.code;
  send(friend,'invite',{friendCode:phone.id});
  api=createMultiplayer(R,{now:()=>1000,initial:saved});
  assert.equal(send(pc,'poll').invites.length,0);
  assert.equal(send(phone,'poll').invites[0].code,code);
  assert.equal(send(friend,'poll').room.code,code);
  assert.deepEqual(presence(),{[pc.id]:true,[phone.id]:true});
});

test('a tab reload preserves the existing match during the reconnect grace period',()=>{
  const f=fixture(['PC world','Phone world']);
  const [pc,phone]=f.members;
  f.open('quick');
  f.ready(pc);
  const match=f.ready(phone).room.liveMatch.id;
  f.send(pc,'offline');
  f.step(2,false);
  assert.equal(f.poll(phone).room.liveMatch.id,match);
  assert.equal(f.send(pc,'poll',{connection:'after-reload'}).room.liveMatch.id,match);
});

test('keyboard movement advances a local fighter in a live mixed-input 1v1 match',()=>{
  const f=fixture(['A','B']);
  const [a,b]=f.members;
  f.open('quick','mixed');
  f.ready(a);
  const matchId=f.ready(b).room.liveMatch.id;
  f.step(3.2);
  const beforeX=f.poll(a).room.liveMatch.state.players.find(player=>player.id===a.id).x;
  const accepted=f.send(a,'input',{matchId,directionSequence:1,connection:'godot-window',
    entries:[{kind:'direction',source:'keyboard',x:1,y:0}]}).room.liveMatch.state.players.find(player=>player.id===a.id);
  assert.equal(accepted.input.x,1,'the server should accept the keyboard direction');
  f.step(.1,false);
  const after=f.poll(a).room.liveMatch.state.players.find(player=>player.id===a.id);
  assert(after.x>beforeX+10,'the server should advance the fighter while keyboard direction is held');
});

test('late direction packets cannot restore movement after release',()=>{
  const f=fixture(['A','B']);
  const [a,b]=f.members;
  f.open('quick');
  f.ready(a);
  const matchId=f.ready(b).room.liveMatch.id;
  f.step(3.2);
  const send=(directionSequence,x)=>f.send(a,'input',{matchId,directionSequence,connection:'test',
    entries:[{kind:'direction',source:'keyboard',x,y:0}]}).room.liveMatch.state.players.find(player=>player.id===a.id);
  assert.equal(send(10,1).input.x,1);
  assert.equal(send(12,0).input.x,0);
  assert.equal(send(11,-1).input.x,0);
  assert.equal(send(13,-1).input.x,-1);
});

test('a tap batch resent after a lost reply is counted once, and late taps from an old contest are ignored',()=>{
  const f=fixture(['A','B']);
  const [a,b]=f.members;
  f.open('quick');
  f.ready(a);
  const matchId=f.ready(b).room.liveMatch.id;
  f.step(3.2);
  let live=f.poll(a).room.liveMatch.state;
  for(let i=1;i<=80&&!live.contest;i++){
    const x=id=>live.players.find(player=>player.id===id).x;
    for(const [player,other] of [[a,b],[b,a]]){
      f.send(player,'input',{matchId,directionSequence:i,connection:'t'+player.id,
        entries:[{kind:'direction',source:'keyboard',x:x(player.id)<x(other.id)?1:-1,y:0}]});
    }
    f.step(.1);
    f.send(a,'input',{matchId,entries:[{kind:'quick',source:'keyboard',move:0}]});
    live=f.poll(a).room.liveMatch.state;
  }
  assert(live.contest,'a takedown contest should have started');
  const start=live.contest.start;
  const attacker=live.contest.attacker===a.id?a:b;
  const taps=count=>Array.from({length:count},()=>({kind:'tap',source:'touch',contestStart:start}));
  const taken=()=>{
    const contest=f.poll(a).room.liveMatch.state.contest;
    return contest.attacker===attacker.id?contest.attackTaps:contest.defenseTaps;
  };
  const before=taken();
  f.send(attacker,'input',{matchId,commandId:'phone-1',entries:taps(3)});
  assert.equal(taken(),before+3);
  f.send(attacker,'input',{matchId,commandId:'phone-1',entries:taps(3)});
  assert.equal(taken(),before+3,'the same batch id must not count twice');
  f.send(attacker,'input',{matchId,commandId:'phone-2',entries:taps(2)});
  assert.equal(taken(),before+5);
  f.send(attacker,'input',{matchId,commandId:'phone-3',entries:[{kind:'tap',source:'touch',contestStart:start-1}]});
  assert.equal(taken(),before+5,'a tap from a different contest must be ignored');
});


test('waiting room friend requests expose sent state to the sender and can be accepted by the other player',()=>{
  const f=fixture(['Host','Guest','Observer']);
  const [host,guest,observer]=f.members;
  f.open('quick');
  const sent=f.send(host,'friend-request',{friendCode:guest.id});
  assert.equal(sent.room.players.find(player=>player.id===guest.id).friendRequestSent,true);
  assert.equal(f.poll(observer).room.players.find(player=>player.id===guest.id).friendRequestSent,false);
  assert.equal(f.poll(guest).requests[0].id,host.id);
  const accepted=f.send(guest,'friend-request',{friendCode:host.id});
  assert.equal(accepted.friends[0].id,host.id);
  assert.equal(f.poll(host).friends[0].id,guest.id);
  assert.equal(f.poll(host).room.players.find(player=>player.id===guest.id).friendRequestSent,false);
});

test('double-forfeit round-robin pairings do not create fake draws or rating matches',()=>{
  const f=fixture(['A','B','C']);
  const [a,b,c]=f.members;
  f.open('tournament');
  f.members.forEach(player=>f.ready(player));
  const first=f.poll(a).room.matches[0];
  const playedIds=first.names.map(name=>f.members.find(player=>player.name===name).id);
  f.step(319);
  assert.equal(f.poll(a).room.nextStage,'round-robin');
  // Synchronize presence so every participant crosses the grace-period boundary together.
  for(const player of [a,b,c])f.poll(player);
  f.step(46,false);
  assert.equal(f.poll(a).room.phase,'results');
  for(const player of [a,b,c]){
    const stats=f.poll(player).me;
    assert.equal(stats.matches,playedIds.includes(player.id)?1:0);
    assert.equal(stats.draws,0);
  }
});


test('movement replay tracking stays bounded when a client rotates connection IDs',()=>{
  const f=fixture(['A','B']);
  const [a,b]=f.members;
  f.open('quick');
  f.ready(a);
  const matchId=f.ready(b).room.liveMatch.id;
  f.step(3.2);
  const move=(connection,x)=>f.send(a,'input',{matchId,connection,directionSequence:1,
    entries:[{kind:'direction',source:'keyboard',x,y:0}]});
  move('connection-0',1);
  for(let i=1;i<=8;i++)move('connection-'+i,0);
  // The oldest connection has been evicted from the bounded replay cache.
  // A reconnect using that ID can move again instead of being stuck forever.
  assert.equal(move('connection-0',-1).room.liveMatch.state.players.find(player=>player.id===a.id).input.x,-1);
});


test('presence tracking stays bounded when a client invents many connection IDs',()=>{
  const f=fixture(['A','B']);
  const [a,b]=f.members;
  f.send(a,'friend-request',{friendCode:b.id});
  f.send(b,'friend-answer',{friendCode:a.id,accept:true});
  f.send(a,'poll',{connection:'device-0'});
  for(let i=1;i<=8;i++){
    f.step(1,false);
    f.send(a,'poll',{connection:'device-'+i});
  }
  // The oldest ID was evicted when the ninth concurrent ID arrived.
  for(let i=1;i<=8;i++)f.send(a,'offline',{connection:'device-'+i});
  assert.equal(f.poll(b).friends.find(friend=>friend.id===a.id).online,false);
});


test('Quick Match pairs unselected competitors by closest rating instead of random skill gaps',()=>{
  let time=0;
  const players=[
    {id:'LOW1',token:'token-low1',name:'Low 1',rating:800},
    {id:'LOW2',token:'token-low2',name:'Low 2',rating:900},
    {id:'MID1',token:'token-mid1',name:'Mid 1',rating:1700},
    {id:'MID2',token:'token-mid2',name:'Mid 2',rating:1800}
  ];
  const api=createMultiplayer(R,{now:()=>time,initial:{accounts:players.map(player=>({
    ...player,wins:0,losses:0,draws:0,matches:0,submissions:0,friends:[],requests:[],invites:[]
  }))}});
  const send=(player,action,extra={})=>api.dispatch(player.token,{action,...extra});
  const room=send(players[0],'host',{mode:'quick',inputMode:'mixed'}).room;
  for(const player of players.slice(1))send(player,'join',{code:room.code});
  for(const player of players)send(player,'ready',{ready:true,loadout});
  const matches=send(players[0],'poll').room.matches.map(match=>match.names.slice().sort().join(' / ')).sort();
  assert.deepEqual(matches,['Low 1 / Low 2','Mid 1 / Mid 2']);
});


test('gym reputation is shared, ranked, normalized, and persisted across accounts',()=>{
  const saved=[];
  const f=fixture(['North A','North B','Other'],{store:data=>saved.push(data)});
  const [a,b,c]=f.members;
  const first=f.send(a,'gym-select',{name:'  Northern   Tribe Brazilian Jiu-Jitsu '});
  assert.equal(first.me.gym,'Northern Tribe Brazilian Jiu-Jitsu');
  f.send(b,'gym-select',{name:'northern tribe brazilian jiu-jitsu'});
  f.send(c,'gym-select',{name:'Gracie Barra'});
  const a1=f.send(a,'gym-award',{awardId:'a-campaign-win-1'});
  assert.equal(a1.me.gymRep,10);
  const b1=f.send(b,'gym-award',{awardId:'b-campaign-win-1'});
  assert.equal(b1.me.gymRep,20);
  assert.equal(f.poll(a).me.gymRep,20);
  assert.deepEqual(f.poll(a).gymLeaderboard.slice(0,1),[
    {rank:1,name:'Northern Tribe Brazilian Jiu-Jitsu',reputation:20}
  ]);
  // Replaying the same request ID cannot award reputation twice.
  assert.equal(f.send(a,'gym-award',{awardId:'a-campaign-win-1'}).me.gymRep,20);
  const savedState=saved.at(-1);
  assert.equal(savedState.gyms.find(gym=>gym.name==='Northern Tribe Brazilian Jiu-Jitsu').reputation,20);
  const restored=createMultiplayer(R,{initial:savedState});
  const restoredView=restored.dispatch(a.token,{action:'poll'});
  assert.equal(restoredView.me.gymRep,20);
  assert.equal(restoredView.gymLeaderboard[0].reputation,20);
});

test('world player leaderboard exposes every account and shows zero rating before a first match',()=>{
  const f=fixture(['New Fighter A','New Fighter B','New Fighter C']);
  const [a,b,c]=f.members;
  const view=f.poll(a);
  assert.equal(view.leaderboard.length,3);
  assert.equal(view.allPlayers.length,3);
  assert.deepEqual(view.allPlayers.map(player=>player.rank),[1,2,3]);
  assert(view.allPlayers.every(player=>player.rating===0&&player.matches===0&&
    player.wins===0&&player.losses===0&&player.draws===0&&player.submissions===0));
  // The public profile also shows zero until the first completed match.
  assert.equal(view.me.rating,0);
});


test('four-player tournament awards the correct 1st through 4th placement rating bonuses',()=>{
  const f=fixture(['A','B','C','D']);
  const [a,b,c,d]=f.members;
  f.open('tournament');
  f.members.forEach(player=>f.ready(player));
  f.step(319);
  const semifinal=f.poll(a).room;
  assert.equal(semifinal.nextStage,'bronze');
  const bronze=f.members.filter(player=>f.poll(player).room.canAdvance);
  assert.equal(bronze.length,2);
  bronze.forEach(player=>f.send(player,'next-match'));
  f.step(319);
  const bronzeResult=f.poll(a).room;
  assert.equal(bronzeResult.nextStage,'final');
  const bronzeMatch=bronzeResult.pastMatches.find(match=>match.stage==='bronze');
  assert(bronzeMatch);
  const finalists=f.members.filter(player=>f.poll(player).room.canAdvance);
  assert.equal(finalists.length,2);
  finalists.forEach(player=>f.send(player,'next-match'));
  f.step(319);
  const result=f.poll(a).room;
  assert.equal(result.phase,'results');
  const finalMatch=result.pastMatches.find(match=>match.stage==='final');
  assert(finalMatch);
  const expected=new Map(f.members.map(player=>[player.id,1000]));
  for(const match of result.pastMatches){
    const [firstId,secondId]=match.ids;
    const first=expected.get(firstId),second=expected.get(secondId);
    if(first===undefined||second===undefined)continue;
    const expectedFirst=1/(1+10**((second-first)/400));
    const actualFirst=match.winnerId===firstId?1:match.winnerId===secondId?0:.5;
    const change=Math.round(24*(actualFirst-expectedFirst));
    expected.set(firstId,Math.max(100,Math.min(3000,first+change)));
    expected.set(secondId,Math.max(100,Math.min(3000,second-change)));
  }
  const champion=finalMatch.winnerId;
  const runnerUp=finalMatch.ids.find(id=>id!==champion);
  const third=bronzeMatch.winnerId;
  const fourth=bronzeMatch.ids.find(id=>id!==third);
  for(const [id,bonus] of [[champion,100],[runnerUp,75],[third,60],[fourth,45]]){
    const player=f.members.find(member=>member.id===id);
    assert.equal(f.poll(player).me.rating,expected.get(id)+bonus,
      player.name+' should receive the bonus for the correct tournament placement');
  }
});


test('changing an online display name persists after a server restart',()=>{
  let saved;
  const f=fixture(['Original Name'],{store:data=>{saved=JSON.parse(JSON.stringify(data));}});
  const [player]=f.members;
  f.send(player,'display-name',{name:'Updated Fighter'});
  assert.equal(f.poll(player).me.name,'Updated Fighter');
  const restored=createMultiplayer(R,{initial:saved});
  const view=restored.dispatch(player.token,{action:'poll'});
  assert.equal(view.me.name,'Updated Fighter');
});


test('the four room entry choices keep solo, public, and friend rooms separate',()=>{
  const f=fixture(['Alex','Jo','Sam','Lee','Solo','Private']);
  const [alex,jo,sam,lee,solo,privatePlayer]=f.members;
  f.send(alex,'friend-request',{friendCode:jo.id});
  f.send(jo,'friend-answer',{friendCode:alex.id,accept:true});
  const friendRoom=f.send(alex,'enter-room',{kind:'friends'}).room;
  assert.equal(friendRoom.audience,'friends');
  assert.equal(f.send(jo,'enter-room',{kind:'friends'}).room.code,friendRoom.code);
  const publicRoom=f.send(sam,'enter-room',{kind:'everyone'}).room;
  assert.equal(publicRoom.audience,'public');
  assert.equal(publicRoom.discoverable,true);
  assert.equal(f.send(lee,'enter-room',{kind:'everyone'}).room.code,publicRoom.code);
  const soloRoom=f.send(solo,'enter-room',{kind:'solo'}).room;
  assert.equal(soloRoom.audience,'private');
  assert.equal(soloRoom.players.length,1);
  const privateRoom=f.send(privatePlayer,'enter-room',{kind:'private'}).room;
  assert.equal(privateRoom.audience,'private');
  assert.notEqual(privateRoom.code,soloRoom.code);
  assert.equal(f.send(solo,'join',{code:privateRoom.code}).room.players.length,2);
});

test('players can join during a match or after it ends and join the next event',()=>{
  const f=fixture(['A','B','C','D']);
  const [a,b,c,d]=f.members;
  const code=f.send(a,'host',{mode:'quick',inputMode:'mixed'}).room.code;
  f.send(b,'join',{code});
  f.ready(a);
  const active=f.ready(b).room;
  assert.equal(active.phase,'playing');
  const late=f.send(c,'join',{code}).room;
  assert.equal(late.phase,'playing');
  assert.equal(late.players.find(player=>player.id===c.id).inMatch,false);
  assert.equal(late.liveMatch,null);
  f.step(64);
  assert.equal(f.poll(a).room.phase,'results');
  const after=f.send(d,'join',{code}).room;
  assert.equal(after.phase,'results');
  assert.equal(after.players.length,4);
  for(const player of [a,b,c,d])f.ready(player);
  const next=f.poll(a).room;
  assert.equal(next.phase,'playing');
  assert.equal(next.players.length,4);
  assert.equal(next.matches.length,2);
});


test('players in the same online room can see live gym positions and safe colors',()=>{
  const f=fixture(['Gym A','Gym B']);
  const [a,b]=f.members;
  const room=f.send(a,'enter-room',{kind:'everyone'}).room;
  f.send(b,'enter-room',{kind:'everyone'});
  const moved=f.send(a,'gym-position',{x:7.5,z:-4.25,yaw:1.2,color:'#22aaff',skin:'#c98859',hair:2});
  assert.equal(moved.room.code,room.code);
  const guests=f.poll(b).room.gymPlayers;
  assert.equal(guests.length,1);
  assert.equal(guests[0].id,a.id);
  assert.equal(guests[0].name,'Gym A');
  assert.equal(guests[0].x,7.5);
  assert.equal(guests[0].z,-4.25);
  assert.equal(guests[0].color,'#22aaff');
  assert.equal(guests[0].skin,'#c98859');
  assert.equal(guests[0].hair,2);
  f.send(a,'gym-position',{x:900,z:-900,yaw:99,color:'not-a-color'});
  const safe=f.poll(b).room.gymPlayers[0];
  assert.equal(safe.x,18);
  assert.equal(safe.z,-17);
  assert.equal(safe.color,'#e8e8e8');
  assert.equal(safe.skin,'#b77b54');
  assert.equal(safe.hair,0);
});


test('world expedition obstacles unlock in order and the final launch course unlocks space',()=>{
  const saved=[];
  const f=fixture(['Explorer'],{store:data=>saved.push(data)});
  const [player]=f.members;
  assert.throws(()=>f.send(player,'world-obstacle',{id:'forest-course'}),/next obstacle/i);
  for(const id of ['creek-crossing','forest-course','mountain-climb','wilderness-gauntlet','launch-site-course']){
    const result=f.send(player,'world-obstacle',{id});
    assert(result.me.world.obstacles.includes(id));
  }
  assert.equal(f.poll(player).me.world.spaceUnlocked,true);
  assert.deepEqual(saved.at(-1).accounts[0].world.obstacles,
    ['creek-crossing','forest-course','mountain-climb','wilderness-gauntlet','launch-site-course']);
});

test('Moon mission completion is locked until space is unlocked and then persists',()=>{
  const f=fixture(['Moon Explorer']);
  const [player]=f.members;
  assert.throws(()=>f.send(player,'world-moon-complete',{}),/unlock the spaceport/i);
  for(const id of ['creek-crossing','forest-course','mountain-climb','wilderness-gauntlet','launch-site-course']){
    f.send(player,'world-obstacle',{id});
  }
  const result=f.send(player,'world-moon-complete',{});
  assert.equal(result.me.world.moonMissionComplete,true);
  assert.equal(f.poll(player).me.world.moonMissionComplete,true);
});

test('each gym challenge can only be attempted once and harder wins award more rating',()=>{
  const f=fixture(['Explorer']);
  const [player]=f.members;
  f.send(player,'world-obstacle',{id:'creek-crossing'});
  f.send(player,'world-gym-start',{gymId:'neighborhood-dojo'});
  assert.throws(()=>f.send(player,'world-gym-start',{gymId:'neighborhood-dojo'}),/one challenge/i);
  assert.throws(()=>f.send(player,'world-gym-finish',{gymId:'neighborhood-dojo',result:'win'}),/not complete/i);
  f.step(21);
  const result=f.send(player,'world-gym-finish',{gymId:'neighborhood-dojo',result:'win'});
  assert.equal(result.me.rating,1020);
  assert.throws(()=>f.send(player,'world-gym-start',{gymId:'neighborhood-dojo'}),/one challenge/i);
  assert.throws(()=>f.send(player,'world-gym-start',{gymId:'mountain-gym'}),/complete more obstacles/i);
});


test('Explore the Gym shares live player positions independently of combat rooms',()=>{
  const f=fixture(['Maya','Leo']);
  const [maya,leo]=f.members;
  const posted=f.send(maya,'explore-position',{x:12.5,y:0,z:-8.25,yaw:1.2,color:'#3155aa'});
  assert.equal(posted.explorePlayers.length,0);
  const other=f.poll(leo);
  assert.equal(other.explorePlayers.length,1);
  assert.equal(other.explorePlayers[0].id,maya.id);
  assert.equal(other.explorePlayers[0].name,'Maya');
  assert.equal(other.explorePlayers[0].x,12.5);
  assert.equal(other.explorePlayers[0].z,-8.25);
  assert.equal(other.explorePlayers[0].color,'#3155aa');
  f.step(15,false);
  assert.equal(f.poll(leo).explorePlayers.length,0);
  assert.equal(f.send(maya,'explore-position',{x:999,y:0,z:-999,yaw:0}).explorePlayers.length,0);
});


test('Explore the Gym presence is isolated to the matching online room',()=>{
  const f=fixture(['Public A','Public B','Public C','Outside']);
  const [a,b,c,d]=f.members;
  const firstRoom=f.open('quick');
  const secondRoom=f.send(c,'host',{mode:'quick'}).room.code;
  f.send(a,'explore-position',{x:1,y:0,z:2,yaw:0,roomCode:firstRoom});
  f.send(b,'explore-position',{x:3,y:0,z:4,yaw:0,roomCode:firstRoom});
  f.send(c,'explore-position',{x:5,y:0,z:6,yaw:0,roomCode:secondRoom});
  f.send(d,'explore-position',{x:7,y:0,z:8,yaw:0});
  assert.deepEqual(f.poll(a).explorePlayers.map(p=>p.id),[b.id]);
  assert.deepEqual(f.poll(c).explorePlayers.map(p=>p.id),[]);
  assert.deepEqual(f.poll(d).explorePlayers.map(p=>p.id),[]);
  assert.throws(()=>f.send(a,'explore-position',{x:0,y:0,z:0,yaw:0,roomCode:'BAD'}),/room code/i);
  assert.throws(()=>f.send(a,'explore-position',{x:0,y:0,z:0,yaw:0,roomCode:secondRoom}),/join that online room/i);
});


test('a double-leg escape returns both fighters to standing and restores movement',()=>{
  const f=fixture(['Top fighter','Bottom fighter']);
  const [top,bottom]=f.members;
  f.open('quick','mixed');
  f.ready(top);
  const matchId=f.ready(bottom).room.liveMatch.id;
  f.step(3.1);

  const direction=(player,x)=>f.send(player,'input',{matchId,entries:[{kind:'direction',source:'keyboard',x,y:0}]});
  for(let i=0;i<8;i++){
    direction(top,1);
    direction(bottom,-1);
    f.step(.1,false);
  }
  direction(top,0);
  direction(bottom,0);

  f.send(top,'input',{matchId,entries:[{kind:'quick',source:'touch',move:0}]});
  let state=f.poll(top).room.liveMatch.state;
  assert.equal(state.contest.move,'Double Leg');
  for(let i=0;i<3;i++)f.send(top,'input',{matchId,entries:[{kind:'tap',source:'touch',contestStart:state.contest.start}]});
  f.send(bottom,'input',{matchId,entries:[{kind:'tap',source:'keyboard',contestStart:state.contest.start}]});
  f.step(2.1,false);
  state=f.poll(top).room.liveMatch.state;
  assert.equal(state.position,'half guard');

  // Allow the takedown's normal animation lock and cooldown to finish.
  f.step(1.5);
  state=f.poll(top).room.liveMatch.state;
  assert(state.players.every(player=>(player.lock||0)===0&&(player.cd||0)===0));

  f.send(bottom,'input',{matchId,entries:[{kind:'move',source:'keyboard',slot:5}]});
  state=f.poll(top).room.liveMatch.state;
  assert.equal(state.contest.move,'Escape');
  f.send(bottom,'input',{matchId,entries:[{kind:'tap',source:'keyboard',contestStart:state.contest.start}]});
  f.step(2.6,false);
  const escaped=f.poll(top).room.liveMatch;
  assert.equal(escaped.id,matchId,'the escape must not restart or replace the match');
  assert.equal(escaped.state.phase,'fight');
  assert.equal(escaped.state.winner,null);
  assert.equal(escaped.state.position,'standing');
  assert.equal(escaped.state.top,null);
  assert(escaped.state.players.every(player=>player.ground===0));

  const before=new Map(escaped.state.players.map(player=>[player.id,player.x]));
  direction(top,1);
  direction(bottom,-1);
  f.step(.15,false);
  const moving=f.poll(top).room.liveMatch.state;
  for(const player of moving.players){
    assert(Math.abs(player.x-before.get(player.id))>1,
      player.name+' should move again after the escape');
  }
});
