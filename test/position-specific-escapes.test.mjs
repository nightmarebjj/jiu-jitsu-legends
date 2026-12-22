import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

function escapeFrom(position){
  const top=R.fighter('top','Top',400,250,5);
  const bottom=R.fighter('bottom','Bottom',450,250,5);
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position=position;
  state.top=top.id;
  assert.equal(R.act(state,bottom,5),true);
  const quality=state.contest.setup.quality;
  for(let i=0;i<6;i++)R.tapContest(state,bottom);
  R.tick(state,2.6);
  return {state,top,bottom,quality};
}

test('mount escape recovers half guard and back escape recovers half guard',()=>{
  for(const position of ['mount','back control']){
    const {state,top,quality}=escapeFrom(position);
    assert.equal(state.position,'half guard');
    assert.equal(state.top,top.id);
    assert.ok(quality<.65,'dominant positions should make escape setup difficult');
  }
});

test('knee-on-belly escape recovers open guard while side-control escape recovers half guard',()=>{
  const knee=escapeFrom('knee on belly');
  assert.equal(knee.state.position,'open guard');
  assert.equal(knee.state.top,knee.top.id);
  const side=escapeFrom('side control');
  assert.equal(side.state.position,'half guard');
  assert.equal(side.state.top,side.top.id);
});

test('escape animation selection uses distinct five-beat clips for major bottom positions',()=>{
  for(const name of ['sideEscapeClip','mountEscapeClip','backEscapeClip','kneeBellyEscapeClip']){
    const clip=html.match(new RegExp('const '+name+'=\\[([\\s\\S]*?)\\n\\];'));
    assert.ok(clip,name+' should exist');
    assert.equal(clip[1].split('K(').length-1,4,name+' should have four transitions');
  }
  assert.match(html,/escapeClipsByPosition\[a\.previousPosition\]/);
  assert.ok(html.includes("m.kind==='escape'?1.35:.65"),'escape animation should remain visible long enough to read its sequence');
});
