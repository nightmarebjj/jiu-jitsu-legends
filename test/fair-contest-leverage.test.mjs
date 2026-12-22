import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

function passContest(position){
  const attacker=R.fighter('attacker','Attacker',400,250,5);
  const defender=R.fighter('defender','Defender',450,250,5);
  const passId=R.moves.findIndex(move=>move.name==='Pass Guard');
  attacker.loadout=[passId,4,5,6,7,11,18,19,20,21];
  const state=R.create(attacker,defender,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position=position;
  state.top=attacker.id;
  assert.equal(R.act(state,attacker,0),true);
  R.tapContest(state,attacker);
  R.tapContest(state,defender);
  R.tick(state,2.6);
  return state.contestHistory[0];
}

test('guard-pass clicks use positional leverage instead of raw tap equality',()=>{
  const poor=passContest('closed guard');
  const strong=passContest('open guard');
  assert.equal(poor.quality,.61);
  assert.equal(strong.quality,.88);
  assert.equal(poor.attackTaps,1);
  assert.equal(poor.defenseTaps,1);
  assert.equal(strong.attackTaps,1);
  assert.equal(strong.defenseTaps,1);
  assert.equal(poor.attackWon,false);
  assert.equal(strong.attackWon,true);
  assert.ok(poor.defenseScore>poor.attackScore);
  assert.ok(strong.attackScore>strong.defenseScore);
});

test('every timed contest stores technique efficiency and effective leverage',()=>{
  const result=passContest('open guard');
  assert.ok(result.attackEfficiency>1);
  assert.ok(result.defenseEfficiency<1);
  assert.ok(Number.isFinite(result.attackScore));
  assert.ok(Number.isFinite(result.defenseScore));
  assert.ok(html.includes("ours+' taps · '+oursEffective.toFixed(1)+' leverage'"));
  assert.ok(html.includes("theirs+' taps · '+theirsEffective.toFixed(1)+' leverage'"));
});
