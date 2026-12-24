import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('the lobby keeps the three removed standalone training entries out',()=>{
  assert.doesNotMatch(html,/id="help"/);
  assert.doesNotMatch(html,/id="defenseTraining"/);
  assert.doesNotMatch(html,/id="groundTraining"/);
  assert.match(html,/id="exploreGym"/);
});

test('defense training keeps the low-level AI active and teaches counter windows',()=>{
  assert.match(html,/function startLocal\(training=false,trainingFocus='fundamentals'\)/);
  assert.match(html,/if\(training&&trainingFocus!=='defense'\)b\.bot=false/);
  assert.match(html,/DEFENSE DRILL · Let Atlas approach/);
  assert.match(html,/REVERSAL WINDOW · Counter now/);
});
