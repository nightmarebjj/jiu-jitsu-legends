import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('lobby opens a walkable academy with keyboard and touch movement',()=>{
  assert.match(html,/id="exploreGym"[^>]*>Explore the Gym/);
  assert.match(html,/function gymWalk\(\)/);
  assert.match(html,/aria-label="Movement controls"/);
  assert.match(html,/held\.add\(k\)/);
  assert.match(html,/pointerdown/);
});

test('gym stations connect to the existing game modes and customization screens',()=>{
  for(const station of ['Training Mats','Locker Room','Championship Board','Fighter Studio','Coach Corner']){
    assert.ok(html.includes(station),station+' station is missing');
  }
  assert.match(html,/START SPARRING/);
  assert.match(html,/OPEN MOVE LOCKER/);
  assert.match(html,/VIEW CAREER &amp; RIVALS|VIEW CAREER & RIVALS/);
});
