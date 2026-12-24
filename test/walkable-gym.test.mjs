import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('lobby opens a walkable academy with keyboard and touch movement',()=>{
  assert.match(html,/id="exploreGym"[^>]*>Explore the Gym/);
  assert.match(html,/function gymWalk\(\)/);
  assert.match(html,/aria-label="Movement joystick"/);
  assert.match(html,/gym3d-shell/);
  assert.match(html,/function project\(x,y,z\)/);
  assert.match(html,/function avatar\(/);
  assert.match(html,/keys\.add\(k\)/);
  assert.match(html,/pointerdown/);
  assert.match(html,/gym-position/);
  assert.match(html,/id="gymOnline"/);
  assert.match(html,/camera\.x/);
});

test('gym stations connect to the existing game modes and customization screens',()=>{
  for(const station of ['Training Mats','Locker Room','Championship Board','Fighter Studio','Coach Corner']){
    assert.ok(html.includes(station),station+' station is missing');
  }
  assert.match(html,/START SPARRING/);
  assert.match(html,/OPEN MOVE LOCKER/);
  assert.match(html,/VIEW CAREER &amp; RIVALS|VIEW CAREER & RIVALS/);
});
