import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('Rear Naked Choke uses a staged back-control hand-fighting animation',()=>{
  const clip=html.match(/const rearNakedChokeClip=\[([\s\S]*?)\n\];/);
  assert.ok(clip,'dedicated rear naked choke clip should exist');
  assert.equal((clip[1].match(/K\(/g)||[]).length+1,5,'the choke should progress through five beats including its initial back-control pose');
  assert.match(html,/'Rear Naked Choke':rearNakedChokeClip/,
    'the move should be wired into the shared paired renderer');
  assert.match(clip[1],/rearNakedChokeFight/,
    'the defender should visibly hand-fight during the finish');
  assert.doesNotMatch(html,/a\.move==='Rear Naked Choke'\?\[groundFrame/,
    'the old static-pose override should not bypass the clip');
});
