import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('higher-level AI opponents receive Knee Slice and Knee on Belly in their move pool',()=>{
  assert.match(html,/if\(b\.level>=3&&!b\.loadout\.includes\(22\)\)b\.loadout\.push\(22\)/,
    'level-three opponents should be able to attempt Knee Slice');
  assert.match(html,/if\(b\.level>=4&&!b\.loadout\.includes\(23\)\)b\.loadout\.push\(23\)/,
    'level-four opponents should be able to attempt Knee on Belly');
  assert.match(html,/if\(b\.level>=3&&!b\.loadout\.includes\(24\)\)b\.loadout\.push\(24\)/,
    'level-three opponents should be able to recover guard with Reguard');
});

test('campaign AI values the new positional attacks and pressure passers favor Knee Slice',()=>{
  assert.match(html,/const improvesAttack=m\.name==='Pass Guard'\|\|m\.name==='Knee Slice'\|\|m\.name==='Knee on Belly'/,
    'the AI should recognize the new techniques as useful positional progress');
  assert.match(html,/if\(p\.style==='Pressure passer'&&m\.name==='Knee Slice'\)value\+=1\.5/,
    'pressure-passer opponents should favor the Knee Slice');
  assert.match(html,/if\(m\.name==='Reguard'&&!top\)value\+=2\.5/,
    'the AI should prioritize recovering guard when underneath');
});
