import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const rules={};
runInNewContext(source,rules);
const {Roll:R}=rules;

test('guided match uses the real takedown and tap rules before turning the AI loose',()=>{
  const player=R.fighter('me','Player',350,250);
  const rival=R.fighter('bot','Atlas',535,250);
  const state=R.create(player,rival);
  const practice={phase:'move',lastContest:0};
  const tips=[];
  const context={
    R,state,practice,$:()=>null,setPracticeTip:tip=>tips.push(tip),
    coach:tip=>tips.push(tip),document:{querySelector:()=>null,querySelectorAll:()=>[]}
  };
  runInNewContext(html.slice(html.indexOf('function guidePractice('),html.indexOf('function frame(now){')),context);
  function step(count){
    for(let i=0;i<count;i++){
      context.guidePractice(player,rival,.025);
      R.tick(state,.025);
    }
  }
  step(126);
  assert.match(tips.at(-1),/Move toward/);
  player.input.x=1;
  step(26);
  player.input.x=0;
  assert.match(tips.at(-1),/in range/);
  assert.equal(R.quick(state,player,0),true);
  step(85);
  assert.equal(state.contestHistory.at(-1).attackWon,false);
  assert.match(tips.at(-1),/Atlas defended/);
  step(30);
  assert.equal(R.quick(state,player,0),true);
  assert.equal(R.tapContest(state,player),true);
  assert.equal(R.tapContest(state,player),true);
  step(85);
  assert.equal(state.contestHistory.at(-1).attackWon,true);
  assert.equal(state.position,'half guard');
  assert.equal(player.points,2);
  assert.equal(practice.phase,'position');
  step(300);
  assert.equal(practice.phase,'finish');
  assert.equal(rival.bot,true);
  assert.ok(state.remaining<=35);
  assert.match(tips.at(-1),/Finish the fight/);
});
