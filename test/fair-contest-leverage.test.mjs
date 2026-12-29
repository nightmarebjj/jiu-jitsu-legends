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


test('a tied score is decided by the higher match-wide clicks per minute in every mode',()=>{
  for(const mode of ['quick','tournament']){
    const first=R.fighter('first','Fast Clicker',400,250,5);
    const second=R.fighter('second','Slow Clicker',450,250,5);
    const state=R.create(first,second,{mode,duration:60});
    state.phase='fight';
    state.time=63;
    state.remaining=0;
    state.contestHistory=[
      {attacker:'first',attackTaps:24,defenseTaps:8,duration:3.5},
      {attacker:'second',attackTaps:4,defenseTaps:12,duration:3.5}
    ];
    R.tick(state,.01);
    assert.equal(state.winner,'first');
    assert.match(state.decision,/Clicks per minute/);
    assert.match(state.decision,/CPM/);
  }
});

test('equal CPM preserves tournament overtime while unconfigured quick matches remain draws',()=>{
  const first=R.fighter('first','First',400,250,5);
  const second=R.fighter('second','Second',450,250,5);
  const tiedContest=[{attacker:'first',attackTaps:10,defenseTaps:10,duration:3.5,quality:1,attackScore:10,defenseScore:10},{attacker:'second',attackTaps:10,defenseTaps:10,duration:3.5,quality:1,attackScore:10,defenseScore:10}];
  const state=R.create(first,second,{mode:'tournament',duration:60,drawWinner:'second'});
  state.phase='fight';
  state.time=63;
  state.remaining=0;
  state.contestHistory=tiedContest;
  R.tick(state,.01);
  assert.equal(state.winner,null);
  assert.equal(state.overtime,true);
  assert.equal(state.remaining,15);
  state.time=78.1;
  state.remaining=0;
  R.tick(state,.01);
  assert.equal(state.winner,'second');
  const noFallback=R.create(R.fighter('a','A',400,250,5),R.fighter('b','B',450,250,5),{mode:'quick',duration:60});
  noFallback.phase='fight';
  noFallback.time=63;
  noFallback.remaining=0;
  noFallback.contestHistory=tiedContest;
  R.tick(noFallback,.01);
  assert.equal(noFallback.winner,'draw');
});
