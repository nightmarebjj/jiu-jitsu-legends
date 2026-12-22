import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)[0].slice(8,-9);
const context={};
runInNewContext(source,context);
const R=context.Roll;

function setup(position,top=true){
  const player=R.fighter('player','Player',400,250,100,false,Array.from({length:25},(_,i)=>i));
  const rival=R.fighter('rival','Rival',448,250,100,false,Array.from({length:25},(_,i)=>i));
  const state=R.create(player,rival,{mode:'quick',duration:90});
  state.phase='fight';
  state.time=10;
  state.position=position;
  state.top=top?'player':'rival';
  player.energy=rival.energy=100;
  player.cd=rival.cd=player.lock=rival.lock=0;
  return {state,player,rival};
}

test('position-specific transitions cannot be triggered from the wrong side or position',()=>{
  const cases=[
    ['Pass Guard','standing',true,false],['Pass Guard','closed guard',false,false],
    ['Pass Guard','closed guard',true,true],['Pass Guard','half guard',true,true],
    ['Knee Slice','open guard',true,false],['Knee Slice','half guard',true,true],
    ['Sweep','closed guard',true,false],['Sweep','closed guard',false,true],
    ['Knee on Belly','side control',true,true],['Knee on Belly','mount',true,false],
    ['Mount','side control',true,true],['Mount','side control',false,false],
    ['Back Take','mount',true,true],['Back Take','open guard',true,false],
    ['Reguard','side control',false,true],['Reguard','side control',true,false],
    ['Reguard','knee on belly',false,true],['Reguard','mount',false,false]
  ];
  for(const [name,position,top,expected] of cases){
    const {state,player}=setup(position,top);
    const move=R.moves.find(item=>item.name===name);
    assert.equal(R.eligible(state,player,move),expected, name+' from '+(top?'top ':'bottom ')+position);
  }
});

test('throws are standing-only and escapes cannot be farmed from standing',()=>{
  for(const position of ['closed guard','open guard','half guard','side control','mount','back control','knee on belly']){
    const {state,player}=setup(position,true);
    for(const move of R.moves.filter(item=>item.kind==='throw')){
      assert.equal(R.eligible(state,player,move),false,move.name+' must not throw from '+position);
    }
  }
  const standing=setup('standing',true);
  assert.equal(R.eligible(standing.state,standing.player,R.moves.find(m=>m.name==='Escape')),false);
  assert.equal(R.eligible(standing.state,standing.player,R.moves.find(m=>m.name==='Technical Stand')),false);
});

test('all scoring and submission techniques have a dedicated paired animation clip',()=>{
  const clipBlock=html.match(/const clips=\{([^}]+)\};/);
  assert.ok(clipBlock,'paired animation clip registry exists');
  const names=new Set([...clipBlock[1].matchAll(/'([^']+)':/g)].map(match=>match[1]));
  for(const move of R.moves.filter(item=>['throw','sub','position'].includes(item.kind))){
    assert.ok(names.has(move.name),'missing dedicated grappling clip for '+move.name);
  }
});

test('AI urgently prioritizes escaping dominant bottom positions',()=>{
  const {state,player}=setup('mount',false);
  const escape=R.moves.find(m=>m.name==='Escape');
  const reguard=R.moves.find(m=>m.name==='Reguard');
  const armbar=R.moves.find(m=>m.name==='Armbar');
  assert(R.botMovePriority(state,player,escape)>R.botMovePriority(state,player,armbar));
  assert(R.botMovePriority(state,player,reguard)>R.botMovePriority(state,player,armbar));
});

test('AI reduces expensive attacks when stamina is depleted',()=>{
  const {state,player}=setup('standing',true);
  const throwMove=R.moves.find(m=>m.name==='Double Leg');
  player.energy=100;
  const fresh=R.botMovePriority(state,player,throwMove);
  player.energy=12;
  const tired=R.botMovePriority(state,player,throwMove);
  assert(tired<fresh,'low stamina should reduce expensive attack priority');
});

test('every move is checked against every top/bottom grappling position',()=>{
  const positions=['standing','closed guard','open guard','half guard','side control','mount','back control','knee on belly'];
  for(const position of positions){
    for(const top of [true,false]){
      const {state,player}=setup(position,top);
      for(const move of R.moves){
        let expected=false;
        if(move.kind==='block'||move.kind==='dodge')expected=position==='standing';
        else if(move.kind==='escape')expected=position!=='standing';
        else if(move.kind==='throw')expected=position==='standing';
        else if(move.name==='Pass Guard')expected=top&&['closed guard','half guard','open guard'].includes(position);
        else if(move.name==='Knee Slice')expected=top&&['closed guard','half guard'].includes(position);
        else if(move.name==='Sweep')expected=!top&&position.includes('guard');
        else if(move.name==='Knee on Belly')expected=top&&position==='side control';
        else if(move.name==='Reguard')expected=!top&&(position==='side control'||position==='knee on belly');
        else if(move.name==='Mount')expected=top&&(position==='side control'||position==='knee on belly');
        else if(move.name==='Back Take')expected=top&&['mount','side control','knee on belly'].includes(position);
        else if(move.kind==='sub')expected=R.submissionQuality(state,player,move)>0;
        assert.equal(R.eligible(state,player,move),expected,
          move.name+' eligibility at '+(top?'top ':'bottom ')+position);
      }
    }
  }
});


test('Sweep and Pass Guard use distinct position-specific technique quality',()=>{
  const sweep=R.moves.find(move=>move.name==='Sweep');
  const pass=R.moves.find(move=>move.name==='Pass Guard');
  for(const [position,quality] of [['closed guard',.86],['half guard',.8],['open guard',.68]]){
    const {state,player,rival}=setup(position,false);
    assert.equal(R.contestSetup(state,player,rival,sweep).quality,quality,
      'Sweep quality from bottom '+position);
  }
  for(const [position,quality] of [['closed guard',.61],['half guard',.73],['open guard',.88]]){
    const {state,player,rival}=setup(position,true);
    assert.equal(R.contestSetup(state,player,rival,pass).quality,quality,
      'Pass Guard quality from top '+position);
  }
});
