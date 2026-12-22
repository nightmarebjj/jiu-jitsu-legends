import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

function armbarContest(position){
  const attacker=R.fighter('attacker','Attacker',400,250,5);
  const defender=R.fighter('defender','Defender',450,250,5);
  attacker.loadout=[3,4,5,6,7,11,18,19,20,21];
  const state=R.create(attacker,defender,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position=position;
  state.top=attacker.id;
  assert.equal(R.act(state,attacker,0),true);
  for(let i=0;i<3;i++){R.tapContest(state,attacker);R.tapContest(state,defender);}
  R.tick(state,3.6);
  return state;
}

test('submission position quality changes the result even with identical tap counts',()=>{
  const mount=armbarContest('mount');
  const halfGuard=armbarContest('half guard');
  assert.equal(mount.contestHistory[0].attackTaps,3);
  assert.equal(mount.contestHistory[0].defenseTaps,3);
  assert.equal(halfGuard.contestHistory[0].attackTaps,3);
  assert.equal(halfGuard.contestHistory[0].defenseTaps,3);
  assert.equal(mount.contestHistory[0].quality,1);
  assert.equal(halfGuard.contestHistory[0].quality,.3);
  assert.equal(mount.contestHistory[0].attackWon,true);
  assert.equal(halfGuard.contestHistory[0].attackWon,false);
});

test('submission contest history exposes positional efficiency and effective scores',()=>{
  const state=armbarContest('mount');
  const result=state.contestHistory[0];
  assert.ok(Math.abs(result.attackEfficiency-1.35)<1e-9);
  assert.ok(Math.abs(result.defenseEfficiency-.8)<1e-9);
  assert.ok(Math.abs(result.attackScore-5.05)<1e-9);
  assert.ok(Math.abs(result.defenseScore-2.4)<1e-9);
});

test('a bottom player cannot armbar an opponent who has mount control',()=>{
  const top=R.fighter('top','Top',400,250,5);
  const bottom=R.fighter('bottom','Bottom',450,250,5);
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.position='mount';
  state.top=top.id;
  assert.equal(R.eligible(state,bottom,R.moves[3]),false);
});

test('a poor-position submission can lose despite twice as many attack taps',()=>{
  const attacker=R.fighter('attacker','Attacker',400,250,5);
  const defender=R.fighter('defender','Defender',450,250,5);
  attacker.loadout=[3,4,5,6,7,11,18,19,20,21];
  const state=R.create(attacker,defender,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position='half guard';
  state.top=attacker.id;
  assert.equal(R.act(state,attacker,0),true);
  for(let i=0;i<6;i++)R.tapContest(state,attacker);
  for(let i=0;i<3;i++)R.tapContest(state,defender);
  R.tick(state,3.6);
  const result=state.contestHistory[0];
  assert.equal(result.attackTaps,6);
  assert.equal(result.defenseTaps,3);
  assert.equal(result.attackWon,false);
});
