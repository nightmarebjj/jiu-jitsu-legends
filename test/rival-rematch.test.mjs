import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('career rivalries offer a rematch against the current top rival',()=>{
  assert.match(html,/REMATCH '\\+safeOnlineText\\(rivals\\[0\\]\\[0\\]\\)/);
  assert.match(html,/\$\('#rematchRival'\)\.onclick=\(\)=>/);
  assert.match(html,/if\(opponent\)opponent\.name=rivals\[0\]\[0\]/);
});
