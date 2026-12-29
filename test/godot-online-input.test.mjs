import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const host = readFileSync(new URL('../public/battle/host.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const battlePage = readFileSync(new URL('../public/battle/index.html', import.meta.url), 'utf8');

test('the 3D battle host keeps bridged keyboard directions through every match frame', () => {
  const advances = [];
  const published = [];
  const joystick = { x: 0, y: 0 };
  const match = {
    phase: 'fight', time: 4, remaining: 86, position: 'standing', top: 'local',
    winner: null, finish: null, events: [], contest: null,
    players: [
      { id: 'local', name: 'You', x: 300, y: 250, angle: 0, energy: 100, max: 100, points: 0, loadout: [] },
      { id: 'rival', name: 'Rival', x: 600, y: 250, angle: Math.PI, energy: 100, max: 100, points: 0, loadout: [] }
    ]
  };
  const app = {
    isOnline: () => true,
    getMatch: () => match,
    getLocalPlayer: () => match.players[0],
    getJoystickInput: () => ({ x: joystick.x, y: joystick.y }),
    setGodotDirection: (x, y, source) => published.push({ x, y, source }),
    advanceMatch: (dt, x, y, source) => {
      advances.push({ dt, x, y, source });
      return match;
    },
    isSpectating: () => false
  };
  const window = { parent: { JJLApp: app, Roll: { moves: [] } }, addEventListener() {} };
  const document = { addEventListener() {} };
  runInNewContext(host, {
    window, document, localStorage: { getItem: () => null, setItem() {} },
    JSON, Math, Number, String, Set, Map
  });

  window.JJL.setMovementKey('w', true);
  window.JJL.step(1 / 60, 0, 0);
  assert.deepEqual(published.at(-1), { x: 0, y: -1, source: 'keyboard' });

  window.JJL.setMovementKey('w', false);
  window.JJL.step(1 / 60, 0, 0);
  assert.deepEqual(published.at(-1), { x: 0, y: 0, source: '' });

  window.JJL.setMovementKey('arrowright', true);
  window.JJL.step(1 / 60, 0, 0);
  assert.deepEqual(published.at(-1), { x: 1, y: 0, source: 'keyboard' });
  assert.equal(advances.length, 0);
  assert(published.length >= 3);
});

test('the live page relays parent-window movement keys into the embedded 3D fight', () => {
  assert.match(page, /function relayGodotMovementKey\(event,pressed\)/);
  assert.match(page, /addEventListener\('keydown',onGodotBattleKeyDown,true\)/);
  assert.match(page, /addEventListener\('keyup',onGodotBattleKeyUp,true\)/);
  assert.match(page, /contentWindow\?\.JJL\?\.setMovementKey\(key,pressed\)/);
  assert.match(page, /contentWindow\?\.JJL\?\.clearMovementKeys\(\)/);
  assert.match(page, /godotFrame\.src='battle\/index\.html\?inputbridge=20261228'/);
  assert.match(battlePage, /host\.js\?online-input-bridge-20261228/);
});


test('campaign joystick input is accepted immediately by the embedded arena bridge', () => {
  const advances = [];
  const joystick = { x: 0.75, y: -0.5 };
  const match = {
    phase: 'fight', time: 4, remaining: 86, position: 'standing', top: 'local',
    winner: null, finish: null, events: [], contest: null,
    players: [
      { id: 'local', name: 'You', x: 300, y: 250, angle: 0, energy: 100, max: 100, points: 0, loadout: [] },
      { id: 'rival', name: 'Rival', x: 600, y: 250, angle: Math.PI, energy: 100, max: 100, points: 0, loadout: [] }
    ]
  };
  const app = {
    isOnline: () => false,
    getMatch: () => match,
    getLocalPlayer: () => match.players[0],
    getJoystickInput: () => ({ ...joystick }),
    advanceMatch: (dt, x, y, source) => {
      advances.push({ dt, x, y, source });
      return match;
    },
    isSpectating: () => false
  };
  const window = { parent: { JJLApp: app, Roll: { moves: [] } }, addEventListener() {} };
  const document = { addEventListener() {} };
  runInNewContext(host, {
    window, document, localStorage: { getItem: () => null, setItem() {} },
    JSON, Math, Number, String, Set, Map
  });

  window.JJL.step(1 / 60, 0, 0);
  assert.equal(advances.length, 1);
  assert.equal(advances[0].x, 0.75);
  assert.equal(advances[0].y, -0.5);
  assert.equal(advances[0].source, 'touch');
});

test('campaign joystick remains visible above the iframe and campaign input is not disabled', () => {
  assert.match(page, /:not\(#godotLeave\):not\(#moveDock\)\{display:none!important\}/);
  assert.match(page, /#match\.godot-battle-active:not\(\.godot-online-fight\)>#moveDock\{\s*display:block!important/);
  assert.match(page, /function startGodotBattle\(\)\{\s*stopGodotBattle\(\);\s*\/\/ Campaign is a local match too; keep touch controls enabled\.\s*playing=true;/);
  assert.match(page, /e\.preventDefault\?\.\(\);\s*joystickPointer=e\.pointerId;/);
});
