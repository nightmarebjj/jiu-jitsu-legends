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
  const {room}=await send('host',{mode:'quick',inputMode:'touch'},first.token);
  await send('join',{code:room.code},second.token);
  const ready={ready:true,loadout:[0,3,4,5,6,7,11,18,19,20]};
  await send('ready',ready,first.token);
  await send('ready',ready,second.token);
  const socket=new WebSocket('ws://127.0.0.1:'+port+'/api/match-socket');
  t.after(()=>socket.terminate());
  const timeout={signal:AbortSignal.timeout(5000)};
  await once(socket,'open',timeout);
  socket.send(JSON.stringify({action:'auth',token:first.token,connection:'touch-test'}));
  const [message]=await once(socket,'message',timeout);
  const active=JSON.parse(message).room;
  assert.equal(active.phase,'playing');
  const matchId=active.liveMatch.id;
  async function direction(x,y,sequence){
    socket.send(JSON.stringify({action:'input',matchId,directionSequence:sequence,
      direction:{kind:'direction',source:'touch',x,y}}));
    while(true){
      const [update]=await once(socket,'message',timeout);
      const fighter=JSON.parse(update).room.liveMatch.state.players.find(player=>player.id===first.id);
      if(fighter.input.x===x&&fighter.input.y===y)return;
    }
  }
  await direction(1,0,1);
  await direction(0,0,2);
});
