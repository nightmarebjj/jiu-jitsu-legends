import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('higher-level AI opponents receive Knee Slice, Knee on Belly, and Reguard',()=>{
  assert.match(html,/if\(b\.level>=3&&!b\.loadout\.includes\(22\)\)b\.loadout\.push\(22\)/);
  assert.match(html,/if\(b\.level>=4&&!b\.loadout\.includes\(23\)\)b\.loadout\.push\(23\)/);
  assert.match(html,/if\(b\.level>=3&&!b\.loadout\.includes\(24\)\)b\.loadout\.push\(24\)/);
});

test('AI scores Knee Slice by positional context and pressure passers value advancement',()=>{
  assert.match(html,/if\(m\.name==='Knee Slice'\)value\+=s\.position==='half guard'\?2\.4/);
  assert.match(html,/\['Pass Guard','Knee Slice','Knee on Belly','Mount'\]\.includes\(m\.name\)/);
  assert.match(html,/if\(m\.name==='Reguard'\)value\+=!top\?4\.5:0/);
  assert.match(html,/const variance=\.12\+2\.6\*\(1-skill\)/);
});
