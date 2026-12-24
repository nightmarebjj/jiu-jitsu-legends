import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('lobby opens a walkable academy with keyboard and touch movement',()=>{
  assert.match(html,/id="exploreGym"[^>]*>Explore the Gym/);
  assert.match(html,/function gymWalk\(\)/);
  assert.match(html,/aria-label="Movement joystick"/);
  assert.match(html,/gym3d-shell/);
  assert.match(html,/function project\(x,y,z\)/);
  assert.match(html,/function avatar\(/);
  assert.match(html,/keys\.add\(k\)/);
  assert.match(html,/pointerdown/);
  assert.match(html,/gym-position/);
  assert.match(html,/id="gymOnline"/);
  assert.match(html,/camera\.x/);
});

test('gym stations connect to the existing game modes and customization screens',()=>{
  for(const station of ['Training Mats','Locker Room','Championship Board','Fighter Studio','Coach Corner']){
    assert.ok(html.includes(station),station+' station is missing');
  }
  assert.match(html,/START SPARRING/);
  assert.match(html,/OPEN MOVE LOCKER/);
  assert.match(html,/VIEW CAREER &amp; RIVALS|VIEW CAREER & RIVALS/);
});


test('gym station proximity opens a touch-friendly destination popup',()=>{
  assert.match(html,/id="gymStationPopup"[^>]*hidden/);
  assert.match(html,/id="gymStationGo"/);
  assert.match(html,/popup\.hidden=false/);
  assert.match(html,/STATION AVAILABLE/);
});

test('gym movement maps arrow up and down in the corrected direction',()=>{
  assert.match(html,/keys\\.has\\('arrowdown'\\)\\?1:0[\\s\\S]*keys\\.has\\('arrowup'\\)\\?1:0/);
});

test('the three unwanted standalone training buttons are removed while Explore the Gym remains',()=>{
  assert.match(html,/id="exploreGym"/);
  assert.doesNotMatch(html,/id="help"/);
  assert.doesNotMatch(html,/id="defenseTraining"/);
  assert.doesNotMatch(html,/id="groundTraining"/);
});

test('online room menu displays all four requested room choices',()=>{
  for(const label of ['Only You','Everyone Online','Friends That Are Online','Start a Private Room']){
    assert.ok(html.includes(label),label+' choice is missing');
  }
});


test('Open Mat is the entry point for online play',()=>{
  assert.match(html,/name:'Open Mat',description:'Join online players for live matches and open mat sessions\.',x:3,z:-5,action:'PLAY ONLINE',run:\(\)=>openNetworkLobby\(\)/);
  assert.match(html,/OPEN MAT · ONLINE PLAY/);
});

test('all gym station markers display a floating name and description plaque',()=>{
  assert.match(html,/Floating 3D-style wayfinding plaques/);
  assert.match(html,/s\.description\|\|s\.action/);
  for(const name of ['Main Mat','Open Mat','Locker Room','Championship Board','Fighter Studio','Coach Corner','Strength Area']){
    assert.ok(html.includes("name:'"+name+"'"),name+' description plaque source is missing');
  }
});
