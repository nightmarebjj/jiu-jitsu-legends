import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

test('Reguard is a bottom-player escape from side control and knee on belly only',()=>{
  const top=R.fighter('top','Top',400,250,3);
  const bottom=R.fighter('bottom','Bottom',450,250,3);
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.position='side control';
  state.top=top.id;
  assert.equal(R.moves[24].name,'Reguard');
  assert.equal(R.eligible(state,bottom,R.moves[24]),true);
  assert.equal(R.eligible(state,top,R.moves[24]),false);
  state.position='knee on belly';
  assert.equal(R.eligible(state,bottom,R.moves[24]),true);
  state.position='mount';
  assert.equal(R.eligible(state,bottom,R.moves[24]),false);
});

test('a successful Reguard recovers open guard without awarding takedown points',()=>{
  const top=R.fighter('top','Top',400,250,3);
  const bottom=R.fighter('bottom','Bottom',450,250,3);
  bottom.loadout=[24,3,4,5,6,7,11,18,19,20];
  bottom.ground=top.ground=999;
  const state=R.create(top,bottom,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=4;
  state.position='side control';
  state.top=top.id;
  assert.equal(R.act(state,bottom,0),true);
  assert.equal(state.contest.move,'Reguard');
  for(let i=0;i<5;i++)R.tapContest(state,bottom);
  R.tick(state,2.5);
  assert.equal(state.position,'open guard');
  assert.equal(state.top,top.id);
  assert.equal(bottom.points||0,0);
});

test('Reguard has a dedicated five-beat paired animation wired to the renderer',()=>{
  const clip=html.match(/const reguardClip=\[([\s\S]*?)\n\];/);
  assert.ok(clip);
  assert.equal((clip[1].match(/K\(/g)||[]).length,4);
  assert.match(html,/'Reguard':reguardClip/);
});
