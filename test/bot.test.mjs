import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

test('campaign bots circle at grappling range instead of freezing face-to-face',()=>{
  const player=R.fighter('player','Player',400,250);
  const bot=R.fighter('bot','Rival',470,250,1,true);
  R.balanceBot(bot,20,[],[]);
  bot.think=1000;
  const state=R.create(player,bot,{mode:'quick',duration:90});
  state.time=3.1;
  const before={x:bot.x,y:bot.y};
  R.tick(state,.016);
  assert.notEqual(bot.y,before.y,'the bot should circle laterally at close range');
  const distance=Math.hypot(bot.x-player.x,bot.y-player.y);
  assert(distance>=69&&distance<=72, 'the bot should keep a usable grappling distance');
});

test('campaign bots close distance before switching to close-range circling',()=>{
  const player=R.fighter('player','Player',300,250);
  const bot=R.fighter('bot','Rival',500,250,1,true);
  R.balanceBot(bot,20,[],[]);
  bot.think=1000;
  const state=R.create(player,bot,{mode:'quick',duration:90});
  state.time=3.1;
  const before=Math.hypot(bot.x-player.x,bot.y-player.y);
  R.tick(state,.016);
  const after=Math.hypot(bot.x-player.x,bot.y-player.y);
  assert(after<before,'the bot should actively close a long starting distance');
  assert.notEqual(bot.y,250,'the approach should include a small angle rather than a straight-line charge');
});
