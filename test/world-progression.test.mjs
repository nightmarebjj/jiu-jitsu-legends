import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMultiplayer } from '../multiplayer.mjs';

test('Neighborhood Dojo stays locked until Creek Crossing is completed',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/id:'neighborhood-dojo',name:'Neighborhood Dojo',difficulty:1,rating:20,required:1/);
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

test('the first Neighborhood Dojo is a physical outdoor building with a door-triggered challenge',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/function drawNeighborhoodDojo\(x,z\)/);
  assert.match(html,/drawNeighborhoodDojo\(0,66\)/);
  assert.match(html,/name:'NEIGHBORHOOD DOJO',[\s\S]*?action:'CHALLENGE GYM'/);
  assert.match(html,/startNeighborhoodDojoChallenge/);
  assert.match(html,/world-gym-start/);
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
