import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMultiplayer } from '../multiplayer.mjs';

test('Neighborhood Dojo stays locked until Creek Crossing is completed',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/id:'neighborhood-dojo',name:'Neighborhood Dojo',difficulty:1,required:1/);
  const game=createMultiplayer({});
  const player=game.register('Progression Tester');

  assert.throws(
    ()=>game.dispatch(player.token,{action:'world-gym-start',gymId:'neighborhood-dojo'}),
    /complete more obstacles to unlock this gym/i
  );

  game.dispatch(player.token,{action:'world-obstacle',id:'creek-crossing'});
  assert.doesNotThrow(
    ()=>game.dispatch(player.token,{action:'world-gym-start',gymId:'neighborhood-dojo'})
  );
  assert.throws(
    ()=>game.dispatch(player.token,{action:'world-gym-start',gymId:'neighborhood-dojo'}),
    /only get one challenge at this gym/i
  );
});

test('all five expedition routes use physical Three.js obstacle courses',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/function runCourse\(id\)\{const course=courses\.find\(c=>c\.id===id\);if\(course\)runPhysicalCourse\(course\);\}/);
  assert.match(html,/window\.jjCreateCreekCourse=function\(canvas,callbacks=\{\},courseId='creek-crossing'\)/);
  assert.match(html,/new THREE\.WebGLRenderer\(\{canvas,antialias:true,alpha:false\}\)/);
  for(const id of ['creek-crossing','forest-course','mountain-climb','wilderness-gauntlet','launch-site-course']){
    assert.ok(html.includes("'"+id+"':{"),id+' is missing a physical course layout');
  }
  assert.match(html,/function surfaceAt\(x,z\)/);
  assert.match(html,/callbacks\.onComplete\?\.\(\)/);
  assert.match(html,/data-creek-move="forward"/);
  assert.match(html,/data-creek-move="back"/);
});

test('world gym wins do not award player rating; first-time boss wins award rating once',()=>{
  let time=0;
  const game=createMultiplayer({},{now:()=>time});
  const player=game.register('Boss Tester');
  const send=(action,extra={})=>game.dispatch(player.token,{action,...extra});
  send('world-obstacle',{id:'creek-crossing'});
  send('world-gym-start',{gymId:'neighborhood-dojo'});
  time+=20001;
  const afterGym=send('world-gym-finish',{gymId:'neighborhood-dojo',result:'win'});
  assert.equal(afterGym.me.rating,0);
  const first=send('campaign-boss-win',{rank:100});
  assert.equal(first.me.rating,1050);
  assert.deepEqual(first.me.bossAwards,['campaign-boss-100']);
  const replay=send('campaign-boss-win',{rank:100});
  assert.equal(replay.me.rating,1050);
  assert.throws(()=>send('campaign-boss-win',{rank:101}),/completed boss levels/i);
  const deleted=send('delete-account');
  assert.deepEqual(deleted,{deleted:true});
  assert.throws(()=>game.dispatch(player.token,{action:'poll'}),/reconnect/i);
});

test('deleting a world removes only its account and preserves opponents earned rating and win credit',()=>{
  let time=0;
  const saved=[];
  const game=createMultiplayer({}, {now:()=>time,store:data=>saved.push(structuredClone(data))});
  const winner=game.register('Winner');
  const deleted=game.register('World To Delete');
  const send=(player,action,extra={})=>game.dispatch(player.token,{action,...extra});
  send(winner,'host',{mode:'quick',inputMode:'mixed'});
  const room=send(deleted,'join',{code:send(winner,'poll').room.code}).room;
  send(winner,'ready',{ready:true,loadout:[0,3,4,5,6,7,11,18,19,20]});
  send(deleted,'ready',{ready:true,loadout:[0,3,4,5,6,7,11,18,19,20]});
  send(deleted,'leave');
  const result=send(winner,'poll');
  assert.equal(result.me.wins,1);
  assert.equal(result.me.rating,1012);
  const ratingBeforeDelete=result.me.rating;
  assert.deepEqual(send(deleted,'delete-account'),{deleted:true});
  const after=send(winner,'poll');
  assert.equal(after.me.rating,ratingBeforeDelete);
  assert.equal(after.me.wins,1);
  assert.equal(after.leaderboard.some(row=>row.name==='World To Delete'),false);
  assert.equal(after.leaderboard.find(row=>row.name==='Winner').rating,ratingBeforeDelete);
  assert.equal(saved.at(-1).accounts.some(row=>row.id===deleted.id),false);
  assert.ok(saved.at(-1).accounts.some(row=>row.id===winner.id&&row.wins===1&&row.rating===ratingBeforeDelete));
});
