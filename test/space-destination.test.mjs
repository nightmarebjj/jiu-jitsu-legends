import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('space destination provides playable lunar samples and launches Orbital Gym',()=>{
  assert.match(html,/LUNAR EXPLORATION/);
  assert.match(html,/COLLECT NEARBY SAMPLE/);
  assert.match(html,/Lunar samples collected:/);
  assert.match(html,/challengeGym\('orbital-gym'\)/);
  assert.match(html,/world-moon-complete/);
  assert.match(html,/missionAlreadyComplete/);
  assert.match(html,/ORBITAL GYM ATTEMPT USED/);
  assert.doesNotMatch(html,/More space activities are coming in the next world-building pass/);
  assert.doesNotMatch(html,/fight and one-time rating reward are being connected next/);
});
