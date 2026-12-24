import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('lobby exposes separate fundamentals, defense, and ground training entries',()=>{
  assert.match(html,/id="help"[^>]*>Fundamentals Training/);
  assert.match(html,/id="defenseTraining"[^>]*>Defense &amp; Reversals/);
  assert.match(html,/id="groundTraining"[^>]*>Ground Game Lab/);
});

test('defense training keeps the low-level AI active and teaches counter windows',()=>{
  assert.match(html,/function startLocal\(training=false,trainingFocus='fundamentals'\)/);
  assert.match(html,/if\(training&&trainingFocus!=='defense'\)b\.bot=false/);
  assert.match(html,/DEFENSE DRILL · Let Atlas approach/);
  assert.match(html,/REVERSAL WINDOW · Counter now/);
});
