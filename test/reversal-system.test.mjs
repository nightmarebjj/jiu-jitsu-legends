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
  state.phase='fight';state.time=10;state.phase='fight';
  const move=R.moves.findIndex(item=>item.name==='Double Leg');
  return {player,opponent,state,move};
}

test('a defended attack gives the defender a five-second reversal window',()=>{
  const {player,opponent,state,move}=match();
  player.counterUntil=15;
  player.counterAgainst=opponent.id;
  assert.equal(R.quick(state,player,move),true);
  assert.equal(state.contest.attackBonus,1.75);
  assert.equal(player.counterUntil,0);
  assert.ok(state.events.some(event=>event.text.includes('REVERSAL')));
});

test('reversal bonus cannot be used after expiry or against another opponent',()=>{
  {
    const {player,state,move}=match();
    player.counterUntil=9;
    player.counterAgainst='opponent';
    assert.equal(R.quick(state,player,move),true);
    assert.equal(state.contest.attackBonus,0);
  }
  {
    const {player,state,move}=match();
    player.counterUntil=20;
    player.counterAgainst='someone-else';
    assert.equal(R.quick(state,player,move),true);
    assert.equal(state.contest.attackBonus,0);
  }
});

test('AI prioritizes a counter attack during its reversal window',()=>{
  const bot=R.fighter('bot','Atlas',400,250,10,true);
  const player=R.fighter('player','Player',450,250,10,false);
  const state=R.create(bot,player,{mode:'quick',duration:90});
  state.time=10;
  const takedown=R.moves.find(item=>item.name==='Double Leg');
  const baseline=R.botMovePriority(state,bot,takedown);
  bot.counterUntil=15;
  bot.counterAgainst=player.id;
  const ready=R.botMovePriority(state,bot,takedown);
  assert.ok(Math.abs(ready-baseline-2.8)<1e-9);
});

test('winning a real defense contest grants the defender a five-second counter window',()=>{
  const {player,opponent,state,move}=match();
  assert.equal(R.quick(state,player,move),true);
  const contest=state.contest;
  contest.defenseTaps=1;
  state.time=contest.at;
  R.advanceContest(state);
  assert.equal(opponent.counterUntil,state.time+5);
  assert.equal(opponent.counterAgainst,player.id);
  assert.ok(state.events.at(-1).text.includes('COUNTER WINDOW'));
  assert.equal(state.contestHistory.at(-1).counterGranted,true);
  assert.equal(state.contestHistory.at(-1).counterEndsAt,state.time+5);
});
