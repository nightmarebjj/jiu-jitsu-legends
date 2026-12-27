import test from 'node:test';
import assert from 'node:assert/strict';
import { createMultiplayer } from '../multiplayer.mjs';

test('Neighborhood Dojo stays locked until Creek Crossing is completed',()=>{
  const game=createMultiplayer({});
  const player=game.register('Progression Tester');

  assert.throws(
    ()=>game.dispatch(player.token,{action:'world-gym-start',gymId:'neighborhood-dojo'}),
    /complete more obstacles to unlock this gym/i
  );

  game.dispatch(player.token,{action:'world-obstacle',id:'creek-crossing'});
  assert.doesNotThrow(
    ()=>game.dispatch(player.token,{action:'world-gym-start',gymId:'neighborhood-dojo'})
  );
  assert.throws(
    ()=>game.dispatch(player.token,{action:'world-gym-start',gymId:'neighborhood-dojo'}),
    /only get one challenge at this gym/i
  );
});
