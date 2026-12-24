import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('championship arena includes layered 3D perspective architecture',()=>{
  assert.match(html,/tiered stands, side galleries, trusses and hanging banners/);
  assert.match(html,/for\(let row=0;row<5;row\+\+\)/);
  assert.match(html,/Receding side galleries and their support columns/);
  assert.match(html,/Roof trusses converge above the far end/);
  assert.match(html,/Championship banners hang in front of the upper galleries/);
  assert.match(html,/function rig\(p,i,now,override=\{\}\)/);
  assert.match(html,/function paintFighterSurfaces\(surfaces\)/);
});
