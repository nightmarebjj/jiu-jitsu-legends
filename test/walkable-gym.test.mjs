import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

test('lobby opens a walkable academy with keyboard and touch movement',()=>{
  assert.match(html,/id="exploreGym"[^>]*>Explore the Gym/);
  assert.match(html,/function gymWalk\(startAt=null\)/);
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
  assert.match(html,/keys\.has\('w'\)\?1:0[\s\S]*keys\.has\('s'\)\?1:0[\s\S]*keys\.has\('arrowup'\)\?1:0[\s\S]*keys\.has\('arrowdown'\)\?1:0/);
});

test('outdoor free roam has a persistent black-fog map limited to twice eyesight',()=>{
  assert.match(html,/id="gymWorldMap" class="gym3d-map"/);
  assert.match(html,/const radius=24,cell=4/);
  assert.match(html,/mapCtx\.fillStyle='#05080d'/);
  assert.match(html,/exploredMapStorageKey/);
  assert.match(html,/Math\.hypot\(wx-player\.x,wz-player\.z\)<=radius/);
  assert.match(html,/EXPLORED · 48m/);
  assert.match(html,/Math\.abs\(wx\)<10&&wz>58&&wz<74\?'#496b9b'/);
});

test('the three unwanted standalone training buttons are removed while Explore the Gym remains',()=>{
  assert.match(html,/id="exploreGym"/);
  assert.doesNotMatch(html,/id="help"/);
  assert.doesNotMatch(html,/id="defenseTraining"/);
  assert.doesNotMatch(html,/id="groundTraining"/);
});

test('online room menu offers joining public rooms and existing private rooms without hosting',()=>{
  for(const label of ['Everyone Online','Friends That Are Online','Have a Room Code','Join Private Room']){
    assert.ok(html.includes(label),label+' choice is missing');
  }
  assert.doesNotMatch(html,/Only You|Start a Private Room/);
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


test('free roam expands from the academy into a walkable outdoor neighborhood',()=>{
  assert.match(html,/function drawOutdoor\(\)/);
  assert.match(html,/function outside\(\)/);
  assert.match(html,/player\.x=Math\.max\(-105/);
  assert.match(html,/player\.z=Math\.max\(-100/);
  assert.match(html,/TOWN ROAD/);
  assert.match(html,/NEIGHBORHOOD PARK/);
});

test('the neighborhood includes walkable furnished house interiors and a usable exit door',()=>{
  for(const home of ['YOUR HOUSE','OAK HOUSE','BLUE HOUSE','BRICK HOUSE','RANCH HOUSE','MODERN HOUSE']){
    assert.ok(html.includes("name:'"+home+"'"),home+' is missing');
  }
  assert.match(html,/function openHouse\(h\)/);
  assert.match(html,/function leaveHouse\(\)/);
  assert.match(html,/function drawInterior\(\)/);
  assert.match(html,/interiorHouse\?\[\{name:'Front Door'/);
  assert.match(html,/EXIT HOUSE/);
  assert.match(html,/LIVING ROOM/);
  assert.match(html,/TROPHY SPACE/);
  assert.match(html,/if\(interiorHouse\)\{drawInterior\(\);return;\}/);
  assert.match(html,/if\(interiorHouse\)\{const nx=/);
});

test('free-roam graphics render at high DPI with improved lighting and detailed characters',()=>{
  assert.match(html,/renderScale=Math\.min\(2\.25/);
  assert.match(html,/ctx\.setTransform\(renderScale,0,0,renderScale,0,0\)/);
  assert.match(html,/function avatar\(/);
  assert.match(html,/const sun=ctx\.createRadialGradient/);
  assert.match(html,/const lamp=ctx\.createRadialGradient/);
});

test('home furniture blocks walking through it and supports usable interactions',()=>{
  assert.match(html,/const interiorBlocks=\[/);
  assert.match(html,/interiorBlocks\.some\(o=>Math\.abs\(nx-o\.x\)/);
  for(const action of ['SIT DOWN','WATCH TV','OPEN FRIDGE','REST','VIEW TROPHIES']){
    assert.ok(html.includes("action:'"+action+"'"),action+' interaction is missing');
  }
  assert.match(html,/homeActivity=/);
});

test('playground is an interactive three-activity challenge with a coin reward',()=>{
  assert.match(html,/function openPlaygroundActivity\(\)/);
  assert.match(html,/Build momentum: 0\/5/);
  assert.match(html,/Take your turn down the slide/);
  assert.match(html,/Reach the top: 0\/3/);
  assert.match(html,/profile\.coins=\(profile\.coins\|\|0\)\+25/);
  assert.doesNotMatch(html,/More playground games are coming/);
});

test('neighborhood residents have walking routes and talk interactions',()=>{
  for(const person of ['MAYA','COACH RIVERA','LEO','SAM','JORDAN','MR. PARK']){
    assert.ok(html.includes("name:'"+person+"'"),person+' is missing');
  }
  assert.match(html,/waypoints:/);
  assert.match(html,/function talkTo\(person\)/);
  assert.match(html,/TALK AGAIN/);
  assert.match(html,/person\.x\+=dx\/len/);
});

test('neighborhood cars accelerate, steer smoothly, collide safely, and exit beside the vehicle',()=>{
  assert.match(html,/speed:0,color:/);
  assert.match(html,/const throttle=/);
  assert.match(html,/driving\.speed\+=\(target-driving\.speed\)/);
  assert.match(html,/steer\*dt\*1\.85\*steeringScale/);
  assert.match(html,/houses\.some\(h=>Math\.abs\(nx-h\.x\)<7/);
  assert.match(html,/cars\.some\(c=>c!==driving&&Math\.hypot\(nx-c\.x,nz-c\.z\)<3\.1\)/);
  assert.match(html,/driving\.x\+Math\.cos\(driving\.yaw\)\*2\.6/);
});

test('car interaction enters the active free-roam loop instead of cleaning it up',()=>{
  assert.match(html,/function visit\(s\)\{if\(!s\|\|!active\)return;if\(s\.houseInterior\|\|s\.vehicle\|\|s\.dojo\)\{s\.run\(\);return;\}cleanup\(\);s\.run\(\);\}/);
  assert.match(html,/action:'DRIVE',vehicle:true,run:\(\)=>\{driving=c;driving\.speed=0/);
  assert.match(html,/closest\.distance<5\.8\?choices\.find/);
});

test('near-camera world geometry uses a safer clip distance and follow distance',()=>{
  assert.match(html,/const NEAR_CLIP=\.22/);\n  assert.match(html,/polygon clipping trims only the hidden portions/);
  assert.match(html,/scale=Math\.min\(100,560\/Math\.max\(NEAR_CLIP,dep\)\)/);
  assert.match(html,/function cameraDepth\(v\)/);
  assert.match(html,/visible:dep>NEAR_CLIP/);
});


test('driving camera stays far enough behind the car to keep close vehicle geometry in view',()=>{
  assert.match(html,/camera\.z=player\.z\+Math\.cos\(camera\.yaw\)\*\(driving\?11\.5:7\)/);
});


test('houses have separate collision-ready wall faces and a real front doorway opening',()=>{
  const start=html.indexOf('function drawHouse(h)');
  const end=html.indexOf('function drawCar(c)',start);
  const house=html.slice(start,end);
  assert.match(house,/box\(x-5\.32,\.12,z,\.26,4\.25,7\.9,wall\)/);
  assert.match(house,/box\(x\+5\.32,\.12,z,\.26,4\.25,7\.9,wall\)/);
  assert.match(house,/box\(x-3\.12,\.12,z-3\.82,4\.66,4\.25,\.26,wall\)/);
  assert.match(house,/box\(x\+3\.12,\.12,z-3\.82,4\.66,4\.25,\.26,wall\)/);
  assert.match(house,/box\(x,2\.45,z-3\.82,1\.58,1\.92,\.26,wall\)/);
  assert.doesNotMatch(house,/box\(x,\.12,z,10\.9,4\.25,7\.9/);
});
