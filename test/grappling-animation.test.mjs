import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('Knee Slice has a paired multi-stage pass animation ending in the live position',()=>{
  const clip=html.match(/const kneeSliceClip=\[([\s\S]*?)\n\];/);
  assert.ok(clip,'Knee Slice animation clip should exist');
  assert.equal((clip[1].match(/K\(/g)||[]).length,5,'the pass should have five animation beats');
  assert.match(html,/'Knee Slice':kneeSliceClip/,'the move must use its dedicated clip');
  assert.match(html,/if\(m\.name==='Pass Guard'\|\|m\.name==='Knee Slice'\)\{position\(s,p,'side control'\);points=3;\}/,
    'the animation and authoritative scoring must settle in side control');
});

test('Knee on Belly has a stable top-and-bottom pose and a paired entry animation',()=>{
  assert.match(html,/const kneeBellyTop=\{hip:/,'top fighter pose should be defined');
  assert.match(html,/const kneeBellyBottom=\{hip:/,'bottom fighter pose should be defined');
  assert.match(html,/case 'knee on belly':f=K\(0,kneeBellyTop,kneeBellyBottom/,
    'the renderer must recognize the persistent knee-on-belly position');
  const clip=html.match(/const kneeOnBellyClip=\[([\s\S]*?)\n\];/);
  assert.ok(clip,'Knee on Belly animation clip should exist');
  assert.equal((clip[1].match(/K\(/g)||[]).length,5,'the transition should have five animation beats');
  assert.match(html,/'Knee on Belly':kneeOnBellyClip/,'the move must use its dedicated clip');
});

test('all new paired animation clips are wired into the shared contact renderer',()=>{
  const clips=html.match(/const clips=\{([\s\S]*?)\};/);
  assert.ok(clips);
  for(const name of ['Knee Slice','Knee on Belly'])assert.match(clips[1],new RegExp("'"+name+"':"));
});

test('Technical Stand uses a dedicated five-beat stand-up sequence instead of the generic armbar fallback',()=>{
  const clip=html.match(/const escapeClip=\[([\s\S]*?)\n\];/);
  assert.ok(clip,'technical stand-up clip should exist');
  assert.equal((clip[1].match(/K\(/g)||[]).length,5);
  assert.match(html,/'Technical Stand':escapeClip/);
});
