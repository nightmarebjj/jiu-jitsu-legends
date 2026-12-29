(function(root){
const moves=[
['Double Leg','stand',18,23,1.1,'throw',1],['Single Leg','stand',13,17,.8,'throw',1],['Hip Throw','stand',22,28,1.5,'throw',1],['Armbar','ground',20,30,1.4,'sub',1],['Triangle','ground',18,26,1.3,'sub',1],['Kimura','ground',16,22,1.2,'sub',1],['Sprawl','any',8,0,.8,'block',1],['Escape','ground',10,0,.8,'escape',1],['Guard Pull','stand',9,8,.8,'throw',1],['Dodge','any',9,0,.65,'dodge',1],['Ankle Pick','stand',11,19,.8,'throw',2],['Sweep','ground',12,0,1,'position',1],['Body Lock','stand',20,30,1.5,'throw',3],['Omoplata','ground',21,33,1.6,'sub',4],['Technical Stand','ground',5,0,.6,'escape',5],['Arm Drag','stand',10,18,.7,'throw',6],['Guillotine','ground',24,36,1.8,'sub',7],['Foot Sweep','stand',12,20,.9,'throw',8],['Pass Guard','ground',12,0,1.0,'position',1],['Mount','ground',12,0,1,'position',1],['Back Take','ground',15,0,1,'position',1],['Rear Naked Choke','ground',19,30,1.3,'sub',1],['Knee Slice','ground',14,0,1.1,'position',3],['Knee on Belly','ground',10,0,.9,'position',4],['Reguard','ground',11,0,1.0,'position',3]
].map((m,id)=>({id,name:m[0],phase:m[1],cost:m[2],damage:m[3],cd:m[4],kind:m[5],level:m[6]}));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function fighter(id,name,x,y,level=1,bot=false,loadout){level=clamp(Number(level)||1,1,100);let max=100+Math.min(75,(level-1)*2);return {id,name,x,y,hp:100,energy:max,max,level,bot,loadout:loadout||[0,3,4,5,6,7,11,18,19,20],angle:0,ground:0,guard:0,guardMove:null,cd:0,fx:0,anim:'idle',input:{x:0,y:0},think:0};}
const campaignClocks=[[1,60],[10,60],[20,65],[50,75],[100,85],[500,100],[2000,110],[10000,120]];
function isBossLevel(rank){return rank>=100&&rank%100===0;}
function campaignClock(rank){
  const index=campaignClocks.findIndex(([level])=>level>=rank);
  if(index<=0)return index===0?campaignClocks[0][1]:campaignClocks.at(-1)[1];
  const [fromLevel,fromTime]=campaignClocks[index-1];
  const [toLevel,toTime]=campaignClocks[index];
  const time=fromTime+(toTime-fromTime)*(rank-fromLevel)/(toLevel-fromLevel);
  return Math.round(time/5)*5+(isBossLevel(rank)?10:0);
}
function campaignAdjustment(recent,rank){
  if(!Array.isArray(recent)||isBossLevel(rank))return 0;
  const range=Math.max(5,Math.round(rank*.20));
  const comparable=recent.filter(result=>Number.isInteger(result?.rank)&&
    !isBossLevel(result.rank)&&Math.abs(result.rank-rank)<=range&&Number.isFinite(result.performance)).slice(-5);
  if(comparable.length<3)return 0;
  const performance=comparable.reduce((sum,result,index)=>
    sum+clamp(result.performance,-1,1)*(index+1),0);
  const weights=comparable.length*(comparable.length+1)/2;
  return performance/weights*(rank<6?.035:.065);
}
function campaignMatchPerformance(s,playerId){
  const opponent=s.players.find(player=>player.id!==playerId);
  const player=s.players.find(fighter=>fighter.id===playerId);
  if(s.winner==='draw')return 0;
  const won=s.winner===playerId;
  const pointMargin=(player.points||0)-(opponent.points||0);
  const contestMargin=s.contestHistory.reduce((sum,entry)=>{
    const playerAttacked=entry.attacker===playerId;
    return sum+(playerAttacked===entry.attackWon?1:-1);
  },0);
  const quickFinish=!!s.finish&&s.time-3<=s.duration*.48;
  const advantage=(won?1:-1)*(.04+(quickFinish?.36:0))+
    clamp(pointMargin/16,-.45,.45)+clamp(contestMargin*.09,-.40,.40);
  return won?clamp(advantage,0,1):clamp(advantage,-1,0);
}
const tapPaceSampleLimit=8;
function tapPaceSamples(state,playerId){
  return state.contestHistory.map(entry=>({
    taps:entry.attacker===playerId?entry.attackTaps:entry.defenseTaps,seconds:entry.duration
  }));
}
function recentTapSamples(recent){
  if(!Array.isArray(recent))return [];
  return recent.filter(sample=>Number.isInteger(sample?.taps)&&sample.taps>0&&
    [2,2.5,3.5].includes(sample.seconds)).slice(-tapPaceSampleLimit);
}
function averageTapPace(samples){
  const totals=samples.reduce((sum,sample)=>({
    taps:sum.taps+sample.taps,seconds:sum.seconds+sample.seconds
  }),{taps:0,seconds:0});
  return totals.seconds?60*totals.taps/totals.seconds:0;
}
function balanceBot(b,rank,recent,playerTaps){
  b.rank=clamp(Math.floor(rank)||1,1,10000);
  b.max=100;
  b.energy=100;
  b.level=Math.min(100,b.rank);
  const boss=isBossLevel(b.rank);
  const styles=['Wrestler','Guard specialist','Pressure passer','Counter fighter','Balanced'];
  const styleIndex=boss?(b.rank/100-1)%styles.length:Math.floor((b.rank-1)/3)%styles.length;
  const tacticalRamp=clamp((b.rank-5)/14,0,1);
  const intensity=b.rank<10?0:.065+.085*(1-Math.exp(-(b.rank-10)/38));
  const longRamp=.16*Math.log1p(b.rank/80)/Math.log(126);
  const base=.12+.29*(1-Math.exp(-(b.rank-1)/13))+intensity+longRamp;
  const adjustment=campaignAdjustment(recent,b.rank);
  const paceSamples=recentTapSamples(playerTaps);
  const playerCpm=paceSamples.length>=3?averageTapPace(paceSamples):0;
  b.skill=clamp(base+adjustment+(boss?.06:0),.09,.84);
  b.style=styles[styleIndex];
  b.campaign={
    boss,clock:campaignClock(b.rank),tactics:tacticalRamp,
    submissionDefense:b.rank<6?0:.25+.47*(1-Math.exp(-(b.rank-6)/20))+(boss?.1:0),
    adjustment,playerCpm
  };
  if(boss){
    const specialistMoves=[[1,12,17],[8,4,13],[0,2,5],[10,15,16],[1,4,16]];
    b.loadout=[...specialistMoves[styleIndex],3,6,7,11,18,19,20];
    if(b.rank===10000)b.loadout[0]=21;
  }
  return b;
}
function create(a,b,rules=null){
  const bot=[a,b].find(player=>player.bot);
  const rank=bot?(bot.rank||bot.level):0;
  const duration=rules?.duration??bot?.campaign?.clock??(rank<=1?60:Math.min(90,55+rank*7));
  return {time:0,duration,remaining:duration,players:[a,b],events:[],contestHistory:[],
    winner:null,phase:'countdown',position:'standing',top:null, ...(rules?{rules,scoringQueue:[],scoreTimes:{},lastScorer:null}:{})};
}
function position(s,top,kind){s.position=kind;s.top=top?.id||null;for(const p of s.players){p.ground=kind==='standing'?0:999;p.position=kind==='standing'?'Standing':(p.id===s.top?'Top · ':'Bottom · ')+kind;}}
function submissionQuality(s,p,m){if(!m||m.kind!=='sub'||!s.top)return 0;const table={'Rear Naked Choke':{top:{'back control':1},bottom:{}},Armbar:{top:{'mount':1,'side control':.65,'half guard':.3},bottom:{'closed guard':.9,'open guard':.65,'half guard':.3}},Kimura:{top:{'side control':1,'mount':.65,'half guard':.8},bottom:{'closed guard':.8,'half guard':.85,'open guard':.55}},Triangle:{top:{'mount':.8},bottom:{'closed guard':1,'open guard':.85}},Omoplata:{top:{},bottom:{'closed guard':.9,'open guard':1}},Guillotine:{top:{'mount':.8,'half guard':.6},bottom:{'closed guard':.95,'half guard':.65,'open guard':.75}}};return table[m.name]?.[s.top===p.id?'top':'bottom']?.[s.position]||0;}
function eligible(s,p,m){let q=s.players.find(x=>x!==p),pos=s.position||'standing',top=s.top===p.id;if(!m||!q||s.phase!=='fight'||s.winner||p.energy<m.cost||m.level>p.level)return false;if(s.contest||s.finish)return false;if(p.cd>0||p.lock>0||q.lock>0)return false;if(m.name==='Sprawl')return pos==='standing';if(m.kind==='dodge')return pos==='standing';if(m.kind==='block')return true;if(m.kind==='escape')return pos!=='standing';if(Math.hypot(p.x-q.x,p.y-q.y)>100)return false;if(m.kind==='throw')return pos==='standing';if(m.name==='Pass Guard')return top&&['closed guard','half guard','open guard'].includes(pos);if(m.name==='Knee Slice')return top&&['half guard','closed guard'].includes(pos);if(m.name==='Sweep')return !top&&pos.includes('guard');if(m.name==='Knee on Belly')return top&&pos==='side control';if(m.name==='Reguard')return !top&&(pos==='side control'||pos==='knee on belly');if(m.name==='Mount')return top&&['side control','knee on belly'].includes(pos);if(m.name==='Back Take')return top&&['mount','side control','knee on belly'].includes(pos);if(m.kind==='sub')return submissionQuality(s,p,m)>0;return false;}
function quick(s,p,id){return actMove(s,p,moves[id]);}
function act(s,p,slot){return actMove(s,p,moves[p.loadout[slot]]);}
const contestDuration={throw:2,position:2.5,escape:2.5,sub:3.5};
const calibratedBotTapLimit=11;
function contestSetup(state,player,opponent,move){
  const top=state.top===player.id;
  // Consecutive successful attacks create a brief combo window. A failed attempt
  // or an opponent's action breaks the chain; only the last two exchanges count.
  let combo=0;
  for(const entry of (state.contestHistory||[]).slice(-2).reverse()){
    if(entry.attacker!==player.id||!entry.attackWon||state.time-(entry.resolvedAt??-Infinity)>=8)break;
    combo++;
  }
  const position=state.position;
  let quality=.72;
  if(move.kind==='sub'){
    quality=submissionQuality(state,player,move);
  }else if(move.kind==='throw'){
    const distance=Math.hypot(player.x-opponent.x,player.y-opponent.y);
    quality=clamp(1.12-distance*.006,.52,.92);
  }else if(move.kind==='escape'){
    quality=top?.87:position==='open guard'?.86:position.includes('guard')?.73:
      position==='knee on belly'?.72:position==='side control'?.62:
      position==='mount'?.58:position==='back control'?.52:.48;
  }else if(move.name==='Reguard'){
    quality=position==='side control'?.82:.76;
  }else if(move.name==='Pass Guard'){
    quality=position==='open guard'?.88:position==='half guard'?.73:.61;
  }else if(move.name==='Back Take'){
    quality=position==='mount'?.87:position==='knee on belly'?.82:.72;
  }else if(move.name==='Knee Slice'){
    quality=position==='half guard'?.88:position==='closed guard'?.76:.64;
  }else if(move.name==='Knee on Belly'){
    quality=position==='side control'?.84:.66;
  }else if(move.name==='Mount'){
    quality=position==='knee on belly'?.9:.78;
  }else if(move.name==='Sweep'){
    quality=position==='closed guard'?.86:position==='half guard'?.8:.68;
  }else if(move.kind==='position'){
    quality=top?.82:.58;
  }
  quality=clamp(quality+combo*.035,.4,1);
  return {
    quality,combo,
    position:position==='standing'?'Standing':(top?'Top ':'Bottom ')+position
  };
}
function botTapTiming(bot,skill,defense,quality,duration,defending){
  const defenseBonus=defense*(1.45-.85*quality);
  const reaction=Math.max(.14,.27-defense*.16);
  const normalRate=Math.min(4.8,1.4+skill*3.2+defenseBonus);
  const playerCpm=bot.campaign?.playerCpm||0;
  if(!playerCpm)return {interval:1/normalRate,firstDelay:reaction+1/normalRate,limit:Infinity};

  const boss=bot.campaign.boss;
  const expected=playerCpm*duration/60;
  const minimumDelay=boss?.065:.12;
  const finalTapTime=duration-.015;
  const maximumTaps=1+Math.floor((finalTapTime-minimumDelay)*calibratedBotTapLimit);
  const startingTaps=Math.max(1,Math.floor((duration-reaction-.015)*normalRate));
  let target;
  if(boss){
    target=Math.max(Math.floor(expected)+1,Math.ceil(expected*(1.065+.035*skill)));
  }else{
    const difficulty=bot.rank<6?-.025:bot.rank<10?0:.025+.035*skill;
    const setupShift=(defending?.72-quality:quality-.72)*.34;
    const margin=clamp(difficulty+bot.campaign.adjustment*.45+setupShift,-.095,.12);
    target=Math.round(expected*(1+margin));
    if(margin>=.035)target=Math.max(target,Math.floor(expected)+1);
    if(margin<=-.035)target=Math.min(target,Math.ceil(expected)-1);
  }
  const limit=Math.min(maximumTaps,Math.max(startingTaps,target));
  const firstDelay=clamp(duration/(limit+1),minimumDelay,.30);
  const interval=limit===1?duration:Math.max(1/calibratedBotTapLimit,(finalTapTime-firstDelay)/(limit-1));
  return {interval,firstDelay,limit};
}
function actMove(s,p,m){
  if(!eligible(s,p,m))return false;
  const q=s.players.find(fighter=>fighter!==p);
  const duration=contestDuration[m.kind];
  p.energy-=m.cost;
  if(!duration)return commitMove(s,p,q,m);
  const setup=contestSetup(s,p,q,m);
  s.contest={
    attacker:p.id,defender:q.id,move:m.name,kind:m.kind,setup,
    moveId:moves.indexOf(m),duration,start:s.time,at:s.time+duration,
    attackTaps:0,defenseTaps:0
  };
  // Every timed contest uses the same positional setup advantage, in every mode.
  const counterReady=(p.counterUntil||0)>=s.time&&s.time<(p.counterUntil||0)&&
    p.counterAgainst===q.id&&['throw','position','sub'].includes(m.kind);
  s.contest.attackBonus=(setup.quality>=.85?1:0)+setup.combo*.75+(counterReady?1.75:0);
  if(counterReady){
    s.events.push({text:'REVERSAL · '+p.name+' capitalizes on the opening!'});
    p.counterUntil=0;p.counterAgainst=null;
  }
  if(setup.combo)s.events.push({text:'COMBO x'+(setup.combo+1)+' · FOLLOW-UP MOMENTUM'});
  s.contest.defenseBonus=setup.quality<.65?1:0;
  // Sprawl checks takedowns; a timed dodge can disrupt an incoming attack.
  const guarded=q.guard>0&&(q.guardMove==='Dodge'||(q.guardMove==='Sprawl'&&m.kind==='throw'&&m.name!=='Guard Pull'));
  if(guarded){s.contest.defenseBonus+=q.guardMove==='Sprawl'?3:1.5;q.guard=0;q.guardMove=null;}
  const bot=s.players.find(fighter=>fighter.bot);
  if(bot){
    const rank=bot.rank||bot.level||1;
    const skill=bot.skill??Math.min(.72,.12+rank*.014);
    const defending=bot===q;
    const difficultHold=m.kind==='sub'&&(m.name==='Armbar'||m.name==='Kimura');
    const defense=defending&&difficultHold?(bot.campaign?.submissionDefense||0):0;
    // The same bot gives stronger resistance to submissions attempted from weaker positions.
    const timing=botTapTiming(bot,skill,defense,setup.quality,duration,defending);
    s.contest.botTapInterval=timing.interval;
    s.contest.botTapsRemaining=timing.limit;
    s.contest.nextBotTap=s.time+timing.firstDelay;
  }
  if(m.kind==='sub'){
    p.previousPosition=s.position;
    p.previousTop=s.top;
    p.anim='sub';
    p.move=m.name;
    p.animDuration=p.fx=duration;
    q.anim='hit';
    q.fx=0;
  }
  return true;
}
function tapContest(s,p){
  const contest=s.contest;
  if(!contest||s.winner||s.time>=contest.at||!p)return false;
  if(p.id===contest.attacker)contest.attackTaps++;
  else if(p.id===contest.defender)contest.defenseTaps++;
  else return false;
  return true;
}
function advanceContest(s){
  const contest=s.contest;
  const attacker=s.players.find(fighter=>fighter.id===contest.attacker);
  const defender=s.players.find(fighter=>fighter.id===contest.defender);
  const bot=attacker.bot?attacker:defender.bot?defender:null;
  while(bot&&contest.botTapsRemaining>0&&contest.nextBotTap<=s.time&&contest.nextBotTap<contest.at){
    if(bot===attacker)contest.attackTaps++;
    else contest.defenseTaps++;
    contest.nextBotTap+=contest.botTapInterval;
    contest.botTapsRemaining--;
  }
  if(s.time<contest.at)return;
  s.contest=null;
  const move=moves[contest.moveId];
  // Every timed contest rewards sound technique and position, not raw tapping speed.
  const quality=clamp(contest.setup.quality,0,1);
  const attackEfficiency=.7+.65*quality;
  const defenseEfficiency=1.3-.55*quality;
  const attackScore=contest.attackTaps*attackEfficiency+(contest.attackBonus||0);
  const defenseScore=contest.defenseTaps*defenseEfficiency+(contest.defenseBonus||0);
  const attackWon=attackScore>defenseScore;
  s.contestHistory.push({
    move:contest.move,kind:contest.kind,attacker:contest.attacker,defender:contest.defender,
    attackTaps:contest.attackTaps,defenseTaps:contest.defenseTaps,duration:contest.duration,resolvedAt:s.time,attackWon,
    quality,attackEfficiency,defenseEfficiency,attackScore,defenseScore,
    attackBonus:contest.attackBonus||0,defenseBonus:contest.defenseBonus||0
  });
  if(!attackWon){
    attacker.cd=.65;
    // A clean defense creates a short reversal window for the defender.
    // The window works for either fighter, so the AI can counter too.
    defender.counterUntil=s.time+5;
    defender.counterAgainst=attacker.id;
    const defendedExchange=s.contestHistory.at(-1);
    if(defendedExchange){
      defendedExchange.counterGranted=true;
      defendedExchange.counterEndsAt=defender.counterUntil;
    }
    if(contest.kind==='sub'){
      attacker.fx=0;
      defender.fx=0;
      s.events.push({text:defender.name+' escaped the submission! · COUNTER WINDOW'});
    }else s.events.push({text:'DEFENDED · '+contest.move+' · COUNTER WINDOW'});
    return;
  }
  if(contest.kind==='sub'){
    attacker.fx=0;
    defender.fx=0;
    if(s.rules?.mode==='quick')awardPoints(s,attacker,20);
    s.finish={winner:attacker.id,loser:defender.id,move:move.name};
    s.winner=attacker.id;
    s.phase='over';
    return;
  }
  commitMove(s,attacker,defender,move);
}
function commitMove(s,p,q,m){
 p.cd=m.cd;
 p.previousPosition=s.position;p.previousTop=s.top;p.angle=Math.atan2(q.y-p.y,q.x-p.x);p.anim=m.kind;p.move=m.name;p.animDuration=m.kind==='throw'?1.25:m.kind==='position'?1.18:m.kind==='escape'?1.48:.78;p.fx=p.animDuration;if(m.kind==='block'){p.guard=1.2;p.guardMove=m.name;s.events.push({text:'SPRAWL · TAKEDOWN DEFENSE READY'});return true;}if(m.kind==='dodge'){p.guard=.45;p.guardMove=m.name;if(!p.ground){p.x=clamp(p.x-Math.cos(p.angle)*55,55,845);p.y=clamp(p.y-Math.sin(p.angle)*55,55,445);}s.events.push({text:'DODGE · FOOTWORK'});return true;}if(m.kind==='escape'){
  if(s.top===p.id||s.position.includes('guard')){
    position(s,null,'standing');
    p.x=clamp(p.x-Math.cos(p.angle)*65,55,845);
    p.y=clamp(p.y-Math.sin(p.angle)*65,55,445);
  }else if(s.position==='knee on belly')position(s,q,'open guard');
  else if(s.position==='mount')position(s,q,'half guard');
  else if(s.position==='back control')position(s,q,'half guard');
  else position(s,q,'half guard');
  return true;
}q.anim='hit';p.lock=q.lock=p.fx;p.cd=p.fx;q.cd=p.fx;let points=0;if(m.kind==='throw'){position(s,m.name==='Guard Pull'?q:p,m.name==='Guard Pull'?'closed guard':'half guard');points=m.name==='Guard Pull'?0:2;}else if(m.kind==='position'){if(m.name==='Pass Guard'||m.name==='Knee Slice'){position(s,p,'side control');points=3;}else if(m.name==='Sweep'){position(s,p,'half guard');points=2;}else if(m.name==='Knee on Belly'){position(s,p,'knee on belly');points=2;}else if(m.name==='Reguard'){position(s,q,'open guard');}else if(m.name==='Mount'){position(s,p,'mount');points=4;}else {position(s,p,'back control');points=4;}}if(points){
 if(s.rules?.mode==='tournament')s.scoringQueue.push({
   player:p.id,move:m.name,position:s.position,points,at:s.time+3
 });
 else awardPoints(s,p,points);
}
q.x=clamp(p.x+Math.cos(p.angle)*48,55,845);q.y=clamp(p.y+Math.sin(p.angle)*48,55,445);s.events.push({text:m.name+(points&&s.rules?.mode!=='tournament'?' +'+points+' PTS':'')});return true;}
function awardPoints(state,player,points){
  player.points=(player.points||0)+points;
  if(state.rules){
    state.lastScorer=player.id;
    state.scoreTimes[player.id]=Math.round(Math.max(0,state.time-3)*1000);
  }
}
function awardTournamentControl(state){
  state.scoringQueue=state.scoringQueue.filter(score=>{
    const samePosition=state.position===score.position;
    const heldTop=(score.move==='Sweep'||moves.some(move=>move.name===score.move&&move.kind==='throw'))&&state.position!=='standing';
    if(state.top!==score.player||(!samePosition&&!heldTop))return false;
    if(state.time<score.at)return true;
    const scorer=state.players.find(player=>player.id===score.player);
    awardPoints(state,scorer,score.points);
    state.events.push({text:score.move+' +'+score.points+' PTS'});
    return false;
  });
}
function matchClicks(state,playerId){
  return state.contestHistory.reduce((total,entry)=>total+
    (entry.attacker===playerId?entry.attackTaps:entry.defenseTaps),0);
}
function clicksPerMinute(state,playerId){
  const elapsedMinutes=Math.max(1,state.time-3)/60;
  return matchClicks(state,playerId)/elapsedMinutes;
}
function resolveTournamentTie(state){
  if(state.lastScorer)return state.lastScorer;
  const threats=state.players.map(player=>state.contestHistory.reduce((best,entry)=>{
    if(entry.attacker!==player.id||entry.attackTaps===0)return best;
    const attack=entry.attackScore??entry.attackTaps+(entry.attackBonus||0);
    const defense=entry.defenseScore??entry.defenseTaps+(entry.defenseBonus||0);
    return Math.max(best,entry.quality*attack/Math.max(attack,defense,1));
  },0));
  if(threats[0]!==threats[1]){
    state.decision='Referee decision · closest scoring attempt';
    return state.players[threats[0]>threats[1]?0:1].id;
  }
  if(!state.overtime){
    state.overtime=true;
    state.duration+=15;
    state.remaining=15;
    state.events.push({text:'OVERTIME · FIRST SCORE WINS'});
    return null;
  }
  state.decision='Level after overtime · bracket draw';
  return state.rules?.drawWinner??null;
}
function resolveMatchTie(state){
  const [first,second]=state.players;
  const firstCpm=clicksPerMinute(state,first.id);
  const secondCpm=clicksPerMinute(state,second.id);
  if(firstCpm!==secondCpm){
    const winner=firstCpm>secondCpm?first:second;
    state.decision='Clicks per minute · '+Math.max(firstCpm,secondCpm).toFixed(1)+' CPM';
    state.events.push({text:winner.name+' wins on clicks per minute'});
    return winner.id;
  }
  // CPM is the primary tie-breaker. If CPM is also level, retain the
  // tournament's established referee/overtime resolution rather than ending
  // every scoreless bout as an immediate draw.
  if(state.rules?.mode==='tournament')return resolveTournamentTie(state);
  return null;
}
function botMovePriority(s,p,m){
  const top=s.top===p.id;
  const q=s.players.find(fighter=>fighter!==p);
  const tactics=p.campaign?.tactics||0;
  const quality=submissionQuality(s,p,m);
  const energy=clamp((p.energy||0)/Math.max(1,p.max||100),0,1);
  const rivalEnergy=clamp((q?.energy||0)/Math.max(1,q?.max||100),0,1);
  // Remember the rival's recent attacks. Repeated takedowns should make a smart
  // opponent more likely to prepare a sprawl instead of choosing a random move.
  const recentRivalAttacks=(s.contestHistory||[]).filter(entry=>entry.attacker===q?.id).slice(-6);
  const repeatedTakedowns=recentRivalAttacks.filter(entry=>entry.kind==='throw').length;
  let value=0;
  if(m.kind==='sub'){
    // Prefer submissions that are actually available from a strong grappling position.
    value=1.5+5.2*quality;
    if(quality<.55)value-=2.8;
    if(quality>=.8)value+=1.2;
    if(rivalEnergy<.35)value+=.8;
    value+=tactics*(quality>=.72?1.7:-1.2);
  }else if(m.kind==='position'){
    value=3.2;
    if(m.name==='Pass Guard')value+=s.position==='open guard'?1.8:1.1;
    if(m.name==='Knee Slice')value+=s.position==='half guard'?2.4:.8;
    if(m.name==='Sweep')value+=s.position==='closed guard'?2.1:1.2;
    if(m.name==='Knee on Belly')value+=s.position==='side control'?2.1:0;
    if(m.name==='Mount')value+=s.position==='knee on belly'?2.5:1.1;
    if(m.name==='Back Take')value+=s.position==='mount'?2.2:1;
    if(m.name==='Reguard')value+=!top?4.5:0;
    value+=tactics*1.9;
  }else if(m.kind==='throw'){
    value=3.1;
    if(p.style==='Wrestler')value+=2.4;
    if(s.position!=='standing')value-=5;
  }else if(m.kind==='escape'){
    value=top?-.5:5.2+tactics*2.2;
    if(s.position==='mount'||s.position==='back control'||s.position==='side control')value+=2.1;
    if(s.position==='knee on belly')value+=1.1;
  }else if(m.kind==='block'){
    value=top?1.4:1;
    if(q?.anim==='sub'||s.contest?.kind==='sub')value+=2.4;
    if(p.style==='Counter fighter')value+=2;
    const distance=q?Math.hypot(q.x-p.x,q.y-p.y):Infinity;
    const rivalHasTakedown=q?.loadout?.some(id=>moves[id]?.kind==='throw');
    if(m.name==='Sprawl'&&s.position==='standing'&&distance<120&&rivalHasTakedown){
      value+=q?.style==='Wrestler'?3.2:2;
    }
    if(m.name==='Sprawl'&&s.position==='standing'&&distance<120&&repeatedTakedowns>=2){
      value+=Math.min(3,(repeatedTakedowns-1)*1.15);
    }
  }else if(m.kind==='dodge'){
    value=1.2;
    if(q&&Math.hypot(q.x-p.x,q.y-p.y)<68)value+=1.3;
    if(q?.style==='Wrestler'&&s.position==='standing'&&Math.hypot(q.x-p.x,q.y-p.y)<120)value+=1.4;
  }
  // If this fighter just defended an opponent, prefer an immediate counter
  // while the short reversal window is still open.
  const counterReady=(p.counterUntil||0)>s.time&&p.counterAgainst===q?.id;
  if(counterReady&&['throw','position','sub'].includes(m.kind))value+=2.8;
  if(p.style==='Counter fighter'&&counterReady&&m.kind!=='block')value+=.8;
  if(p.style==='Guard specialist'&&(m.name==='Sweep'||m.kind==='sub'))value+=1.8;
  if(p.style==='Pressure passer'&&['Pass Guard','Knee Slice','Knee on Belly','Mount'].includes(m.name))value+=2;
  if(p.style==='Counter fighter'&&m.kind==='block')value+=1.2;
  // Low stamina makes expensive attacks less attractive; conserve enough energy to defend.
  value-=Math.max(0,1-energy)*Math.max(0,m.cost-8)*.075;
  return value;
}
function driveBot(s,p,q,dt){
  if(s.contest||s.finish)return;
  const rank=p.rank||p.level;
  const skill=p.skill??Math.min(.62,.12+rank*.012);
  const campaign=p.campaign;
  const dx=q.x-p.x,dy=q.y-p.y,distance=Math.hypot(dx,dy)||1;
  const pace=.38+.62*skill;
  if(distance>112){
    p.input={x:dx/distance*pace,y:dy/distance*pace};
  }else{
    // Close-range grappling should look like hand-fighting, not two fighters
    // freezing face-to-face. Hold a safe working distance while circling.
    const radial=clamp((distance-74)/34,-.42,.42);
    const orbit=.20+.10*skill;
    const direction=(String(p.id).charCodeAt(0)||0)%2?1:-1;
    p.input={
      x:dx/distance*radial-dy/distance*orbit*direction,
      y:dy/distance*radial+dx/distance*orbit*direction
    };
  }
  p.think-=dt;
  if(p.think>0)return;
  const intensity=campaign&&rank>=10?.13+.16*campaign.tactics:0;
  // Better opponents recognize threats sooner and make fewer low-value actions.
  const reaction=Math.max(.38,1.65-1.18*skill-intensity);
  p.think=reaction*(1+Math.random()*(.24+.28*(1-skill)));
  if(Math.random()>Math.min(.985,.24+.75*skill+intensity*.24))return;
  const options=p.loadout.map((id,slot)=>({move:moves[id],slot}))
    .filter(({move})=>eligible(s,p,move));
  if(!options.length)return;
  const tactical=campaign?.tactics||0;
  const intent=.48+skill*.78+tactical*.24;
  // Novices are less consistent; elite AI more reliably selects the best positional choice.
  const variance=.12+2.6*(1-skill)*(1-tactical*.55);
  for(const option of options){
    option.priority=botMovePriority(s,p,option.move)*intent+Math.random()*variance;
  }
  options.sort((a,b)=>b.priority-a.priority);
  act(s,p,options[0].slot);
}
function tick(s,dt){if(s.winner)return;s.time+=dt;if(s.time<3)return;s.phase='fight';s.remaining=Math.max(0,(s.duration||90)+3-s.time);if(s.contest)advanceContest(s);if(s.winner)return;
if(s.rules?.mode==='tournament'){
  awardTournamentControl(s);
  if(s.overtime&&s.lastScorer){s.winner=s.lastScorer;s.phase='over';return;}
}
for(const p of s.players){let q=s.players.find(x=>x!==p);for(const k of ['lock','cd','fx','guard'])p[k]=Math.max(0,(p[k]||0)-dt);if(!p.guard)p.guardMove=null;p.energy=Math.min(p.max,p.energy+dt*(s.finish||s.contest?2:p.ground?7:12));if(p.bot)driveBot(s,p,q,dt);if(!p.ground&&!p.lock&&!s.contest&&!s.finish){let x=p.input.x||0,y=p.input.y||0,l=Math.max(1,Math.hypot(x,y));if(Math.hypot(x,y)>.05)p.angle=Math.atan2(y,x);p.x=clamp(p.x+x/l*245*dt,55,845);p.y=clamp(p.y+y/l*245*dt,55,445);}}if(!s.position||s.position==='standing'){let [a,b]=s.players,dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d<48){let ux=d>.01?dx/d:1,uy=d>.01?dy/d:0,k=(48-d)/2;a.x=clamp(a.x-ux*k,55,845);a.y=clamp(a.y-uy*k,55,445);b.x=clamp(b.x+ux*k,55,845);b.y=clamp(b.y+uy*k,55,445);}}if(!s.remaining&&!s.contest&&!s.finish){let [a,b]=s.players;const tied=(a.points||0)===(b.points||0);
s.winner=tied?(s.rules?.mode==='tournament'?resolveMatchTie(s):(resolveMatchTie(s)||'draw')):
  (a.points||0)>(b.points||0)?a.id:b.id;
if(s.winner)s.phase='over';}s.events=s.events.slice(-8);}
const api={moves,fighter,create,tick,act,eligible,submissionQuality,contestSetup,advanceContest,balanceBot,botMovePriority,driveBot,quick,tapContest,campaignMatchPerformance,tapPaceSamples,recentTapSamples,averageTapPace};if(typeof module!=='undefined')module.exports=api;else root.Roll=api;
})(typeof window!=='undefined'?window:globalThis);
