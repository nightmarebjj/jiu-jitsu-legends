import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('live submission panel shows tap count and technique-adjusted leverage',()=>{
  assert.ok(html.includes("const submission=contest.kind==='sub'"));
  assert.ok(html.includes("const attackEfficiency=submission?.25+1.1*setup.quality:1"));
  assert.ok(html.includes("const defenseEfficiency=submission?1.7-.9*setup.quality:1"));
  assert.ok(html.includes("ours+' taps · '+oursEffective.toFixed(1)+' leverage'"));
  assert.ok(html.includes("theirs+' taps · '+theirsEffective.toFixed(1)+' leverage'"));
  assert.ok(html.includes("100*oursEffective/total"));
  assert.ok(html.includes("entry.attackScore??entry.attackTaps"));
  assert.ok(html.includes("leverage '+entry.attackScore.toFixed(1)+'–'+entry.defenseScore.toFixed(1)"));
});

test('tournament referee decisions compare technique-adjusted submission scores',()=>{
  assert.ok(html.includes("entry.kind==='sub'?(entry.attackScore??entry.attackTaps+(entry.attackBonus||0))"));
  assert.ok(html.includes("entry.kind==='sub'?(entry.defenseScore??entry.defenseTaps+(entry.defenseBonus||0))"));
});
