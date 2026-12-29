import { randomBytes, randomInt } from 'node:crypto';

const modes = new Set(['quick','tournament']);
const inputs = new Set(['mixed','touch','keyboard']);
const sources = {touch:'touch',pen:'touch',mouse:'keyboard',keyboard:'keyboard'};
const maxPlayers = 32;
const movementLeaseMs = 450;
const liveFor = 14_000;
const forfeitAfter = 45_000;
const roles = new Set(['quick','move','tap','direction']);
const clamp = (value,min,max)=>Math.max(min,Math.min(max,value));
const clean = (value,fallback)=>typeof value==='string'?value.trim().slice(0,24)||fallback:fallback;
const minimumPlayers = value=>clamp(Math.floor(Number(value))||2,2,maxPlayers);
const problem = (message,status=400)=>Object.assign(new Error(message),{status});

export function createMultiplayer(R,{now=Date.now,store=null,initial=[]}={}){
  const accounts=new Map();
  const credentials=new Map();
  const gyms=new Map();
  const gymKey=name=>String(name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase().slice(0,80);
  const gymName=name=>String(name||'Northern Tribe Brazilian Jiu-Jitsu').normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,80)||'Northern Tribe Brazilian Jiu-Jitsu';
  const defaultGym='Northern Tribe Brazilian Jiu-Jitsu';
  const worldObstacles=['creek-crossing','forest-course','mountain-climb','wilderness-gauntlet','launch-site-course'];
  const worldGyms=[{id:'neighborhood-dojo',name:'Neighborhood Dojo',difficulty:1,rating:20,required:1},{id:'countryside-gym',name:'Countryside Grappling Club',difficulty:2,rating:40,required:1},{id:'mountain-gym',name:'Mountain Summit BJJ',difficulty:3,rating:70,required:2},{id:'wilderness-gym',name:'Wilderness Fight Camp',difficulty:4,rating:110,required:3},{id:'orbital-gym',name:'Orbital Jiu-Jitsu Station',difficulty:5,rating:180,required:5}];
  const normalizeWorld=value=>{const source=value&&typeof value==='object'?value:{};return {obstacles:worldObstacles.filter(id=>Array.isArray(source.obstacles)&&source.obstacles.includes(id)),moonMissionComplete:source.moonMissionComplete===true&&source.spaceUnlocked===true,gymAttempts:worldGyms.map(g=>g.id).filter(id=>Array.isArray(source.gymAttempts)&&source.gymAttempts.includes(id)),completedGyms:worldGyms.map(g=>g.id).filter(id=>Array.isArray(source.completedGyms)&&source.completedGyms.includes(id)),spaceUnlocked:source.spaceUnlocked===true&&Array.isArray(source.obstacles)&&source.obstacles.includes('launch-site-course'),activeGymChallenge:source.activeGymChallenge&&worldGyms.some(g=>g.id===source.activeGymChallenge.gymId)&&Number.isFinite(source.activeGymChallenge.startedAt)?{gymId:source.activeGymChallenge.gymId,startedAt:source.activeGymChallenge.startedAt}:null}};
  const rooms=new Map();
  const redirects=new Map();
  const saved=Array.isArray(initial)?{accounts:initial}:initial;
  for(const row of saved.gyms||[]){
    if(!row||typeof row.name!=='string'||!Number.isSafeInteger(row.reputation)||row.reputation<0)continue;
    const name=gymName(row.name),key=gymKey(name);
    if(key)gyms.set(key,{name,reputation:Math.min(1000000000,row.reputation)});
  }
  for(const row of saved.accounts||[]){
    const world=normalizeWorld(row.world);
    const legacyGymRating=worldGyms.filter(gym=>world.completedGyms.includes(gym.id)).reduce((sum,gym)=>sum+gym.rating,0);
    const account={...row,
      rating:Number.isFinite(row.rating)?clamp(Math.round(row.rating)-legacyGymRating,100,3000):1000,
      wins:Number.isSafeInteger(row.wins)&&row.wins>=0?row.wins:0,
      losses:Number.isSafeInteger(row.losses)&&row.losses>=0?row.losses:0,
      draws:Number.isSafeInteger(row.draws)&&row.draws>=0?row.draws:0,
      matches:Number.isSafeInteger(row.matches)&&row.matches>=0?row.matches:0,
      submissions:Number.isSafeInteger(row.submissions)&&row.submissions>=0?row.submissions:0,
      gym:gymName(row.gym||defaultGym),gymAwards:Array.isArray(row.gymAwards)?row.gymAwards.filter(id=>typeof id==='string').slice(-500):[],bossAwards:Array.isArray(row.bossAwards)?row.bossAwards.filter(id=>typeof id==='string').slice(-500):[],world,
      friends:new Set(row.friends),requests:new Set(row.requests),
      invites:(row.invites||[]).filter(invite=>invite.expires>now()),presence:new Map(),
      lastSeen:-Infinity,lastActivity:-Infinity,roomCode:null,watched:null,vote:false,gymPosition:null,explorePosition:null};
    accounts.set(account.id,account);
    credentials.set(account.token,account);
  }
  for(const row of saved.waitingRooms||[]){
    const ids=row.members.filter(id=>accounts.has(id)&&!accounts.get(id).roomCode);
    if(!ids.length)continue;
    const host=ids.includes(row.host)?row.host:ids[0];
    for(const id of ids)accounts.get(id).roomCode=row.code;
    rooms.set(row.code,newWaitingRoom(row.code,host,ids,row));
  }
  function persist(){
    if(!store)return;
    store({
      accounts:[...accounts.values()].map(({id,token,name,friends,requests,invites,rating,wins,losses,draws,matches,submissions,gym,gymAwards,bossAwards,world})=>
        ({id,token,name,rating,wins,losses,draws,matches,submissions,gym,gymAwards,bossAwards,
          friends:[...friends],requests:[...requests],invites:invites.filter(entry=>entry.expires>now()),world})),
      gyms:[...gyms.values()].map(gym=>({...gym})),
      waitingRooms:[...rooms.values()].filter(room=>room.phase==='waiting')
        .map(({code,host,mode,inputMode,discoverable,audience,minimum,players})=>
          ({code,host,mode,inputMode,discoverable,audience,minimum,members:[...players.keys()]}))
    });
  }
  function register(name){
    let id;
    do{id=randomBytes(4).toString('hex').toUpperCase();}while(accounts.has(id));
    const token=randomBytes(32).toString('base64url');
    const account={id,token,name:clean(name,'Fighter'),rating:1000,wins:0,losses:0,draws:0,matches:0,submissions:0,
      gym:defaultGym,gymAwards:[],bossAwards:[],world:normalizeWorld(null),friends:new Set(),requests:new Set(),invites:[],presence:new Map(),
      lastSeen:-Infinity,lastActivity:-Infinity,roomCode:null,watched:null,vote:false,gymPosition:null,explorePosition:null};
    accounts.set(id,account);
    credentials.set(token,account);
    persist();
    return {id,token,name:account.name};
  }
  const requirePlayer=(token)=>{
    const account=credentials.get(token);
    if(!account)throw problem('Open Online Play to reconnect.',401);
    return account;
  };
  function updatePresence(account,data){
    const connection=typeof data.connection==='string'&&data.connection.length<=64&&data.connection?data.connection:'legacy';
    const time=now();
    for(const [key,seen] of account.presence){
      if(time-seen>forfeitAfter)account.presence.delete(key);
    }
    if(data.action==='offline')account.presence.delete(connection);
    else{
      // Bound per-account presence so clients cannot grow this map by
      // inventing unlimited connection IDs. Eight concurrent tabs/devices
      // is ample while still supporting normal reconnect and multi-tab use.
      if(!account.presence.has(connection)&&account.presence.size>=8){
        account.presence.delete(account.presence.keys().next().value);
      }
      account.presence.set(connection,time);
      account.lastActivity=time;
    }
    account.lastSeen=Math.max(-Infinity,...account.presence.values());
  }
  function roomFor(account){return rooms.get(account.roomCode);}
  function changeHost(room){
    if(room.players.has(room.host))return;
    room.host=room.players.keys().next().value;
    if(!room.host)rooms.delete(room.code);
  }
  function forfeit(match,id){
    if(!match||match.state.winner)return;
    match.state.phase='over';
    const rival=match.state.players.find(p=>p.id!==id)?.id;
    match.state.winner=rival;
    match.state.decision='Opponent left the match';
    match.forfeited=id;
    match.state.contest=null;
  }
  function leave(account){
    const room=roomFor(account);
    if(room){
      forfeit(room.matches.find(match=>match.ids.includes(account.id)),account.id);
      room.players.delete(account.id);
      for(const member of room.players.values()){
        if(member.opponent===account.id){member.opponent=null;member.ready=false;}
      }
      account.vote=false;
      changeHost(room);
    }
    account.roomCode=null;
    account.watched=null;
  }
  function ensureWaitingRoom(account){
    const room=roomFor(account);
    if(!room||room.phase!=='waiting')throw problem('Open a waiting room first.');
    return room;
  }
  function clearReady(room){for(const member of room.players.values())member.ready=false;}
  function setOptions(room,data){
    if(!modes.has(data.mode)||!inputs.has(data.inputMode))throw problem('Choose a supported mode and input rule.');
    if(room.mode!==data.mode)for(const member of room.players.values())member.opponent=null;
    room.mode=data.mode;
    room.inputMode=data.inputMode;
    room.discoverable=data.discoverable===true;
    room.minimum=minimumPlayers(data.minimum);
    clearReady(room);
  }
  function newWaitingRoom(code,hostId,ids,options){
    return {code,host:hostId,players:new Map(ids.map(id=>[id,{ready:false,opponent:null}])),phase:'waiting',
      mode:options.mode,inputMode:options.inputMode,discoverable:options.discoverable===true,
      audience:options.audience==='public'||options.audience==='friends' ? options.audience : 'private',
      minimum:minimumPlayers(options.minimum),
      round:0,stage:'round',bye:null,lastBye:null,matches:[],pastMatches:[],champion:null,
      eliminated:[],finalists:[],third:null,second:null,next:null,roundRobin:null,serial:0,createdAt:now()};
  }
  function createRoom(hostId,ids,options){
    let code;
    do{code=String(randomInt(100000,1000000));}while(rooms.has(code)||redirects.has(code));
    const room=newWaitingRoom(code,hostId,ids,options);
    rooms.set(code,room);
    for(const id of ids){
      const player=accounts.get(id);
      player.roomCode=code;
      player.watched=null;
      player.vote=false;
    }
    return room;
  }
  function host(account,data){
    if(roomFor(account)?.phase==='playing')throw problem('Leave the current match first.');
    if(!modes.has(data.mode)||!inputs.has(data.inputMode))throw problem('Choose a supported mode and input rule.');
    leave(account);
    createRoom(account.id,[account.id],{...data,audience:data.audience||
      (data.discoverable===true?'public':'private')});
  }
  function join(account,code){
    const redirect=redirects.get(code);
    if(redirect&&redirect.members.has(account.id))code=redirect.code;
    const room=rooms.get(code);
    if(room?.players.has(account.id)&&account.roomCode===code)return;
    if(!room||!['waiting','playing','results'].includes(room.phase)){
      const cutoff=now()-60_000;
      account.joinFailures=(account.joinFailures||[]).filter(time=>time>=cutoff);
      if(account.joinFailures.length>=10)throw problem('Too many room-code attempts. Wait a minute before trying again.',429);
      account.joinFailures.push(now());
      throw problem('That room is unavailable. Ask for the current room code.');
    }
    account.joinFailures=[];
    if(room.players.size>=maxPlayers)throw problem('That room is full.');
    if(roomFor(account)?.phase==='playing')throw problem('Finish or leave your current match first.');
    leave(account);
    room.players.set(account.id,{ready:false,opponent:null});
    account.roomCode=code;
    account.watched=null;
  }
  function enterRoom(account,data){
    const kind=data.kind;
    if(!['solo','everyone','friends','private'].includes(kind))throw problem('Choose one of the four room options.');
    if(roomFor(account)?.phase==='playing')throw problem('Finish or leave your current match first.');
    const options={mode:'quick',inputMode:'mixed',minimum:2,discoverable:kind==='everyone',
      audience:kind==='everyone'?'public':kind==='friends'?'friends':'private'};
    leave(account);
    let target=null;
    if(kind==='everyone'){
      target=[...rooms.values()].filter(room=>room.audience==='public'&&
        ['waiting','playing','results'].includes(room.phase)&&room.players.size<maxPlayers&&
        [...room.players.keys()].some(id=>now()-accounts.get(id).lastSeen<=liveFor))
        .sort((a,b)=>a.players.size-b.players.size||a.createdAt-b.createdAt)[0]||null;
    }else if(kind==='friends'){
      const onlineFriends=[...account.friends].filter(id=>now()-accounts.get(id).lastSeen<=liveFor);
      const candidates=[...rooms.values()].filter(room=>['waiting','playing','results'].includes(room.phase)&&
        room.players.size<maxPlayers&&[...room.players.keys()].some(id=>onlineFriends.includes(id)));
      candidates.sort((a,b)=>{
        const count=room=>[...room.players.keys()].filter(id=>onlineFriends.includes(id)).length;
        return count(b)-count(a)||a.createdAt-b.createdAt;
      });
      target=candidates[0]||null;
    }
    if(target){
      target.players.set(account.id,{ready:false,opponent:null});
      account.roomCode=target.code;
      account.watched=null;
      return;
    }
    createRoom(account.id,[account.id],options);
  }
  function findQuickRoom(account,data){
    if(!inputs.has(data.inputMode))throw problem('Choose a supported input rule.');
    const matches=[...rooms.values()].filter(room=>room.phase==='waiting'&&room.discoverable&&
      room.mode==='quick'&&room.inputMode===data.inputMode&&room.players.size<maxPlayers&&
      room.code!==account.roomCode&&now()-accounts.get(room.host).lastSeen<=liveFor);
    if(!matches.length)throw problem('No open Quick Match room matches those input rules. You can host a discoverable room.');
    // Choose the room with the closest available opponent, not merely the
    // closest average rating. A room can contain widely different ratings.
    const nearestRatingGap=room=>{
      const paired=new Set();
      for(const id of room.players.keys()){
        const rival=room.players.get(id).opponent;
        if(rival&&room.players.has(rival)&&room.players.get(rival).opponent===id){
          paired.add(id);
          paired.add(rival);
        }
      }
      const available=[...room.players.keys()].filter(id=>!paired.has(id));
      return Math.min(...available.map(id=>Math.abs((accounts.get(id)?.rating??1000)-account.rating)));
    };
    const averageRating=room=>[...room.players.keys()].reduce((sum,id)=>
      sum+(accounts.get(id)?.rating??1000),0)/Math.max(1,room.players.size);
    matches.sort((a,b)=>nearestRatingGap(a)-nearestRatingGap(b)||
      Math.abs(averageRating(a)-account.rating)-Math.abs(averageRating(b)-account.rating)||
      a.createdAt-b.createdAt);
    join(account,matches[0].code);
  }
  function makeFighter(id,index,member){
    const base=R.fighter(id,accounts.get(id).name,index?670:230,250,100,false,member.loadout);
    base.max=100;
    base.energy=100;
    base.lookIndex=member.lookIndex;
    return base;
  }
  function chooseOpponent(account,data){
    const room=ensureWaitingRoom(account);
    if(room.mode!=='quick')throw problem('Tournament opponents come from the bracket.');
    const opponent=data.opponent||null;
    if(opponent&&(opponent===account.id||!room.players.has(opponent)))throw problem('Choose another player in this room.');
    const member=room.players.get(account.id);
    if(member.opponent===opponent)return;
    member.opponent=opponent;
    clearReady(room);
  }
  function quickPairingOrder(room,ids){
    const unpaired=new Set(ids);
    const paired=[];
    for(const id of ids){
      const rival=room.players.get(id).opponent;
      if(unpaired.has(id)&&unpaired.has(rival)&&room.players.get(rival).opponent===id){
        // Explicitly requested matchups deserve the same fair, randomized
        // mat-side assignment as rating-matched opponents.
        paired.push(...(randomInt(2)?[rival,id]:[id,rival]));
        unpaired.delete(id);
        unpaired.delete(rival);
      }
    }
    // Preserve mutual opponent requests, then pair the remaining players
    // by nearest competitive rating instead of leaving their matchups to
    // the random room shuffle. This reduces avoidable skill mismatches while
    // retaining randomized side assignment inside each bout.
    const remaining=[...unpaired].sort((a,b)=>
      accounts.get(a).rating-accounts.get(b).rating||a.localeCompare(b));
    for(let i=0;i<remaining.length;i+=2){
      const pair=remaining.slice(i,i+2);
      // Randomize mat sides independently from skill-based pairing so the
      // lower-rated fighter is not systematically assigned the same side.
      if(pair.length===2&&randomInt(2))pair.reverse();
      paired.push(...pair);
    }
    return paired;
  }
  function startRound(room,ids,stage='round'){
    room.round++;
    room.stage=stage;
    room.phase='playing';
    room.next=null;
    room.bye=null;
    const contenders=ids.slice();
    if(contenders.length%2){
      const index=contenders.findIndex(id=>id!==room.lastBye);
      room.bye=contenders.splice(index,1)[0];
    }
    room.lastBye=room.bye;
    room.matches=[];
    for(let i=0;i<contenders.length;i+=2){
      const ids=contenders.slice(i,i+2);
      const players=ids.map((id,index)=>makeFighter(id,index,room.players.get(id)));
      const mode=room.mode;
      const duration=mode==='tournament'?300:60;
      const state=R.create(...players,{mode,duration,drawWinner:ids[randomInt(2)]});
      room.matches.push({id:++room.serial,ids,state,forfeited:null,inputs:new Map(),directionSequences:new Map(),taps:new Map(),commands:new Map()});
    }
    for(const id of room.players.keys()){
      const player=accounts.get(id);
      player.watched=null;
      player.vote=false;
    }
  }
  function resetForNextEvent(room){
    room.phase='waiting';
    room.round=0;
    room.stage='round';
    room.bye=null;
    room.lastBye=null;
    room.matches=[];
    room.pastMatches=[];
    room.champion=null;
    room.eliminated=[];
    room.finalists=[];
    room.third=null;
    room.second=null;
    room.next=null;
    room.roundRobin=null;
    room.ratingsRecorded=false;
    room.placementRatingsAwarded=false;
    for(const member of room.players.values()){
      member.ready=false;
      member.opponent=null;
    }
  }
  function ready(account,data){
    const room=roomFor(account);
    if(!room)throw problem('Open a room first.');
    if(room.phase==='results')resetForNextEvent(room);
    if(room.phase!=='waiting')throw problem('Wait for the current event to finish.');
    const member=room.players.get(account.id);
    if(data.ready===false){member.ready=false;return;}
    if(!Array.isArray(data.loadout)||data.loadout.length!==10||
      new Set(data.loadout).size!==10||data.loadout.some(move=>!Number.isInteger(move)||!R.moves[move])){
      throw problem('Equip ten valid moves before getting ready.');
    }
    member.loadout=data.loadout.slice();
    member.lookIndex=Number.isInteger(data.lookIndex)?clamp(data.lookIndex,0,29):0;
    member.ready=true;
    const ids=[...room.players.keys()];
    if(ids.length<room.minimum||(room.mode==='quick'&&ids.length%2)||
      ids.some(id=>!room.players.get(id).ready||now()-accounts.get(id).lastSeen>liveFor))return;
    for(let i=ids.length-1;i>0;i--){
      const other=randomInt(i+1);
      [ids[other],ids[i]]=[ids[i],ids[other]];
    }
    if(room.mode==='tournament'&&ids.length===3){
      const [first,second,third]=ids;
      room.roundRobin={ids,pairs:[[first,second],[second,third],[first,third]],position:0,standings:null};
      startRound(room,room.roundRobin.pairs[0],'round-robin');
      return;
    }
    startRound(room,room.mode==='quick'?quickPairingOrder(room,ids):ids,
      room.mode==='tournament'&&ids.length===2?'final':'round');
  }
  function matchFor(room,id){return room.matches.find(match=>match.ids.includes(id));}
  function input(account,data){
    const room=roomFor(account);
    if(!room||room.phase!=='playing')return;
    const match=matchFor(room,account.id);
    if(!match||data.matchId!==match.id||match.state.winner)return;
    const fighter=match.state.players.find(player=>player.id===account.id);
    // A batch that is resent after a slow or lost reply must not count twice.
    if(typeof data.commandId==='string'&&data.commandId.length>0&&data.commandId.length<=64){
      const seen=match.commands.get(account.id)??new Set();
      if(seen.has(data.commandId))return;
      seen.add(data.commandId);
      if(seen.size>256)seen.delete(seen.values().next().value);
      match.commands.set(account.id,seen);
    }
    const entries=Array.isArray(data.entries)?data.entries.slice(0,64):[];
    for(const entry of entries){
      if(!entry||!roles.has(entry.kind)||!sources[entry.source])continue;
      if(room.inputMode!=='mixed'&&sources[entry.source]!==room.inputMode)continue;
      if(entry.kind==='direction'){
        if(!Number.isFinite(entry.x)||!Number.isFinite(entry.y))continue;
        if(Number.isSafeInteger(data.directionSequence)){
          const key=account.id+':'+String(data.connection??'').slice(0,64);
          if(data.directionSequence<=(match.directionSequences.get(key)??-1))continue;
          // A client may reconnect with a new connection ID. Keep replay protection
          // for recent connections without allowing arbitrary IDs to grow this map
          // for the entire lifetime of a match.
          if(!match.directionSequences.has(key)&&match.directionSequences.size>=8){
            match.directionSequences.delete(match.directionSequences.keys().next().value);
          }
          match.directionSequences.set(key,data.directionSequence);
        }
        const divisor=Math.max(1,Math.hypot(entry.x,entry.y));
        fighter.input={x:clamp(entry.x/divisor,-1,1),y:clamp(entry.y/divisor,-1,1)};
        match.inputs.set(account.id,now());
      }else if(entry.kind==='tap'){
        const contest=match.state.contest;
        if(!contest||contest.start!==entry.contestStart)continue;
        const cutoff=now()-1000;
        const recent=(match.taps.get(account.id)||[]).filter(timestamp=>timestamp>=cutoff);
        if(recent.length<18&&R.tapContest(match.state,fighter)){
          recent.push(now());
          match.taps.set(account.id,recent);
        }
      }else if(entry.kind==='move'&&Number.isInteger(entry.slot)&&entry.slot>=0&&entry.slot<10){
        R.act(match.state,fighter,entry.slot);
      }else if(entry.kind==='quick'&&[0,6,9].includes(entry.move)){
        R.quick(match.state,fighter,entry.move);
      }
    }
  }
  function ranking(room){
    return room.matches.flatMap(match=>match.state.players.map(player=>({
      id:player.id,name:player.name,points:player.points||0,
      scoreMs:match.state.scoreTimes[player.id]??null,
      forfeit:match.forfeited===player.id
    }))).sort((a,b)=>Number(a.forfeit)-Number(b.forfeit)||b.points-a.points||
      (a.scoreMs??Infinity)-(b.scoreMs??Infinity)||
      a.name.localeCompare(b.name));
  }
  function available(room,id){
    return !!id&&room.players.has(id)&&now()-accounts.get(id).lastActivity<=forfeitAfter;
  }
  function advancingPlayers(room){
    return (room.next?.ids??[]).filter(id=>available(room,id));
  }
  function nextMatch(account){
    const room=roomFor(account);
    if(!room?.next||!advancingPlayers(room).includes(account.id)){
      throw problem('There is no next match ready for this player.');
    }
    room.next.ready.add(account.id);
    advanceRoom(room);
  }
  function queueRound(room,ids,stage){
    room.next={ids,stage,ready:new Set()};
  }
  function recordRatings(room,results){
    if(room.ratingsRecorded)return;
    room.ratingsRecorded=true;
    for(const result of results){
      if(!Array.isArray(result.ids)||result.ids.length!==2)continue;
      const [first,second]=result.ids.map(id=>accounts.get(id));
      if(!first||!second)continue;
      // A scheduled round-robin pairing can be recorded as a double forfeit.
      // It has no winner and was never played, so it must not count as a draw.
      if(result.winnerId!==first.id&&result.winnerId!==second.id&&result.winnerId!=='draw')continue;
      const expectedFirst=1/(1+10**((second.rating-first.rating)/400));
      const actualFirst=result.winnerId===first.id?1:result.winnerId===second.id?0:.5;
      const change=Math.round(24*(actualFirst-expectedFirst));
      first.rating=clamp(first.rating+change,100,3000);
      second.rating=clamp(second.rating-change,100,3000);
      first.matches++;
      second.matches++;
      if(actualFirst===1){first.wins++;second.losses++;}
      else if(actualFirst===0){second.wins++;first.losses++;}
      else{first.draws++;second.draws++;}
      if(result.submission&&result.winnerId)accounts.get(result.winnerId).submissions++;
    }
    persist();
  }
  // Rating is awarded only by completed online head-to-head matches.
  function awardTournamentPlacements(room,champion,second){
    if(room.placementRatingsAwarded)return;
    room.placementRatingsAwarded=true;
    const bonuses=new Map();
    const add=(id,place)=>{
      const account=id&&accounts.get(id);
      if(!account||!Number.isInteger(place)||place<1||place>4)return;
      bonuses.set(id,Math.max(bonuses.get(id)||0,[0,100,75,60,45][place]));
    };
    if(room.roundRobin?.standings?.length){
      for(const row of room.roundRobin.standings)add(row.id,row.place);
    }else{
      add(champion,1);
      add(second,2);
      add(room.third,3);
      const bronze=room.pastMatches.findLast(match=>match.stage==='bronze');
      const fourth=bronze?.ids?.find(id=>id!==bronze.winnerId)||
        room.eliminated.filter(player=>player.id!==room.third)
          .sort((a,b)=>b.round-a.round||b.points-a.points)[0]?.id;
      add(fourth,4);
    }
    for(const [id,bonus] of bonuses){
      const account=accounts.get(id);
      account.rating=clamp(account.rating+bonus,100,3000);
    }
    persist();
  }
  function finishTournament(room,champion,second=null){
    room.phase='results';
    room.next=null;
    room.champion=champion??null;
    room.second=second??null;
    recordRatings(room,room.pastMatches);
    awardTournamentPlacements(room,champion,second);
  }
  function finishRoundRobin(room){
    const rows=room.roundRobin.ids.map(id=>({id,wins:0,submissions:0,points:0}));
    const byId=new Map(rows.map(row=>[row.id,row]));
    for(const match of room.pastMatches){
      if(match.stage!=='round-robin')continue;
      for(const score of match.scores||[]){
        byId.get(score.id).points+=score.points;
      }
      const winner=byId.get(match.winnerId);
      if(!winner)continue;
      winner.wins++;
      if(match.submission)winner.submissions++;
    }
    const compare=(a,b)=>b.wins-a.wins||b.submissions-a.submissions||b.points-a.points;
    rows.sort(compare);
    for(let start=0;start<rows.length;){
      let end=start+1;
      while(end<rows.length&&compare(rows[start],rows[end])===0)end++;
      if(end-start===2){
        const direct=room.pastMatches.find(match=>match.stage==='round-robin'&&
          match.ids.includes(rows[start].id)&&match.ids.includes(rows[start+1].id));
        if(direct?.winnerId===rows[start+1].id)[rows[start],rows[start+1]]=[rows[start+1],rows[start]];
        if(direct?.winnerId){
          rows[start].place=start+1;
          rows[start+1].place=start+2;
        }
      }
      // A perfectly tied three-way head-to-head cycle cannot order the podium.
      for(let index=start;index<end;index++)rows[index].place??=start+1;
      start=end;
    }
    room.roundRobin.standings=rows;
    finishTournament(room,rows[0].place===rows[1].place?null:rows[0].id);
  }
  function recordScheduledForfeit(room,ids){
    const winnerId=ids.find(id=>available(room,id))??null;
    room.pastMatches.push({round:room.round+1,stage:'round-robin',ids,names:ids.map(id=>accounts.get(id).name),
      winnerId,winner:accounts.get(winnerId)?.name??null,submission:false,scores:[]});
  }
  function advanceRoundRobin(room){
    const robin=room.roundRobin;
    while(++robin.position<robin.pairs.length){
      const pair=robin.pairs[robin.position];
      if(pair.every(id=>available(room,id))){
        queueRound(room,pair,'round-robin');
        return;
      }
      recordScheduledForfeit(room,pair);
    }
    finishRoundRobin(room);
  }
  function advanceRoom(room){
    if(room.phase!=='playing'||room.matches.some(match=>!match.state.winner))return;
    if(room.mode==='quick'){
      recordRatings(room,room.matches.map(match=>({ids:match.ids,winnerId:match.state.winner,submission:!!match.state.finish})));
      room.phase='results';
      return;
    }
    if(room.next){
      const players=advancingPlayers(room);
      if(players.length<=1){
        const {ids,stage}=room.next;
        if(stage==='round-robin'){
          recordScheduledForfeit(room,ids);
          advanceRoundRobin(room);
          return;
        }
        if(stage==='bronze'){
          room.third=players[0]??null;
          queueRound(room,room.finalists,'final');
          return;
        }
        finishTournament(room,players[0],ids.find(id=>id!==players[0]));
        return;
      }
      if(players.every(id=>room.next.ready.has(id)))startRound(room,players,room.next.stage);
      return;
    }
    room.pastMatches.push(...room.matches.map(match=>({
      round:room.round,stage:room.stage,ids:match.ids,names:match.state.players.map(player=>player.name),
      winnerId:match.state.winner,winner:accounts.get(match.state.winner)?.name??null,
      submission:!!match.state.finish,
      scores:match.state.players.map(player=>({id:player.id,points:player.points||0}))
    })));
    if(room.stage==='round-robin'){
      advanceRoundRobin(room);
      return;
    }
    if(room.stage==='final'){
      const [final]=room.matches;
      finishTournament(room,final.state.winner,final.ids.find(id=>id!==final.state.winner));
      return;
    }
    if(room.stage==='bronze'){
      room.third=room.matches[0].state.winner;
      queueRound(room,room.finalists,'final');
      return;
    }
    for(const match of room.matches){
      const loser=match.state.players.find(player=>player.id!==match.state.winner);
      if(loser&&!match.forfeited)room.eliminated.push({id:loser.id,round:room.round,points:loser.points||0});
    }
    const winners=[...room.matches.map(match=>match.state.winner),room.bye].filter(id=>available(room,id));
    if(winners.length<=1){finishTournament(room,winners[0]);return;}
    if(winners.length>2){queueRound(room,winners,'round');return;}
    room.finalists=winners;
    const bronze=room.eliminated.filter(player=>available(room,player.id))
      .sort((a,b)=>b.round-a.round||b.points-a.points)
      .slice(0,2).map(player=>player.id);
    if(bronze.length===2)queueRound(room,bronze,'bronze');
    else{
      room.third=bronze[0]??null;
      queueRound(room,room.finalists,'final');
    }
  }
  function tick(dt){
    for(const [code,redirect] of redirects)if(redirect.expires<=now())redirects.delete(code);
    for(const room of rooms.values()){
      if(room.phase!=='playing')continue;
      for(const match of room.matches){
        if(match.state.winner)continue;
        const disconnected=match.state.players.find(player=>now()-accounts.get(player.id).lastActivity>forfeitAfter);
        if(disconnected){forfeit(match,disconnected.id);continue;}
        for(const fighter of match.state.players){
          if(now()-(match.inputs.get(fighter.id)??-Infinity)>movementLeaseMs)fighter.input={x:0,y:0};
        }
        R.tick(match.state,dt);
      }
      advanceRoom(room);
    }
    let waitingChanged=false;
    for(const room of rooms.values()){
      if(room.phase==='playing')continue;
      for(const id of room.players.keys()){
        const player=accounts.get(id);
        if(now()-Math.max(player.lastActivity,room.createdAt)>180_000){
          leave(player);
          waitingChanged||=room.phase==='waiting';
        }
      }
    }
    if(waitingChanged)persist();
  }
  function targetFor(code){
    const target=accounts.get(String(code??'').trim().toUpperCase());
    if(!target)throw problem('That friend code was not found.');
    return target;
  }
  function friendRequest(account,data){
    const target=targetFor(data.friendCode);
    if(target.id===account.id)throw problem('That is your own friend code.');
    if(account.friends.has(target.id))throw problem('You are already friends.');
    if(account.requests.has(target.id)){
      connectFriends(account,target);
      return;
    }
    if(target.requests.size>=100)throw problem('This player’s requests are full.');
    target.requests.add(account.id);
  }
  function connectFriends(account,target){
    if(account.friends.size>=100||target.friends.size>=100)throw problem('A friends list is full.');
    account.requests.delete(target.id);
    target.requests.delete(account.id);
    account.friends.add(target.id);
    target.friends.add(account.id);
  }
  function invite(account,data){
    const room=roomFor(account);
    if(!room||!['waiting','playing','results'].includes(room.phase))throw problem('Open a room before inviting friends.');
    const target=targetFor(data.friendCode);
    if(!account.friends.has(target.id))throw problem('Add each other as friends first.');
    if(now()-target.lastSeen>liveFor)throw problem('That friend is offline.');
    target.invites=target.invites.filter(entry=>entry.expires>now()&&entry.roomCode!==room.code).slice(-19);
    target.invites.push({roomCode:room.code,from:account.id,expires:now()+90_000});
  }
  function rematch(account){
    const room=roomFor(account);
    if(!room||room.phase!=='results'||room.players.size<2)throw problem('Battle Again opens after the room finishes.');
    account.vote=true;
    const ids=[...room.players.keys()];
    if(ids.every(id=>accounts.get(id).vote)){
      const next=createRoom(room.host,ids,room);
      redirects.set(room.code,{code:next.code,members:new Set(ids),expires:now()+120_000});
      rooms.delete(room.code);
    }
  }
  const storedActions=new Set(['host','join','enter-room','find-quick','leave','options','ready','invite','invite-answer','world-obstacle','world-gym-start','world-gym-finish','world-moon-complete','campaign-boss-win',
    'friend-request','friend-answer','display-name','rematch']);
  function dispatch(token,data,{includeView=true}={}){
    const account=requirePlayer(token);
    const action=data?.action;
    if(data)updatePresence(account,data);
    switch(action){
      case 'delete-account':{
        leave(account);
        accounts.delete(account.id);
        credentials.delete(account.token);
        for(const other of accounts.values()){
          other.friends.delete(account.id);
          other.requests.delete(account.id);
          other.invites=other.invites.filter(invite=>invite.from!==account.id);
        }
        persist();
        return {deleted:true};
      }
      case 'poll':
      case 'offline':break;
      case 'gym-position':{
        if(![data.x,data.z,data.yaw].every(Number.isFinite))throw problem('Invalid gym position.');
        account.gymPosition={x:clamp(data.x,-18,18),z:clamp(data.z,-17,17),yaw:((data.yaw%6.28318530718)+6.28318530718)%6.28318530718,
          color:/^#[0-9a-f]{6}$/i.test(data.color||'')?data.color:'#e8e8e8',
          skin:/^#[0-9a-f]{6}$/i.test(data.skin||'')?data.skin:'#b77b54',
          hair:Number.isInteger(data.hair)?clamp(data.hair,0,3):0,updatedAt:now()};
        break;
      }
      case 'explore-position':{
        if(![data.x,data.y,data.z,data.yaw].every(Number.isFinite))throw problem('Invalid Explore the Gym position.');
        const roomCode=String(data.roomCode||'').trim().toUpperCase();
        if(roomCode&&!/^\d{5,6}$/.test(roomCode))throw problem('Invalid Explore room code.');
        if(roomCode){
          const activeRoom=roomFor(account);
          if(!activeRoom||activeRoom.code!==roomCode)throw problem('Join that online room before entering its 3D world.');
        }
        account.explorePosition={x:clamp(data.x,-250,250),y:clamp(data.y,-5,40),z:clamp(data.z,-250,250),
          yaw:((data.yaw%6.28318530718)+6.28318530718)%6.28318530718,
          roomCode,
          color:/^#[0-9a-f]{6}$/i.test(data.color||'')?data.color:'#e8e8e8',
          skin:/^#[0-9a-f]{6}$/i.test(data.skin||'')?data.skin:'#b77b54',updatedAt:now()};
        break;
      }
      case 'world-obstacle':{
        const id=String(data.id||''),next=worldObstacles[account.world.obstacles.length];
        if(!next||id!==next)throw problem('Complete the next obstacle in the world route first.');
        account.world.obstacles.push(id);
        if(id==='launch-site-course')account.world.spaceUnlocked=true;
        break;
      }
      case 'world-moon-complete':{
        if(!account.world.spaceUnlocked)throw problem('Unlock the spaceport before completing the Moon mission.');
        account.world.moonMissionComplete=true;
        break;
      }
      case 'world-gym-start':{
        const gym=worldGyms.find(item=>item.id===data.gymId);
        if(!gym)throw problem('That gym does not exist.');
        if(account.world.gymAttempts.includes(gym.id))throw problem('You only get one challenge at this gym.');
        if(account.world.obstacles.length<gym.required)throw problem('Explore farther and complete more obstacles to unlock this gym.');
        account.world.gymAttempts.push(gym.id);
        account.world.activeGymChallenge={gymId:gym.id,startedAt:now()};
        break;
      }
      case 'world-gym-finish':{
        const active=account.world.activeGymChallenge;
        if(!active||active.gymId!==data.gymId)throw problem('Start this gym challenge before finishing it.');
        if(now()-active.startedAt<20_000)throw problem('The gym challenge is not complete yet.');
        const gym=worldGyms.find(item=>item.id===active.gymId);
        if(data.result==='win'){account.world.completedGyms.push(gym.id);}
        else if(data.result!=='loss'&&data.result!=='draw')throw problem('Invalid gym challenge result.');
        delete account.world.activeGymChallenge;
        break;
      }
      case 'campaign-boss-win':{
        const rank=Number(data.rank);
        if(!Number.isSafeInteger(rank)||rank<100||rank>10000||rank%100!==0)throw problem('Only completed boss levels award player rating.');
        const awardId='campaign-boss-'+rank;
        if(!account.bossAwards.includes(awardId)){
          account.bossAwards.push(awardId);
          if(account.bossAwards.length>500)account.bossAwards.splice(0,account.bossAwards.length-500);
          account.rating=clamp(account.rating+50,100,3000);
        }
        break;
      }
      case 'gym-select':{
        const name=gymName(data.name);
        const key=gymKey(name);
        account.gym=name;
        if(!gyms.has(key))gyms.set(key,{name,reputation:0});
        persist();
        break;
      }
      case 'gym-award':{
        const awardId=typeof data.awardId==='string'?data.awardId.slice(0,80):'';
        if(!awardId)throw problem('A valid gym reward ID is required.');
        if(!account.gymAwards.includes(awardId)){
          const key=gymKey(account.gym);
          const gym=gyms.get(key)||{name:account.gym,reputation:0};
          gym.reputation=Math.min(1000000000,gym.reputation+10);
          gyms.set(key,gym);
          account.gymAwards.push(awardId);
          if(account.gymAwards.length>500)account.gymAwards.splice(0,account.gymAwards.length-500);
          persist();
        }
        break;
      }
      case 'display-name':{
        const name=clean(data.name,'');
        if(!name)throw problem('Enter an online display name.');
        account.name=name;
        break;
      }
      case 'host':host(account,data);break;
      case 'join':join(account,String(data.code??'').trim());break;
      case 'enter-room':enterRoom(account,data);break;
      case 'find-quick':findQuickRoom(account,data);break;
      case 'leave':leave(account);break;
      case 'options':{
        const room=ensureWaitingRoom(account);
        if(room.host!==account.id)throw problem('Only the host can change the mode.',403);
        setOptions(room,data);
        break;
      }
      case 'ready':ready(account,data);break;
      case 'next-match':nextMatch(account);break;
      case 'opponent':chooseOpponent(account,data);break;
      case 'input':input(account,data);break;
      case 'spectate':{
        const room=roomFor(account);
        const own=room&&matchFor(room,account.id);
        if(!room||room.phase!=='playing'||(own&&!own.state.winner)||
          !room.matches.some(match=>match.id===data.matchId))throw problem('This match is unavailable to watch.');
        account.watched=data.matchId;
        break;
      }
      case 'friend-request':friendRequest(account,data);break;
      case 'friend-answer':{
        const target=targetFor(data.friendCode);
        if(!account.requests.has(target.id))throw problem('That friend request is no longer available.');
        if(data.accept)connectFriends(account,target);
        else account.requests.delete(target.id);
        break;
      }
      case 'invite':invite(account,data);break;
      case 'invite-answer':{
        const old=account.invites.find(entry=>entry.roomCode===data.code&&entry.expires>now());
        if(!old)throw problem('That invitation expired.');
        if(data.accept)join(account,old.roomCode);
        account.invites=account.invites.filter(entry=>entry!==old);
        break;
      }
      case 'rematch':rematch(account);break;
      default:throw problem('Unknown online action.');
    }
    if(storedActions.has(action))persist();
    if(includeView)return view(account);
  }
  function view(account){
    const room=roomFor(account);
    const own=room&&matchFor(room,account.id);
    const watched=room?.matches.find(match=>match.id===account.watched);
    const selected=own&&!own.state.winner?own:watched||own;
    const champion=accounts.get(room?.champion);
    const sortedAccounts=[...accounts.values()].sort((a,b)=>
      Number(b.matches>0||b.bossAwards?.length>0)-Number(a.matches>0||a.bossAwards?.length>0)||b.rating-a.rating||b.wins-a.wins||
      b.matches-a.matches||a.name.localeCompare(b.name));
    const playerRow=(player,index)=>({
      rank:index+1,name:player.name,rating:player.matches>0||player.bossAwards?.length>0?player.rating:0,wins:player.wins,
      losses:player.losses,draws:player.draws,matches:player.matches,submissions:player.submissions
    });
    const allPlayers=sortedAccounts.map(playerRow);
    const leaderboard=allPlayers.slice(0,10);
    const memberRank=sortedAccounts.findIndex(player=>player.id===account.id)+1;
    const memberName=id=>accounts.get(id)?.name||'Fighter';
    const invites=account.invites.filter(entry=>entry.expires>now()&&
      ['waiting','playing','results'].includes(rooms.get(entry.roomCode)?.phase));
    account.invites=invites;
    const matchView=selected&&{
      id:selected.id,spectating:!selected.ids.includes(account.id),
      state:{...selected.state,rules:{mode:selected.state.rules.mode,duration:selected.state.rules.duration}}
    };
    return {
      me:{id:account.id,name:account.name,rank:memberRank,rating:account.matches>0||account.bossAwards.length>0?account.rating:0,bossAwards:account.bossAwards,gym:account.gym,gymRep:gyms.get(gymKey(account.gym))?.reputation||0,wins:account.wins,
        losses:account.losses,draws:account.draws,matches:account.matches,submissions:account.submissions,world:account.world},
      explorePlayers:[...accounts.values()].filter(player=>player.id!==account.id&&player.explorePosition&&
        player.explorePosition.roomCode===(account.explorePosition?.roomCode||'')&&
        now()-player.explorePosition.updatedAt<5000&&now()-player.lastSeen<=liveFor).map(player=>({
          id:player.id,name:player.name,...player.explorePosition
        })).slice(0,40),
      leaderboard,
      allPlayers,
      gymLeaderboard:[...gyms.values()].sort((a,b)=>b.reputation-a.reputation||a.name.localeCompare(b.name)).slice(0,10).map((gym,index)=>({rank:index+1,name:gym.name,reputation:gym.reputation})),
      friends:[...account.friends].map(id=>({id,name:memberName(id),online:now()-accounts.get(id).lastSeen<=liveFor})),
      requests:[...account.requests].map(id=>({id,name:memberName(id)})),
      invites:invites.map(entry=>({id:entry.roomCode+'-'+entry.from+'-'+entry.expires,code:entry.roomCode,name:memberName(entry.from)})),
      room:room&&{
        code:room.code,host:room.host,mode:room.mode,inputMode:room.inputMode,discoverable:room.discoverable,
        audience:room.audience,minimum:room.minimum,
        phase:room.phase,round:room.round,bye:room.bye?memberName(room.bye):null,byeId:room.bye,
        rest:room.stage==='round-robin'?room.roundRobin.ids.filter(id=>!room.matches[0]?.ids.includes(id)).map(memberName):[],
        roundRobin:room.roundRobin?{total:room.roundRobin.pairs.length,standings:room.roundRobin.standings?.map(row=>({...row,name:memberName(row.id)}))??null}:null,
        players:[...room.players].map(([id,player])=>({id,name:memberName(id),ready:player.ready,opponent:player.opponent,
          inMatch:!!matchFor(room,id)&&!matchFor(room,id).state.winner,
          vote:accounts.get(id).vote,online:now()-accounts.get(id).lastSeen<=liveFor,
          friendRequestSent:room.phase==='waiting'&&id!==account.id&&accounts.get(id).requests.has(account.id),
          gymPosition:accounts.get(id).gymPosition&&now()-accounts.get(id).gymPosition.updatedAt<5000?accounts.get(id).gymPosition:null})),
        gymPlayers:[...room.players.keys()].filter(id=>id!==account.id&&accounts.get(id).gymPosition&&
          now()-accounts.get(id).gymPosition.updatedAt<5000&&now()-accounts.get(id).lastSeen<=liveFor).map(id=>({id,name:memberName(id),...accounts.get(id).gymPosition})),
        matches:room.matches.map(match=>({id:match.id,names:match.state.players.map(player=>player.name),
          complete:!!match.state.winner,winner:match.state.winner==='draw'?'Draw':
            match.state.winner?memberName(match.state.winner):null})),
        pastMatches:room.pastMatches,
        stage:room.stage,
        nextStage:room.next?.stage??null,
        roundBreak:room.next!==null,
        canAdvance:advancingPlayers(room).includes(account.id),
        nextReady:room.next?.ready.has(account.id)??false,
        podium:room.roundRobin?.standings?.map(row=>({...row,name:memberName(row.id)}))??
          [room.champion,room.second,room.third].map((id,index)=>id?
            {id,name:memberName(id),place:index+1}:null).filter(Boolean),
        lastResult:room.pastMatches.findLast(match=>match.ids.includes(account.id))??null,
        ranking:room.phase==='results'&&room.mode==='quick'?ranking(room):null,
        champion:champion?.name??null,
        championId:champion?.id??null,
        liveMatch:matchView??null
      }
    };
  }
  return {register,dispatch,tick};
}
