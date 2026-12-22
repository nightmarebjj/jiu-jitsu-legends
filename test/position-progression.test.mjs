import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

test('Knee on Belly unlocks at level four and transitions from side control',()=>{
  const top=R.fighter('top','Top',400,250,4);
  const bottom=R.fighter('bottom','Bottom',450,250,4);
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.position='side control';
  state.top=top.id;
  assert.equal(R.moves[23].name,'Knee on Belly');
  assert.equal(R.eligible(state,top,R.moves[23]),true);
  state.position='half guard';
  assert.equal(R.eligible(state,top,R.moves[23]),false);
  state.position='side control';
  state.top=bottom.id;
  assert.equal(R.eligible(state,top,R.moves[23]),false);
});

test('a successful Knee on Belly earns two points and opens mount and back-take progressions',()=>{
  const top=R.fighter('top','Top',400,250,4);
  const bottom=R.fighter('bottom','Bottom',450,250,4);
  top.loadout=[23,3,4,5,6,7,11,18,19,20];
  top.ground=bottom.ground=999;
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position='side control';
  state.top=top.id;
  assert.equal(R.act(state,top,0),true);
  for(let i=0;i<5;i++)R.tapContest(state,top);
  R.tick(state,2.5);
  assert.equal(state.position,'knee on belly');
  assert.equal(top.points,2);
  assert.equal(R.eligible(state,top,R.moves[19]),true);
  assert.equal(R.eligible(state,top,R.moves[20]),true);
});
