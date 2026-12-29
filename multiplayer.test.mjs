import assert from 'node:assert/strict';
import test from 'node:test';
import { createMultiplayer } from './multiplayer.mjs';

function createTestMatch(){
  let time=0;
  const R={
    moves:Array.from({length:10},()=>({})),
    fighter(id,name,x,y){
      return {id,name,x,y,input:{x:0,y:0},points:0,fx:0,ground:false,lock:false};
    },
    create(...args){
      const options=args.pop();
      return {players:args,phase:'fight',winner:null,contest:null,finish:null,
        rules:options,scoreTimes:{}};
    },
    tick(state,dt){
      for(const fighter of state.players){
        fighter.x+=fighter.input.x*100*dt;
        fighter.y+=fighter.input.y*100*dt;
      }
    }
  };
  const game=createMultiplayer(R,{now:()=>time});
  const first=game.register('First');
  const second=game.register('Second');
  const host=game.dispatch(first.token,{action:'host',mode:'quick',inputMode:'keyboard',connection:'first'});
  game.dispatch(second.token,{action:'join',code:host.room.code,connection:'second'});
  const loadout=Array.from({length:10},(_,index)=>index);
  game.dispatch(first.token,{action:'ready',loadout,connection:'first'});
  const joined=game.dispatch(second.token,{action:'ready',loadout,connection:'second'});
  const match=joined.room.liveMatch;
  const fighters=match.state.players;
  const player=fighters.find(fighter=>fighter.id===first.id);
  const rival=fighters.find(fighter=>fighter.id===second.id);
  let sequence=0;
  function sendDirection(x,y,number=sequence+1){
    sequence=Math.max(sequence,number);
    game.dispatch(first.token,{action:'input',matchId:match.id,connection:'first',
      entries:[{kind:'direction',source:'keyboard',x,y,sequence:number}]});
  }
  function advance(milliseconds){
    time+=milliseconds;
    game.tick(milliseconds/1000);
  }
  return {game,first,second,player,rival,sendDirection,advance,touchSecond(){
    game.dispatch(second.token,{action:'poll',connection:'second'});
  }};
}

test('held directional input moves continuously in all four directions for 10 seconds with delayed heartbeats',()=>{
  const directions=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}];
  for(const direction of directions){
    const match=createTestMatch();
    match.player.x=450;
    match.player.y=250;
    const startX=match.player.x;
    const startY=match.player.y;
    for(let elapsed=0;elapsed<10_000;elapsed+=25){
      if(elapsed%600===0)match.sendDirection(direction.x,direction.y);
      if(elapsed%500===0)match.touchSecond();
      match.advance(25);
    }
    const deltaX=match.player.x-startX;
    const deltaY=match.player.y-startY;
    assert.ok(deltaX*direction.x+deltaY*direction.y>900);
    assert.deepEqual(match.player.input,direction);
  }
});

test('neutral input takes effect immediately and older in-flight input cannot restore movement',()=>{
  const match=createTestMatch();
  match.sendDirection(1,0);
  match.sendDirection(0,0);
  match.sendDirection(-1,0,1);
  const stoppedX=match.player.x;
  const stoppedY=match.player.y;
  match.advance(25);
  assert.deepEqual(match.player.input,{x:0,y:0});
  assert.equal(match.player.x,stoppedX);
  assert.equal(match.player.y,stoppedY);
});

test('movement expires after one second without an accepted heartbeat',()=>{
  const match=createTestMatch();
  match.sendDirection(0,1);
  match.advance(1000);
  assert.deepEqual(match.player.input,{x:0,y:1});
  match.advance(1);
  assert.deepEqual(match.player.input,{x:0,y:0});
});

test('leaving a match clears movement for both fighters',()=>{
  const match=createTestMatch();
  match.sendDirection(1,0);
  match.game.dispatch(match.first.token,{action:'leave',connection:'first'});
  assert.deepEqual(match.player.input,{x:0,y:0});
  assert.deepEqual(match.rival.input,{x:0,y:0});
});

test('a disconnected player is forfeited and no fighter retains movement',()=>{
  const match=createTestMatch();
  match.sendDirection(0,-1);
  match.advance(25_001);
  assert.deepEqual(match.player.input,{x:0,y:0});
  assert.deepEqual(match.rival.input,{x:0,y:0});
});


test('a double-leg escape returns both fighters to standing and restores movement',()=>{
  const f=fixture(['Top fighter','Bottom fighter']);
  const [top,bottom]=f.members;
  f.open('quick','mixed');
  f.ready(top);
  const matchId=f.ready(bottom).room.liveMatch.id;
  f.step(3.1);

  const direction=(player,x)=>f.send(player,'input',{matchId,entries:[{kind:'direction',source:'keyboard',x,y:0}]});
  direction(top,1);
  direction(bottom,-1);
  f.step(.2,false);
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
