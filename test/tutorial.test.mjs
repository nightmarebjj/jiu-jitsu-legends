import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const rules={};
runInNewContext(source,rules);
const {Roll:R}=rules;

test('guided match uses the real takedown and tap rules with the regular clock and a stationary rival',()=>{
  const player=R.fighter('me','Player',350,250);
  const rival=R.fighter('bot','Atlas',535,250);
  const state=R.create(player,rival);
  const practice={};
  const tips=[];
  const context={
    R,state,practice,$:()=>null,setPracticeTip:tip=>tips.push(tip),
    coach:tip=>tips.push(tip),document:{querySelector:()=>null,querySelectorAll:()=>[]}
  };
  const guideStart=html.indexOf('function guidePractice(');
  const guideEnd=html.indexOf('function ',guideStart+20);
  assert.ok(guideStart>=0&&guideEnd>guideStart,'guide practice helper is present');
  runInNewContext(html.slice(guideStart,guideEnd)+'\nthis.guidePractice=guidePractice;',context);
  function step(count){
    for(let i=0;i<count;i++){
      context.guidePractice(player,rival);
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
  assert.match(tips.at(-1),/half guard/);
  const duration=state.duration;
  const remaining=state.remaining;
  const still=[rival.x,rival.y];
  step(300);
  assert.equal(state.duration,duration);
  assert.ok(state.remaining<remaining-7);
  assert.deepEqual([rival.x,rival.y],still);
  assert.equal(rival.bot,false);
  step(Math.ceil(state.remaining*40)+2);
  assert.equal(state.remaining,0);
  assert.equal(state.winner,player.id);
});

test('a match result cannot be overwritten by a late coaching tip',()=>{
  const overlay={innerHTML:'<h1>Training complete</h1>'};
  const context={ending:true,$:()=>overlay};
  const coachSource=html.slice(html.indexOf('let coachTimer;function coach('),html.indexOf('function me()'));
  runInNewContext(coachSource,context);
  context.coach('Fight for position.');
  assert.equal(overlay.innerHTML,'<h1>Training complete</h1>');
});
