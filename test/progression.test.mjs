import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const start=html.indexOf('const careerAchievements=');
const end=html.indexOf('function normalizeProfile',start);
const context={};
runInNewContext(html.slice(start,end),context);

test('career achievements unlock once, award coins, and retain their IDs',()=>{
  const profile={wins:50,matches:100,submissions:25,streak:10,stage:100,championships:1,gymRep:1000,coins:0,achievements:[]};
  const earned=context.evaluateAchievements(profile,21);
  assert.equal(earned.length,16);
  assert.equal(profile.achievements.length,16);
  assert.equal(profile.coins,5750);
  assert.equal(context.evaluateAchievements(profile,21).length,0);
  assert.equal(profile.coins,5750);
});

test('achievement thresholds do not unlock early and old profiles are supported',()=>{
  const profile={wins:0,matches:0,submissions:0,streak:0,stage:1,coins:0};
  const earned=context.evaluateAchievements(profile,1);
  assert.equal(earned.length,0);
  assert.equal(profile.achievements.length,0);
  profile.wins=1;
  const first=context.evaluateAchievements(profile,1);
  assert.deepEqual(Array.from(first,item=>item.id),['first-win']);
  assert.equal(profile.coins,100);
});
