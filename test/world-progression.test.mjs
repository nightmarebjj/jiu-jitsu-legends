import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('gym challenges are temporarily disabled while the spawn gym remains available',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/id="exploreGym"[^>]*>Explore the Gym/);
  assert.match(html,/function gymWalk\(startAt=null\)/);
  assert.match(html,/function drawNeighborhoodDojo\(x,z\)/);
  assert.match(html,/drawNeighborhoodDojo\(0,66\)/);
  assert.doesNotMatch(html,/startNeighborhoodDojoChallenge/);
  assert.doesNotMatch(html,/world-gym-start/);
  assert.doesNotMatch(html,/world-gym-finish/);
  assert.doesNotMatch(html,/GYM CHALLENGES/);
  assert.doesNotMatch(html,/CHALLENGE GYM/);
});

test('the Neighborhood Dojo remains a non-challenge town location',()=>{
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  assert.match(html,/name:'NEIGHBORHOOD DOJO',[\s\S]*?action:'VISIT'/);
  assert.match(html,/gym challenges are currently disabled/i);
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
