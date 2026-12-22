import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('live submission panel shows tap count and technique-adjusted leverage',()=>{
  assert.match(html,/const submission=contest\\.kind==='sub'/);
  assert.match(html,/const attackEfficiency=submission\\?\\.25\\+1\\.1\\*setup\\.quality:1/);
  assert.match(html,/const defenseEfficiency=submission\\?1\\.7-\\.9\\*setup\\.quality:1/);
  assert.match(html,/ours\\+' taps · '\\+oursEffective\\.toFixed\\(1\\)\\+' leverage'/);
  assert.match(html,/theirs\\+' taps · '\\+theirsEffective\\.toFixed\\(1\\)\\+' leverage'/);
  assert.match(html,/100\\*oursEffective\\/total/);
});
