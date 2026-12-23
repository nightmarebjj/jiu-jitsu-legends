import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

test('opponents increase sprawl priority after repeated takedown attempts',()=>{
  const player=R.fighter('player','Player',400,250,10,false);
  const bot=R.fighter('bot','Rival',470,250,10,true);
  R.balanceBot(bot,20);
  const state=R.create(player,bot,{mode:'quick',duration:90});
  state.time=5;
  const sprawl=R.moves.find(move=>move.name==='Sprawl');
  const baseline=R.botMovePriority(state,bot,sprawl);

  state.contestHistory=[
    {attacker:'player',kind:'throw',move:'Double Leg'},
    {attacker:'player',kind:'throw',move:'Single Leg'},
    {attacker:'player',kind:'throw',move:'Double Leg'}
  ];
  const adapted=R.botMovePriority(state,bot,sprawl);
  assert.ok(adapted>baseline,'the bot should recognize repeated takedown attempts');
  assert.ok(Math.abs((adapted-baseline)-2.3)<1e-9,'three recent takedowns should add a measured defensive priority bonus');
});

test('opponents do not receive an adaptive takedown bonus from unrelated submissions',()=>{
  const player=R.fighter('player','Player',400,250,10,false);
  const bot=R.fighter('bot','Rival',470,250,10,true);
  R.balanceBot(bot,20);
  const state=R.create(player,bot,{mode:'quick',duration:90});
  state.time=5;
  const sprawl=R.moves.find(move=>move.name==='Sprawl');
  const baseline=R.botMovePriority(state,bot,sprawl);
  state.contestHistory=[
    {attacker:'player',kind:'sub',move:'Armbar'},
    {attacker:'player',kind:'sub',move:'Triangle'}
  ];
  assert.equal(R.botMovePriority(state,bot,sprawl),baseline);
});
