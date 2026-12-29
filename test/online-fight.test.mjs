import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const battleHost=readFileSync(new URL('../public/battle/host.js',import.meta.url),'utf8');
const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end));

test('online matches launch the 3D renderer while preserving the fight controls',()=>{
  const begin=html.slice(html.indexOf('function begin(){'),html.indexOf('let coachTimer'));
  assert.match(begin,/if\(!versus&&!practice&&location\.protocol!==\x27file:\x27\)startGodotBattle\(\)/);
  assert.match(html,/godot-online-fight/);
  assert.match(html,/getMovementInput\(\)\{return input\(\);\}/);
  assert.match(battleHost,/const touch = \{ x: Number\(x\) \|\| 0, y: Number\(y\) \|\| 0 \}/);
  assert.match(battleHost,/app\.setGodotDirection\?\.\(directionX, directionY, source\)/);
  assert.match(html,/getJoystickInput\(\)\{return \{x:joy\.x,y:joy\.y\};\}/);
});

test('3D keyboard release cannot feed combined input back into the joystick',()=>{
  const step=battleHost.slice(battleHost.indexOf('step(dt, x, y) {'),battleHost.indexOf('if (app) document.addEventListener'));
  assert.match(step,/const touch = \{ x: Number\(x\) \|\| 0, y: Number\(y\) \|\| 0 \}/);
  assert.match(step,/const directionX = keyboardActive \? keyboard\.x : touch\.x/);
  assert.match(step,/const directionY = keyboardActive \? keyboard\.y : touch\.y/);
  assert.match(step,/app\.setGodotDirection\?\.\(directionX, directionY, source\)/);
  assert.match(step,/app\.isOnline\?\.\(\)/);
  assert.match(html,/setGodotDirection\(x,y,source\)[\s\S]*?flushLiveDirection/);
});

test('3D animation frames do not launch redundant online polling requests',()=>{
  const advance=html.slice(html.indexOf('advanceMatch(dt,x,y,source){'),html.indexOf('completeMatch(){'));
  assert.doesNotMatch(advance,/flushKeyboardMovement\(\)/);
  assert.match(advance,/return state;/);
  assert.match(html,/flushLiveDirection\(source\|\|activeMovementSource\(\)\)/);
});

test('3D fighter snapshots include authoritative pose and grappling state',()=>{
  assert.match(battleHost,/anim: p\.anim, ground: p\.ground/);
  assert.match(battleHost,/position: p\.position, top: p\.top, lock: p\.lock/);
  assert.match(battleHost,/input: \{ x: p\.input\?\.x/);
});

test('the Godot keyboard bridge forwards real key releases and clears held keys on blur',()=>{
  assert.match(battleHost,/window\.__JJL_GODOT_ONLINE_KEY__\?\.\(pressed, code, key, echo\)/);
  assert.match(battleHost,/for \(const key of movementKeys\) sendGodotKey\(key, false\)/);
  assert.match(battleHost,/window\.addEventListener\("blur", \(\) => window\.JJL\.clearMovementKeys\(\)\)/);
  assert.match(html,/clearGodotBattleMovement\(\);[\s\S]*?flushLiveDirection\(activeMovementSource\(\)\)/);
});

test('online polling gives active fights priority over results and background worlds',()=>{
  let delay;
  const context={
    network:{enabled:true,session:1,pending:[]},playing:true,online:{},ending:false,
    clearTimeout(){},setTimeout(callback,milliseconds){delay=milliseconds;}
  };
  runInNewContext(slice('const liveSnapshotInterval=','function networkRequest'),context);
  const poll=()=>runInNewContext('planPoll(1,12)',context);
  poll();
  assert.equal(delay,12);
  context.network.pending.push({kind:'tap'});
  poll();
  assert.equal(delay,0);
  context.network.pending.length=0;
  context.ending=true;
  poll();
  assert.equal(delay,500);
  context.playing=false;
  context.ending=false;
  context.online=null;
  poll();
  assert.equal(delay,2400);
});

test('remote fighters stay on server-confirmed positions instead of extrapolating past release',()=>{
  const player=x=>({x,y:250,targetX:x,targetY:250,input:{x:1,y:0},serverFx:0});
  const first=player(300),second=player(350);
  const context={online:{spectating:true},state:{phase:'fight',players:[first,second]},
    network:{snapshotAt:0},performance:{now:()=>80}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.05)',context);
  frame();
  assert.equal(first.x,300);
  second.targetX=400;
  context.state.finish={};
  frame();
  assert.equal(first.x,300);
  context.state.finish=null;
  frame();
  assert.equal(first.x,300);
});

test('local prediction stays bounded during delayed snapshots',()=>{
  const first={id:'local',x:300,y:250,targetX:300,targetY:250,input:{x:1,y:0},serverFx:0};
  const second={id:'remote',x:600,y:250,targetX:600,targetY:250,input:{x:0,y:0},serverFx:0};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    input:()=>({x:1,y:0}),network:{snapshotAt:0},performance:{now:()=>2000}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  runInNewContext('smoothNetworkPositions(.05)',context);
  assert(first.x>300&&first.x<370);
  assert.equal(second.x,600);
});

test('local prediction starts reconciling as soon as the server confirms a stop',()=>{
  const first={id:'local',x:340,y:250,targetX:300,targetY:250,input:{x:0,y:0},serverFx:0};
  const second={id:'remote',x:600,y:250,targetX:600,targetY:250,input:{x:0,y:0},serverFx:0};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    input:()=>({x:0,y:0}),network:{snapshotAt:200,lastVisualDirection:{x:1,y:0,at:100}},performance:{now:()=>200}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  runInNewContext('smoothNetworkPositions(.016)',context);
  assert(first.x<340);
  assert(first.x>338);
});

test('the local fighter reacts before the server acknowledges movement',()=>{
  const first={id:'local',x:300,y:250,targetX:300,targetY:250,input:{x:0,y:0},serverFx:0};
  const second={...first,id:'remote',x:500,targetX:500};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    input:()=>({x:1,y:0}),network:{snapshotAt:0},performance:{now:()=>0}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  frame();
  assert(first.x>300);
  assert.equal(second.x,500);
  context.state.contest={};
  const previous=first.x;
  frame();
  assert(first.x<previous);
});

test('a stale direction snapshot cannot pull the local fighter against a quick reversal',()=>{
  const first={id:'local',x:290,y:250,targetX:310,targetY:250,input:{x:1,y:0},serverFx:0};
  const second={...first,id:'remote',x:500,targetX:500};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    input:()=>({x:-1,y:0}),network:{snapshotAt:0},performance:{now:()=>100}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  for(let i=0;i<20;i++){
    const before=first.x;
    runInNewContext('smoothNetworkPositions(.016)',context);
    assert(first.x<=before);
  }
  assert(first.x>=247-1e-8&&first.x<290);
});

test('the local fighter does not move down when Up is pressed across an overdue snapshot',()=>{
  const first={id:'local',x:300,y:245,targetX:300,targetY:258,input:{x:0,y:1},serverFx:0};
  const second={...first,id:'remote',x:500,targetX:500};
  let timestamp=420;
  let y=-1;
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    input:()=>({x:0,y}),network:{snapshotAt:0},performance:{now:()=>timestamp}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  for(let i=0;i<30;i++){
    const before=first.y;
    frame();
    assert(first.y<=before+1e-9);
    timestamp+=16;
  }
  assert(first.y<245);
  y=0;
  const released=first.y;
  frame();
  assert(Math.abs(first.y-released)<1e-9);
});

for(const [label,x,y] of [['Up',0,-1],['Down',0,1],['Left',-1,0],['Right',1,0]]){
  test(label+' starts at contact and ignores late movement briefly after release',()=>{
    const first={id:'local',x:300,y:250,targetX:300,targetY:250,input:{x:0,y:0},serverFx:0};
    const second={...first,id:'remote',x:300-48*x,y:250-48*y,targetX:300-48*x,targetY:250-48*y};
    let timestamp=0;
    let held=true;
    const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
      input:()=>held?{x,y}:{x:0,y:0},network:{snapshotAt:0},performance:{now:()=>timestamp}};
    context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
    const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
    for(let i=0;i<8;i++)frame();
    assert(Math.abs((first.x-300)*x+(first.y-250)*y-31.36)<1e-8);
    const released={x:first.x,y:first.y};
    held=false;
    first.input={x,y};
    timestamp=260;
    frame();
    assert(Math.hypot(first.x-released.x,first.y-released.y)<1e-8);
  });
}

test('a standing fighter can sidestep at contact without moving through the opponent',()=>{
  const first={id:'local',x:300,y:250,targetX:300,targetY:250,input:{x:0,y:0},serverFx:0};
  const second={...first,id:'remote',x:348,targetX:348};
  let direction={x:1,y:0};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    input:()=>direction,network:{snapshotAt:0},performance:{now:()=>0}};
  context.traceMatchMovement=false;
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  frame();
  assert.equal(first.x,300);
  direction={x:0,y:-1};
  for(let i=0;i<8;i++)frame();
  assert.equal(first.x,300);
  assert(first.y<225);
});

test('the online mat line marks all four movement limits',()=>{
  const points=[];
  const context={pt:(x,y)=>[x,y],g:{save(){},beginPath(){},moveTo(...p){points.push(p);},
    lineTo(...p){points.push(p);},closePath(){},stroke(){},restore(){}}};
  runInNewContext(slice('function drawOnlineMatBoundary','function oldFighter'),context);
  runInNewContext('drawOnlineMatBoundary()',context);
  assert.deepEqual(points,[[55,55],[845,55],[845,445],[55,445]]);
});

test('an online fighter plants their feet if held input produces no movement',()=>{
  const player={x:300,y:250,input:{x:1,y:0}};
  const rival={x:500,y:250};
  const context={online:{},player,rival};
  runInNewContext(slice('const presentationMotion=', 'function fighter(p,i,now,motion)'),context);
  const frame=now=>runInNewContext('standingMotion(player,rival,'+now+')',context);
  frame(0);
  player.x+=3;
  assert(frame(16).stride>0);
  const phase=frame(32).phase;
  const stopped=frame(48);
  assert.equal(stopped.stride,0);
  assert.equal(stopped.phase,phase);
});

test('a live match switches away from a stalled stream before prediction runs out',()=>{
  let fallbacks=0;
  let now=199;
  const network={snapshotAt:0,matchStream:{ready:true}};
  const first={id:'local',x:300,y:250,targetX:300,targetY:250,input:{x:1,y:0},serverFx:0};
  const context={network,online:{id:'local'},state:{phase:'fight',players:[first,{...first,id:'remote',x:650,targetX:650}]},
    paused:false,traceMatchMovement:false,performance:{now:()=>now},input:()=>({x:1,y:0}),
    useMatchPolling(){fallbacks++;network.matchStream=null;}};
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  frame();
  assert.equal(fallbacks,0);
  now=201;
  frame();
  assert.equal(fallbacks,1);
  frame();
  assert.equal(fallbacks,1);
});

test('active fighters send again when a network timer misses two live intervals',()=>{
  let polls=0,cleared=0;
  const context={playing:true,online:{},ending:false,liveSnapshotInterval:50,
    network:{enabled:true,busy:false,lastPollStartedAt:100,session:8,timer:4},
    clearTimeout(id){assert.equal(id,4);cleared++;},
    onlinePoll(session){assert.equal(session,8);polls++;}
  };
  runInNewContext(slice('function keepLiveInputMoving','function smoothNetworkPositions'),context);
  const frame=now=>runInNewContext('keepLiveInputMoving('+now+')',context);
  frame(199);
  assert.equal(polls,0);
  frame(200);
  assert.equal(polls,1);
  assert.equal(cleared,1);
  context.network.busy=true;
  frame(400);
  assert.equal(polls,1);
  context.network.busy=false;
  context.online.spectating=true;
  frame(500);
  assert.equal(polls,1);
});

test('every arrow and release can replace a stuck direction without cancelling taps',()=>{
  const requests=[];
  const context={AbortController,AbortSignal,performance,online:{matchId:3},network:{requestNumber:0,pending:[{kind:'tap',source:'touch'}]},
    movementReplyLimit:220,networkRequest(action,fields,quiet,signal){
      requests.push({action,fields,signal});context.network.requestNumber++;
      return new Promise(()=>{});
    }};
  runInNewContext(slice('function stopLiveDirection','async function onlinePoll'),context);
  const send=(x,y,now)=>runInNewContext('sendLiveDirection({x:'+x+',y:'+y+'},"keyboard",false,'+now+')',context);
  runInNewContext('sendLiveCommands()',context);
  send(0,-1,0);
  send(0,-1,219);
  assert.equal(requests.length,2);
  send(0,-1,220);
  assert.equal(requests[1].signal.aborted,true);
  const directions=[[0,1],[-1,0],[1,0],[0,0]];
  directions.forEach(([x,y],i)=>send(x,y,221+i));
  for(const [i,[x,y]] of directions.entries()){
    const entry=requests[i+3].fields.entries[0];
    assert.equal(entry.x,x);
    assert.equal(entry.y,y);
  }
  assert(requests.slice(1,-1).every(request=>request.signal.aborted));
  assert.equal(requests.at(-1).signal.aborted,false);
  assert.equal(requests[0].fields.entries[0].kind,'tap');
  assert.equal(requests[0].signal.aborted,false);
});

test('a delayed position after keyboard release cannot make the fighter shoot forward',()=>{
  const first={id:'local',x:300,y:250,targetX:480,targetY:250,input:{x:0,y:0},serverFx:0};
  const second={...first,id:'remote',x:700,targetX:700};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    traceMatchMovement:false,input:()=>({x:0,y:0}),network:{snapshotAt:0},performance:{now:()=>16}};
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  runInNewContext('smoothNetworkPositions(.016)',context);
  assert(first.x>300);
  assert(first.x<=301.152+1e-9);
});

test('local prediction stays bounded through a stale snapshot and stops on release',()=>{
  for(const [x,y] of [[0,-1],[0,1],[-1,0],[1,0]]){
    const first={id:'local',x:450,y:250,targetX:450,targetY:250,input:{x,y},serverFx:0};
    const second={...first,id:'remote',x:450-y*250,y:250+x*180,targetX:450-y*250,targetY:250+x*180,input:{x:0,y:0}};
    let now=0,held=true;
    const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
      traceMatchMovement:false,input:()=>held?{x,y}:{x:0,y:0},network:{snapshotAt:0},performance:{now:()=>now}};
    runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
    const frame=()=>{now+=16;runInNewContext('smoothNetworkPositions(.016)',context);};
    for(let i=0;i<43;i++)frame();
    const lead=(first.x-450)*x+(first.y-250)*y;
    assert(lead>60&&lead<70);
    const stopped=[first.x,first.y];
    held=false;
    frame();
    assert(Math.hypot(first.x-stopped[0],first.y-stopped[1])<1e-8);
  }
});

test('the keyboard fighter eases forward while fresh server updates close a visual lead',()=>{
  const first={id:'local',x:300,y:190,targetX:300,targetY:100,serverDx:0,serverDy:10,input:{x:0,y:1},serverFx:0};
  const second={...first,id:'remote',x:650,targetX:650,input:{x:0,y:0}};
  const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
    traceMatchMovement:false,input:()=>({x:0,y:1}),network:{snapshotAt:0},performance:{now:()=>40}};
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  frame();
  assert(first.y>190&&first.y<=191.96+1e-8);
  const before=first.y;
  first.serverDy=0;
  frame();
  assert(Math.abs(first.y-before)<1e-8);
});

test('releasing any arrow stops drift even while old movement snapshots arrive',()=>{
  for(const [x,y] of [[0,-1],[0,1],[-1,0],[1,0]]){
    const first={id:'local',x:450,y:250,targetX:450,targetY:250,input:{x,y},serverFx:0};
    const second={...first,id:'remote',x:450-y*260,y:250+x*150,targetX:450-y*260,targetY:250+x*150};
    const network={snapshotAt:0,lastVisualDirection:{x,y,at:0}};
    const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
      traceMatchMovement:false,input:()=>({x:0,y:0}),network,performance:{now:()=>700}};
    runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
    first.targetX+=x*40;
    first.targetY+=y*40;
    runInNewContext('smoothNetworkPositions(.016)',context);
    assert.equal(first.x,450);
    assert.equal(first.y,250);
  }
});

test('a delayed socket position uses polling without taking key release off the live connection',()=>{
  const messages=[];
  let snapshots=0,alternateInputs=0;
  const channel={ready:true,lastMessageAt:799,socket:{readyState:1,bufferedAmount:0,send(raw){messages.push(JSON.parse(raw));}}};
  const context={channel,performance:{now:()=>1000},directionHeartbeat:105,WebSocket:{OPEN:1},online:{matchId:3},network:{requestNumber:10},
    stopLiveDirection(){},stopLiveSnapshot(){},requestLiveSnapshot(){snapshots++;},sendLiveDirection(){alternateInputs++;}};
  runInNewContext(slice('function sendDirectionOnSocket','async function onlinePoll'),context);
  runInNewContext("updateLiveMovement(channel,false,false,{x:0,y:0},'keyboard',1000)",context);
  assert.equal(snapshots,1);
  assert.equal(alternateInputs,1);
  assert.equal(messages.length,0);
});

test('ordinary update gaps do not hit a fixed movement limit during a hold or a diagonal change',()=>{
  for(const direction of [{x:1,y:0},{x:Math.SQRT1_2,y:Math.SQRT1_2}]){
    const first={id:'local',x:300+63*direction.x,y:180+63*direction.y,targetX:300,targetY:180,input:{x:1,y:0},serverFx:0};
    const second={...first,id:'remote',x:700,y:350,targetX:700,targetY:350};
    const context={online:{id:'local'},state:{phase:'fight',players:[first,second]},paused:false,
      traceMatchMovement:false,input:()=>direction,network:{snapshotAt:0},performance:{now:()=>260}};
    runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
    const before={...first};
    runInNewContext('smoothNetworkPositions(.016)',context);
    assert((first.x-before.x)*direction.x+(first.y-before.y)*direction.y>3);
  }
});

test('small position differences leave the local fighter still after release',()=>{
  const player={id:'local',x:300,y:250,targetX:306,targetY:254,input:{x:0,y:0},serverFx:0};
  const rival={...player,id:'remote',x:650,targetX:650};
  const context={online:{id:player.id},state:{phase:'fight',players:[player,rival]},paused:false,
    traceMatchMovement:false,input:()=>({x:0,y:0}),network:{snapshotAt:480,lastVisualDirection:{x:1,y:0,at:0}},
    performance:{now:()=>500}};
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  frame();
  assert.equal(player.x,300);
  assert.equal(player.y,250);
  player.targetX=340;
  frame();
  assert(player.x>300&&player.x<=301.152+1e-9);
});

test('a socket that closes during send preserves taps and falls back to HTTP',()=>{
  const requests=[];
  const socket={readyState:1,bufferedAmount:0,send(){throw new Error('socket closed during send');}};
  const context={AbortController,AbortSignal,performance,WebSocket:{OPEN:1},online:{matchId:4},onlineStatus(){},
    network:{connection:'abc',pending:[{kind:'tap',source:'touch',contestStart:1.5}],
      matchSocket:{ready:true,lastMessageAt:performance.now(),socket},liveCommandRequest:null},
    networkRequest:(...args)=>{requests.push(args);return new Promise(()=>{});}};
  runInNewContext(slice('function sendLiveCommands','function updateLiveMovement'),context);
  runInNewContext('sendLiveCommands()',context);
  assert.equal(requests.length,1);
  assert.equal(requests[0][0],'input');
  assert.deepEqual(requests[0][1].entries.map(entry=>entry.kind),['tap']);
  assert.equal(requests[0][1].entries[0].contestStart,1.5);
});

test('a socket that closes during a direction send uses the HTTP movement fallback',()=>{
  const requests=[];
  const socket={readyState:1,bufferedAmount:0,send(){throw new Error('socket closed during send');}};
  const context={performance,WebSocket:{OPEN:1},online:{matchId:4},network:{requestNumber:7,liveDirectionRequest:null,matchSocket:{
    ready:true,lastMessageAt:performance.now(),socket}},movementReplyLimit:220,
    networkRequest:(...args)=>{requests.push(args);return new Promise(()=>{});},AbortController};
  runInNewContext(slice('function stopLiveDirection','function sendLiveCommands'),context);
  runInNewContext(slice('function sendDirectionOnSocket','function updateLiveMovement'),context);
  const result=runInNewContext("sendDirectionOnSocket(network.matchSocket,{x:1,y:0},'touch')",context);
  assert.equal(result,false);
  runInNewContext("sendLiveDirection({x:1,y:0},'touch',false,performance.now())",context);
  assert.equal(requests.length,1);
  assert.equal(requests[0][1].entries[0].kind,'direction');
  assert.equal(requests[0][1].entries[0].source,'touch');
  assert.equal(requests[0][1].entries[0].x,1);
  assert.equal(requests[0][1].entries[0].y,0);
});

test('taps use the live socket when it is open and never wait on a slow request',()=>{
  const sent=[],requests=[];
  const socket={readyState:1,bufferedAmount:0,send:message=>sent.push(JSON.parse(message))};
  const context={AbortController,AbortSignal,performance,WebSocket:{OPEN:1},online:{matchId:4},
    network:{connection:'abc',pending:[],matchSocket:{ready:true,lastMessageAt:performance.now(),socket},liveCommandRequest:new Promise(()=>{})},
    networkRequest:(...args)=>{requests.push(args);return new Promise(()=>{});}};
  runInNewContext(slice('function sendLiveCommands','function updateLiveMovement'),context);
  for(let i=0;i<30;i++)context.network.pending.push({kind:'tap',source:'touch',contestStart:1.5});
  runInNewContext('sendLiveCommands()',context);
  assert.equal(requests.length,0);
  assert.equal(sent.length,2);
  assert.equal(sent[0].entries.length,24);
  assert.equal(sent[1].entries.length,6);
  assert.notEqual(sent[0].commandId,sent[1].commandId);
  assert.equal(context.network.pending.length,0);
});


test('taps bypass an open but stale socket and use the backup request path',()=>{
  const sent=[],requests=[];
  const socket={readyState:1,bufferedAmount:0,send:message=>sent.push(JSON.parse(message))};
  const context={AbortController,AbortSignal,performance,WebSocket:{OPEN:1},online:{matchId:4},onlineStatus(){},
    network:{connection:'abc',pending:[{kind:'tap',source:'touch',contestStart:1.5}],
      matchSocket:{ready:true,lastMessageAt:performance.now()-500,socket},liveCommandRequest:null},
    networkRequest:(...args)=>{requests.push(args);return new Promise(()=>{});}};
  runInNewContext(slice('function sendLiveCommands','function updateLiveMovement'),context);
  runInNewContext('sendLiveCommands()',context);
  assert.equal(sent.length,0);
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0][1].entries.map(entry=>entry.kind),['tap']);
});

test('taps from a failed request are resent once under the same batch id',async()=>{
  const requests=[];
  const context={AbortController,AbortSignal,performance,WebSocket:{OPEN:1},online:{matchId:4},onlineStatus(){},
    network:{connection:'abc',pending:[{kind:'tap',source:'touch',contestStart:2},{kind:'move',slot:1}],matchSocket:null,liveCommandRequest:null},
    networkRequest:(action,fields)=>{
      const request=Promise.reject(Error('timeout'));
      requests.push(fields);return request;
    }};
  runInNewContext(slice('function sendLiveCommands','function updateLiveMovement'),context);
  runInNewContext('sendLiveCommands()',context);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(context.network.liveCommandRequest,null);
  runInNewContext('sendLiveCommands()',context);
  assert.equal(requests.length,2);
  assert.equal(requests[1].commandId,requests[0].commandId);
  assert.deepEqual(requests[1].entries.map(entry=>entry.kind),['tap']);
  await new Promise(resolve=>setTimeout(resolve,0));
  runInNewContext('sendLiveCommands()',context);
  assert.equal(requests.length,2);
  assert.equal(context.network.retryCommand,null);
});

test('the mobile joystick keeps its first finger until release or loss of focus',()=>{
  const captured=new Set();
  const released=[];
  const events=new Map();
  const documentEvents=new Map();
  const pad={
    setPointerCapture:id=>captured.add(id),
    hasPointerCapture:id=>captured.has(id),
    releasePointerCapture:id=>captured.delete(id),
    getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})
  };
  const knob={style:{}};
  const document={hidden:false,addEventListener:(name,callback)=>documentEvents.set(name,callback)};
  const context={
    $:selector=>selector==='#joy'?pad:knob,
    playing:true,paused:false,ending:false,online:{},network:{enabled:true,matchSocket:{ready:true,lastMessageAt:100},matchStream:null},
    performance:{now:()=>100},joy:{x:0,y:0},godotTouchDirection:{x:0,y:0},input:()=>context.joy,
    addEventListener:(name,callback)=>events.set(name,callback),
    document,keys:{},clearGodotBattleMovement(){},flushKeyboardMovement(){},onlineControlSource:()=> 'touch',
    updateLiveMovement(_channel,_fresh,_streaming,direction,source){released.push([direction.x,direction.y,source]);}
  };
  runInNewContext(slice("addEventListener('blur',()=>{\n  keys={};","document.querySelectorAll('[data-quick]')"),context);
  runInNewContext(slice('function activeMovementSource()','function flushKeyboardMovement()'),context);
  const pointer=(pointerId,clientX,clientY)=>({pointerId,clientX,clientY,button:0});
  pad.onpointerdown(pointer(1,85,50));
  pad.onpointerdown(pointer(2,15,50));
  pad.onpointermove(pointer(2,15,50));
  pad.onpointerup(pointer(2,15,50));
  assert.equal(context.joy.x,1);
  assert.deepEqual([...captured],[1]);
  pad.onpointermove(pointer(1,50,15));
  assert.equal(context.joy.y,-1);
  pad.onpointercancel(pointer(1,50,15));
  assert.equal(context.joy.y,0);
  assert.equal(knob.style.transform,'translate(-50%,-50%)');
  assert.equal(context.network.touchReleasedAt,100);
  assert.deepEqual(released,[[0,0,'touch']]);
  pad.onpointerdown(pointer(3,15,50));
  document.hidden=true;
  documentEvents.get('visibilitychange')();
  assert.equal(context.joy.x,0);
  assert.equal(captured.size,0);
  pad.onpointerdown(pointer(4,85,50));
  events.get('blur')();
  assert.equal(context.joy.x,0);
  assert.equal(captured.size,0);
});

test('joystick release holds the fighter still through sideways and late server corrections',()=>{
  const player={id:'local',x:300,y:250,targetX:320,targetY:264,input:{x:1,y:0},serverFx:0};
  const rival={...player,id:'remote',x:650,targetX:650,input:{x:0,y:0}};
  let now=120;
  const network={snapshotAt:100,touchReleasedAt:100,lastVisualDirection:{x:1,y:0,at:90}};
  const context={online:{id:player.id},state:{phase:'fight',players:[player,rival]},
    paused:false,traceMatchMovement:false,input:()=>({x:0,y:0}),network,performance:{now:()=>now}};
  runInNewContext(slice('function smoothNetworkPositions','function applyNetworkView'),context);
  const frame=()=>runInNewContext('smoothNetworkPositions(.016)',context);
  frame();
  assert.deepEqual([player.x,player.y],[300,250]);
  now=900;
  player.input.x=0;
  player.targetX=312;
  player.targetY=259;
  frame();
  assert.deepEqual([player.x,player.y],[300,250]);
  player.targetX=350;
  frame();
  assert(player.x>300);
});

test('accepted keyboard and touch taps get local feedback without changing the server score',()=>{
  const left={};
  const player={id:'local'};
  const feedback=[],sent=[];
  const context={
    playing:true,ending:false,paused:false,versus:false,online:{id:player.id},
    state:{players:[player],contest:{attackTaps:2}},document:{getElementById:()=>null},
    $:()=>left,showTapInput:button=>feedback.push(button),
    onlineAction(action,fields){sent.push([action,fields.source]);return sent.length<=2;}
  };
  runInNewContext(slice('function tapFor(','for(const [id,player] of'),context);
  context.tapFor(player,'keyboard');
  context.tapFor(player,'touch');
  context.tapFor(player,'touch');
  assert.deepEqual(sent,[['tap','keyboard'],['tap','touch'],['tap','touch']]);
  assert.deepEqual(feedback,[left,left]);
  assert.equal(context.state.contest.attackTaps,2);
});

test('an older submission snapshot cannot rewind the paired animation',()=>{
  const context={};
  runInNewContext(slice('function pairedProgress(','function paired(p,b,now)'),context);
  assert.equal(context.pairedProgress(2,4,{start:10},{start:10,progress:.7}),.7);
  assert.equal(context.pairedProgress(2,4,{start:14},{start:10,progress:.7}),.5);
});

test('a recovered socket carries the retry using the original tap batch ID',()=>{
  const sent=[];
  const entry={kind:'tap',source:'touch',contestStart:2};
  const context={performance:{now:()=>100},WebSocket:{OPEN:1},online:{matchId:4},
    network:{pending:[],retryCommand:{commandId:'phone-3',entries:[entry],until:150},
      matchSocket:{ready:true,lastMessageAt:100,socket:{readyState:1,bufferedAmount:0,send:value=>sent.push(JSON.parse(value))}}}};
  runInNewContext(slice('function sendLiveCommands(','function sendDirectionOnSocket('),context);
  context.sendLiveCommands();
  context.sendLiveCommands();
  assert.equal(context.network.retryCommand,null);
  assert.deepEqual(sent,[{action:'input',matchId:4,commandId:'phone-3',entries:[entry]}]);
});

test('paired armbar grip stays on the rendered wrist for differently sized fighters',()=>{
  const frame={
    A:{hands:[[0,0,0],[0,0,0]],elbows:[[0,0,0],[0,0,0]]},
    B:{hands:[[0,0,0],[8,10,10]]},af:0,ar:0,bf:0,br:0,aa:0,ba:0
  };
  const context={mix:(from,to,weight)=>from.map((value,index)=>value+(to[index]-value)*weight)};
  runInNewContext(slice('function armbarContact(','const mountClip='),context);
  context.armbarContact(frame,1,true,{build:2,height:.8},{build:1.5,height:1.2});
  assert.deepEqual(frame.A.hands.map(hand=>hand.map(Math.round)),[[4,9,16],[9,12,16]]);
  assert.ok(frame.A.elbows[0][2]>0&&frame.A.elbows[0][2]<frame.A.hands[0][2]);
});

test('the live socket limits repeated held directions but sends a reversal and release immediately',()=>{
  let now=0;
  const messages=[];
  const channel={ready:true,lastMessageAt:0,socket:{readyState:1,bufferedAmount:0,send:raw=>messages.push(JSON.parse(raw))}};
  const context={directionHeartbeat:105,performance:{now:()=>now},WebSocket:{OPEN:1},
    online:{matchId:7},network:{requestNumber:0}};
  runInNewContext(slice('function sendDirectionOnSocket','function updateLiveMovement'),context);
  const move=x=>context.sendDirectionOnSocket(channel,{x,y:0},'touch');
  assert.equal(move(1),true);
  now=50;
  assert.equal(move(1),true);
  assert.equal(messages.length,1);
  now=105;
  move(1);
  move(-1);
  move(0);
  assert.deepEqual(messages.map(message=>message.entries[0]),[
    {kind:'direction',source:'touch',x:1,y:0},
    {kind:'direction',source:'touch',x:1,y:0},
    {kind:'direction',source:'touch',x:-1,y:0},
    {kind:'direction',source:'touch',x:0,y:0}
  ]);
  assert.deepEqual(messages.map(message=>message.directionSequence),[1,2,3,4]);
});

test('mixed live transports cannot overwrite a newer match snapshot with an older one',()=>{
  const network={};
  const context={network};
  runInNewContext(slice('function acceptMatchSnapshot','function closeMatchStream'),context);
  assert.equal(context.acceptMatchSnapshot({serverSnapshotAt:1250}),true);
  assert.equal(context.acceptMatchSnapshot({serverSnapshotAt:1210}),false);
  assert.equal(context.acceptMatchSnapshot({serverSnapshotAt:1260}),true);
  assert.equal(network.lastServerSnapshotAt,1260);
});


test('keyboard keyup and focus loss immediately flush the combined stop direction',()=>{
  assert.match(html,/keys\[map\[e\.key\]\]=false;flushLiveDirection\(activeMovementSource\(\)\);flushKeyboardMovement\(\)/);
  assert.match(html,/resetJoystick\(\);\s*flushLiveDirection\(activeMovementSource\(\)\);\s*flushKeyboardMovement\(\)/);
  const sent=[];
  const context={
    keys:{l:false,r:false,u:false,d:false},joystickPointer:null,joystickSource:null,godotTouchDirection:{x:0,y:0},godotTouchDirection:{x:0,y:0},
    onlineControlSource:()=>'keyboard',network:{enabled:true,matchSocket:{ready:true,lastMessageAt:100},matchStream:null},
    playing:true,online:{spectating:false},ending:false,performance:{now:()=>110},
    input:()=>({x:0,y:0}),updateLiveMovement:(channel,fresh,streaming,direction,source,now)=>{
      sent.push({channel,fresh,streaming,direction,source,now});
    }
  };
  runInNewContext(slice('function activeMovementSource()','function flushKeyboardMovement()'),context);
  runInNewContext('flushLiveDirection(activeMovementSource())',context);
  assert.equal(sent.length,1);
  assert.deepEqual({...sent[0].direction},{x:0,y:0});
  assert.equal(sent[0].source,'keyboard');
  assert.equal(sent[0].fresh,true);
});

test('mobile joystick release immediately sends zero unless keyboard input remains held',()=>{
  const sent=[];
  const context={
    keys:{l:false,r:false,u:false,d:false},joystickPointer:null,joystickSource:null,godotTouchDirection:{x:0,y:0},
    onlineControlSource:()=>'touch',network:{enabled:true,matchSocket:{ready:true,lastMessageAt:100},matchStream:null},
    playing:true,online:{spectating:false},ending:false,performance:{now:()=>110},
    input:()=>({x:0,y:0}),updateLiveMovement:(channel,fresh,streaming,direction,source)=>{
      sent.push({direction,source});
    }
  };
  runInNewContext(slice('function activeMovementSource()','function flushKeyboardMovement()'),context);
  runInNewContext('flushLiveDirection(activeMovementSource())',context);
  assert.deepEqual({...sent[0].direction},{x:0,y:0});
  assert.equal(sent[0].source,'touch');
  context.keys.r=true;
  context.input=()=>({x:1,y:0});
  runInNewContext('flushLiveDirection(activeMovementSource())',context);
  assert.deepEqual({...sent[1].direction},{x:1,y:0});
  assert.equal(sent[1].source,'keyboard');
});
