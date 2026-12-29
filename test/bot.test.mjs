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
  const bot=R.fighter('bot','Rival',400,350,1,true);
  R.balanceBot(bot,20,[],[]);
  bot.think=1000;
  const state=R.create(player,bot,{mode:'quick',duration:90});
  state.time=3.1;
  const before=Math.hypot(bot.x-player.x,bot.y-player.y);
  R.tick(state,.016);
  const after=Math.hypot(bot.x-player.x,bot.y-player.y);
  assert(after<before,'the bot should actively close a long starting distance');
  assert.notEqual(bot.x,400,'the bot should move toward the player while circling');
});

test('bots tap faster even before player click pace is calibrated',()=>{
  const bot={rank:12,campaign:{playerCpm:0}};
  const timing=R.botTapTiming(bot,.7,0,.8,2,false);
  assert.ok(timing.interval<=1/4.9,'bot tap interval should reflect the faster baseline rate');
});

test('calibrated bots target a clear but capped edge over player click pace',()=>{
  const bot={rank:12,campaign:{playerCpm:120,boss:false,adjustment:0}};
  const timing=R.botTapTiming(bot,.7,0,.8,2,false);
  assert.ok(timing.limit>=5,'bot should target more taps than the four expected at 120 CPM');
  assert.ok(timing.interval>=1/12.5,'bot tap cadence must stay under the configured safety cap');
});

test('bot adjusts for positional score efficiency when defending',()=>{
  const bot={rank:20,campaign:{playerCpm:180,boss:false,adjustment:0}};
  const timing=R.botTapTiming(bot,.7,0,.8,2,true);
  assert.ok(timing.limit>=10,'defending bot should compensate for the player attack-efficiency advantage');
});
test('bot uses a valid recorded pace even with fewer than three samples',()=>{
  const bot=R.fighter('bot','Rival',470,250,12,true);
  R.balanceBot(bot,12,[],[{taps:8,seconds:2}]);
  assert.equal(bot.campaign.playerCpm,240,'one valid contest sample should calibrate the bot instead of leaving it at baseline');
});
