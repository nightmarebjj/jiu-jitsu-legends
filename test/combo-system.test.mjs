import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

function match(){
  const player=R.fighter('player','Player',400,250,10,false);
  const opponent=R.fighter('opponent','Opponent',450,250,10,false);
  const state=R.create(player,opponent,{mode:'quick',duration:90});
  state.time=10;
  return {player,opponent,state,move:R.moves.find(item=>item.name==='Double Leg')};
}

test('two consecutive successful exchanges build a combo and improve follow-up quality',()=>{
  const {player,opponent,state,move}=match();
  const baseline=R.contestSetup(state,player,opponent,move);
  state.contestHistory=[
    {attacker:'player',attackWon:true,resolvedAt:6},
    {attacker:'player',attackWon:true,resolvedAt:8}
  ];
  const combo=R.contestSetup(state,player,opponent,move);
  assert.equal(combo.combo,2);
  assert.ok(combo.quality>baseline.quality);
  assert.ok(Math.abs(combo.quality-baseline.quality-.07)<1e-9);
});

test('a failed exchange or opponent action breaks the combo chain',()=>{
  const {player,opponent,state,move}=match();
  state.contestHistory=[
    {attacker:'player',attackWon:true,resolvedAt:7},
    {attacker:'opponent',attackWon:true,resolvedAt:9}
  ];
  assert.equal(R.contestSetup(state,player,opponent,move).combo,0);
  state.contestHistory=[
    {attacker:'player',attackWon:true,resolvedAt:7},
    {attacker:'player',attackWon:false,resolvedAt:9}
  ];
  assert.equal(R.contestSetup(state,player,opponent,move).combo,0);
});

test('combo momentum expires after eight seconds',()=>{
  const {player,opponent,state,move}=match();
  state.contestHistory=[
    {attacker:'player',attackWon:true,resolvedAt:1},
    {attacker:'player',attackWon:true,resolvedAt:2}
  ];
  assert.equal(R.contestSetup(state,player,opponent,move).combo,0);
});
