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
