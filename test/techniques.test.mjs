import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

test('Knee Slice is a level-three top-player option from closed or half guard',()=>{
  const top=R.fighter('top','Top',400,250,3);
  const bottom=R.fighter('bottom','Bottom',450,250,3);
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.position='half guard';
  state.top=top.id;
  assert.equal(R.moves[22].name,'Knee Slice');
  assert.equal(R.eligible(state,top,R.moves[22]),true);
  state.top=bottom.id;
  assert.equal(R.eligible(state,top,R.moves[22]),false);
  state.top=top.id;
  state.position='mount';
  assert.equal(R.eligible(state,top,R.moves[22]),false);
});

test('a successful Knee Slice advances half guard to side control for three points',()=>{
  const top=R.fighter('top','Top',400,250,3);
  const bottom=R.fighter('bottom','Bottom',450,250,3);
  top.loadout=[22,3,4,5,6,7,11,18,19,20];
  top.ground=bottom.ground=999;
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position='half guard';
  state.top=top.id;
  assert.equal(R.act(state,top,0),true);
  assert.equal(state.contest.move,'Knee Slice');
  for(let i=0;i<5;i++)R.tapContest(state,top);
  R.tick(state,2.5);
  assert.equal(state.position,'side control');
  assert.equal(state.top,top.id);
  assert.equal(top.points,3);
});
