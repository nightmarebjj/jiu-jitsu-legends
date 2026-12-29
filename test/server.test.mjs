import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Render binds to PORT and preserves a corrupt save before accepting new players',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'jjl-save-test-'));
  const save=join(directory,'players.json');
  const broken='{"accounts":';
  await writeFile(save,broken);
  const env={...process.env,RENDER:'true',PORT:'0',JJL_DATA:save,JJL_EPHEMERAL:'0'};
  delete env.JJL_PORT;
  delete env.JJL_HOST;
  const server=spawn(process.execPath,['server.mjs'],{env,stdio:['ignore','pipe','pipe']});
  // The real server listens on loopback via the Render all-interfaces binding.
  t.after(async()=>{
    if(server.exitCode===null&&server.signalCode===null){
      const exited=once(server,'exit');
      server.kill();
      await exited;
    }
    await rm(directory,{recursive:true,force:true});
  });
  const [startup]=await once(server.stdout,'data',{signal:AbortSignal.timeout(5000)});
  const port=String(startup).match(/0\.0\.0\.0:(\d+)/)?.[1];
  assert.ok(Number(port)>0);
  const url='http://127.0.0.1:'+port+'/api/online';
  const battlePage=await fetch('http://127.0.0.1:'+port+'/battle/index.html');
  assert.equal(battlePage.status,200);
  assert.match(await battlePage.text(),/new Engine\(/);
  assert.equal(battlePage.headers.get('cross-origin-embedder-policy'),'require-corp');
  const battleHost=await fetch('http://127.0.0.1:'+port+'/battle/host.js');
  assert.equal(battleHost.status,200);
  assert.match(await battleHost.text(),/JJLApp/);
  const battleEngine=await fetch('http://127.0.0.1:'+port+'/battle/engine.bin',{method:'HEAD'});
  assert.equal(battleEngine.status,200);
  assert.equal(battleEngine.headers.get('content-type'),'application/octet-stream');
  const blocked=new WebSocket('ws://127.0.0.1:'+port+'/api/match-socket',{origin:'https://evil.example'});
  const [,rejected]=await once(blocked,'unexpected-response',{signal:AbortSignal.timeout(5000)});
  assert.equal(rejected.statusCode,403);
  rejected.resume();
  async function send(action,fields,token){
    const headers={'content-type':'application/json'};
    if(token)headers.authorization='Bearer '+token;
    const response=await fetch(url,{
      method:'POST',headers,body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(5000)
    });
    assert.equal(response.status,action==='register'?201:200);
    return response.json();
  }
  const first=await send('register',{name:'Test player'});
  const backup=(await readdir(directory)).find(file=>file.startsWith('players.json.corrupt-'));
  assert.ok(backup);
  assert.equal(await readFile(join(directory,backup),'utf8'),broken);
  assert.equal(JSON.parse(await readFile(save,'utf8')).accounts.length,1);

  const second=await send('register',{name:'Test rival'});
  const {room}=await send('host',{mode:'quick',inputMode:'mixed'},first.token);
  await send('join',{code:room.code},second.token);
  const ready={ready:true,loadout:[0,3,4,5,6,7,11,18,19,20]};
  await send('ready',ready,first.token);
  await send('ready',ready,second.token);
  const timeout={signal:AbortSignal.timeout(12000)};
  async function connect(player,source){
    const socket=new WebSocket('ws://127.0.0.1:'+port+'/api/match-socket');
    t.after(()=>socket.terminate());
    await once(socket,'open',timeout);
    socket.send(JSON.stringify({action:'auth',token:player.token,connection:source+'-test'}));
    const next=async()=>{
      while(true){
        const data=JSON.parse((await once(socket,'message',timeout))[0]);
        if(data.type==='input-ack')continue;
        return data.room;
      }
    };
    const active=await next();
    assert.equal(active.phase,'playing');
    return {socket,next,matchId:active.liveMatch.id,source,sequence:0};
  }
  const phone=await connect(first,'touch');
  const computer=await connect(second,'keyboard');
  function direction(client,x){
    client.socket.send(JSON.stringify({action:'input',matchId:client.matchId,directionSequence:++client.sequence,
      direction:{kind:'direction',source:client.source,x,y:0}}));
  }
  async function until(predicate){
    while(true){
      const {liveMatch}=await phone.next();
      if(predicate(liveMatch.state))return liveMatch.state;
    }
  }
  const starting=await until(state=>state.phase==='fight');
  const toward=Math.sign(starting.players.find(player=>player.id===second.id).x-
    starting.players.find(player=>player.id===first.id).x);
  let observedMovement=false;
  while(true){
    direction(phone,toward);
    direction(computer,-toward);
    const {liveMatch:{state}}=await phone.next();
    const a=state.players.find(player=>player.id===first.id);
    const b=state.players.find(player=>player.id===second.id);
    if(a.input.x===toward&&b.input.x===-toward)observedMovement=true;
    if(Math.hypot(a.x-b.x,a.y-b.y)<85)break;
  }
  assert.equal(observedMovement,true);
  direction(phone,0);
  direction(computer,0);
  await until(state=>state.players.every(player=>player.input.x===0));
  function command(client,commandId,entries){
    client.socket.send(JSON.stringify({action:'input',matchId:client.matchId,commandId,entries}));
  }
  command(phone,'touch-throw',[{kind:'quick',source:'touch',move:0}]);
  const {contest}=await until(state=>Boolean(state.contest));
  const tap=(source)=>({kind:'tap',source,contestStart:contest.start});
  const batch=[tap('touch'),tap('touch'),tap('touch')];
  command(phone,'touch-batch',batch);
  command(phone,'touch-batch',batch);
  command(computer,'keyboard-batch',[tap('keyboard')]);
  await until(state=>state.contest?.attackTaps===3&&state.contest?.defenseTaps===1);
  const landed=await until(state=>Boolean(state.contestHistory.length));
  assert.equal(landed.contestHistory[0].attackWon,true);
  assert.equal(landed.contestHistory[0].attackTaps,3);
  assert.equal(landed.position,'half guard');

  // The takedown recovery lock is intentional; wait for both fighters' normal
  // cooldowns to expire before testing the bottom escape input.
  await until(state=>state.players.every(player=>(player.lock||0)<=0&&(player.cd||0)<=0));
  // Exercise the exact double-leg -> bottom escape -> standing recovery path
  // over two authenticated live WebSockets, then prove both clients can move.
  command(computer,'computer-escape',[{kind:'move',source:'keyboard',slot:5}]);
  const escapeContest=await until(state=>state.contest?.move==='Escape');
  assert.equal(escapeContest.contest.defender,first.id);
  command(computer,'computer-escape-tap',[{kind:'tap',source:'keyboard',contestStart:escapeContest.contest.start}]);
  const escaped=await until(state=>!state.contest&&state.contestHistory.at(-1)?.move==='Escape');
  assert.equal(escaped.position,'standing');
  assert.equal(escaped.top,null);
  assert(escaped.players.every(player=>player.ground===0),'both fighters should be released from ground control');

  const beforeEscapeMovement=escaped.players.map(player=>({id:player.id,x:player.x}));
  direction(phone,toward);
  direction(computer,-toward);
  const bothMoved=await until(state=>beforeEscapeMovement.every(before=>{
    const after=state.players.find(player=>player.id===before.id);
    return Math.abs(after.x-before.x)>2;
  }));
  assert(bothMoved.players.every(player=>Math.abs(player.input.x)>0),
    'both players should receive movement after the escape');
  direction(phone,0);
  direction(computer,0);
  await until(state=>state.players.every(player=>player.input.x===0));

  const closed=once(phone.socket,'close',timeout);
  phone.socket.close();
  await closed;
  const reconnected=await connect(first,'touch');
  const resumed=await reconnected.next();
  assert.equal(reconnected.matchId,phone.matchId);
  assert.equal(resumed.liveMatch.state.position,'standing');
  assert.equal(resumed.liveMatch.state.players.find(player=>player.id===first.id).points,2);
});
