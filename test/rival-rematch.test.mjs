import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('career rivalries offer a rematch against the current top rival',()=>{
  assert.ok(html.includes("REMATCH '+safeOnlineText(rivals[0][0])"));
  assert.ok(html.includes("$('#rematchRival').onclick=()=>"));
  assert.ok(html.includes("if(opponent)opponent.name=rivals[0][0]"));
});
