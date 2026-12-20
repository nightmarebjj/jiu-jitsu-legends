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
