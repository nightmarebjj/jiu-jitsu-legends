import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { readFileSync, writeFileSync, renameSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { createMultiplayer } from './multiplayer.mjs';
import { createPostgresStore } from './storage.mjs';

const directory=dirname(fileURLToPath(import.meta.url));
// Ensure the locally bundled Three.js module exists even when the host starts
// the server directly instead of running npm's prestart lifecycle hook.
const threeSource=resolve(directory,'node_modules','three','build','three.module.js');
const threeDestination=resolve(directory,'public','vendor','three.module.js');
mkdirSync(dirname(threeDestination),{recursive:true});
copyFileSync(threeSource,threeDestination);
const page=readFileSync(resolve(directory,'public/index.html'),'utf8');
const engine=page.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)?.[0].slice(8,-9);
if(!engine)throw new Error('The game engine is missing from public/index.html.');
const context=createContext({});
runInContext(engine,context);
const dataFile=resolve(process.env.JJL_DATA||resolve(directory,'data','players.json'));
const persistent=process.env.JJL_EPHEMERAL!=='1';
const database=process.env.DATABASE_URL?createPostgresStore({connectionString:process.env.DATABASE_URL}):null;
let players=[];
if(database){
  players=await database.load();
  console.log('Loaded Jiu-Jitsu Legends state from Neon PostgreSQL.');
}else if(persistent){
  mkdirSync(dirname(dataFile),{recursive:true});
  if(process.env.JJL_RESET_PROGRESS==='1'){
    try{
      const backup=dataFile+'.pre-reset-'+Date.now()+'.json';
      copyFileSync(dataFile,backup);
      console.log('Saved pre-reset progress backup at '+backup);
    }catch(error){
      if(error.code!=='ENOENT')throw error;
      console.log('No existing save file was present to back up.');
    }
    players={accounts:[],gyms:[],waitingRooms:[]};
    writeFileSync(dataFile,JSON.stringify(players),{mode:0o600});
    console.log('JJL progress reset completed: accounts, gyms, and waiting rooms cleared.');
  }else{
    let saved;
    try{saved=readFileSync(dataFile,'utf8');}
    catch(error){if(error.code!=='ENOENT')throw error;}
    if(saved!==undefined){
      try{
        const parsed=JSON.parse(saved);
        const accounts=Array.isArray(parsed)?parsed:parsed?.accounts;
        const rooms=parsed?.waitingRooms??[];
        const gyms=parsed?.gyms??[];
        if(!Array.isArray(accounts)||!Array.isArray(rooms)||!Array.isArray(gyms)||
          gyms.some(row=>!row||typeof row.name!=='string'||!Number.isSafeInteger(row.reputation)||row.reputation<0)||
          accounts.some(row=>!row||typeof row.id!=='string'||typeof row.token!=='string'||
            (row.friends!=null&&!Array.isArray(row.friends))||
            (row.requests!=null&&!Array.isArray(row.requests))||
            (row.invites!=null&&(!Array.isArray(row.invites)||row.invites.some(invite=>!invite))))||
          rooms.some(row=>!row||!Array.isArray(row.members))){
          throw new SyntaxError('Invalid multiplayer save');
        }
        players=parsed;
      }catch(error){
        if(!(error instanceof SyntaxError))throw error;
        const backup=dataFile+'.corrupt-'+Date.now();
        renameSync(dataFile,backup);
        console.error('Moved corrupt multiplayer save to '+backup+' and started with an empty save.');
      }
    }
  }
}
const game=createMultiplayer(context.Roll,{initial:players,store:database?(data)=>database.save(data):persistent?(data)=>{
  writeFileSync(dataFile+'.tmp',JSON.stringify(data),{mode:0o600});
  renameSync(dataFile+'.tmp',dataFile);
}:null});
const onRender=process.env.RENDER==='true';
const host=process.env.JJL_HOST||(onRender?'0.0.0.0':'127.0.0.1');
const port=Number(process.env.JJL_PORT||(onRender?(process.env.PORT||10000):3095));
const rates=new Map();
function json(res,status,value){
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'strict-origin-when-cross-origin'});
  res.end(JSON.stringify(value));
}
async function readBody(req){
  let size=0;
  const parts=[];
  for await(const part of req){
    size+=part.length;
    if(size>32768)throw Object.assign(new Error('Request is too large.'),{status:413});
    parts.push(part);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}
  catch{throw Object.assign(new Error('Invalid request.'),{status:400});}
}
function limitRegistration(address){
  const time=Date.now();
  const current=rates.get(address);
  if(!current||time-current.at>60_000){
    // Keep the per-IP limiter bounded even during bursts from many unique IPs.
    if(!current&&rates.size>=10_000)rates.delete(rates.keys().next().value);
    rates.set(address,{at:time,count:1});
    return;
  }
  if(++current.count>12)throw Object.assign(new Error('Try again in a minute.'),{status:429});
}
const streamCounts=new Map();
let openStreams=0;
const maxStreams=500;
const maxStreamsPerAddress=8;
function streamMatch(res,token,connection,address){
  const snapshot=()=>game.dispatch(token,{action:'poll',connection});
  const current=snapshot();
  if(current.room?.phase!=='playing'){
    json(res,409,{error:'Wait for the match to start.'});
    return;
  }
  const count=streamCounts.get(address)||0;
  if(openStreams>=maxStreams||count>=maxStreamsPerAddress){
    json(res,503,{error:'Live match connections are full. Reconnect shortly.'});
    return;
  }
  openStreams++;
  streamCounts.set(address,count+1);
  let released=false;
  const release=()=>{
    if(released)return;
    released=true;
    openStreams=Math.max(0,openStreams-1);
    const remaining=(streamCounts.get(address)||1)-1;
    if(remaining>0)streamCounts.set(address,remaining);
    else streamCounts.delete(address);
  };
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','x-accel-buffering':'no','x-frame-options':'DENY','referrer-policy':'strict-origin-when-cross-origin','x-content-type-options':'nosniff'});
  const write=view=>res.write('data: '+JSON.stringify({...view,serverSnapshotAt:Date.now()})+'\n\n');
  write(current);
  const updates=setInterval(()=>{
    if(res.destroyed||res.writableNeedDrain)return;
    const view=snapshot();
    write(view);
    if(view.room?.phase!=='playing')res.end();
  },50);
  res.once('close',()=>{clearInterval(updates);release();});
}
const server=createServer(async(req,res)=>{
  const enteredAt=performance.now();
  try{
    const url=new URL(req.url,'http://localhost');
    if((req.method==='GET'||req.method==='HEAD')&&url.pathname.startsWith('/godot/')){
      let relativePath;
      try{relativePath=decodeURIComponent(url.pathname.slice('/godot/'.length));}
      catch{json(res,400,{error:'Invalid asset path.'});return;}
      if(!relativePath||relativePath.endsWith('/'))relativePath+='index.html';
      const root=resolve(directory,'public','godot');
      const assetPath=resolve(root,relativePath);
      if(!assetPath.startsWith(root+sep)){json(res,404,{error:'Page not found.'});return;}
      if(!existsSync(assetPath)){json(res,404,{error:'3D build is not published yet.'});return;}
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.wasm':'application/wasm','.pck':'application/octet-stream','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8'};
      const content=readFileSync(assetPath);
      res.writeHead(200,{'content-type':types[extname(assetPath)]||'application/octet-stream','cache-control':'no-cache, no-store, must-revalidate','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin','cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'require-corp','cross-origin-resource-policy':'same-origin'});
      res.end(req.method==='HEAD'?'':content);
      return;
    }
    if((req.method==='GET'||req.method==='HEAD')&&url.pathname.startsWith('/battle/')){
      let relativePath;
      try{relativePath=decodeURIComponent(url.pathname.slice('/battle/'.length));}
      catch{json(res,400,{error:'Invalid asset path.'});return;}
      if(!relativePath||relativePath.endsWith('/'))relativePath+='index.html';
      const root=resolve(directory,'public','battle');
      const assetPath=resolve(root,relativePath);
      if(!assetPath.startsWith(root+sep)){json(res,404,{error:'Page not found.'});return;}
      if(!existsSync(assetPath)){json(res,404,{error:'3D battle asset not found.'});return;}
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.pck':'application/octet-stream','.bin':'application/octet-stream','.ttf':'font/ttf'};
      const content=readFileSync(assetPath);
      res.writeHead(200,{'content-type':types[extname(assetPath).toLowerCase()]||'application/octet-stream','cache-control':'no-cache, no-store, must-revalidate','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin','cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'require-corp','cross-origin-resource-policy':'same-origin'});
      res.end(req.method==='HEAD'?'':content);
      return;
    }
    if((req.method==='GET'||req.method==='HEAD')&&url.pathname==='/vendor/three.module.js'){
      const engineFile=readFileSync(resolve(directory,'public','vendor','three.module.js'));
      res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff','x-frame-options':'DENY'});
      res.end(req.method==='HEAD'?'':engineFile);
      return;
    }
    if((req.method==='GET'||req.method==='HEAD')&&url.pathname==='/sitemap.xml'){
      const sitemap=readFileSync(resolve(directory,'public','sitemap.xml'));
      res.writeHead(200,{'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=3600','x-content-type-options':'nosniff'});
      res.end(req.method==='HEAD'?'':sitemap);
      return;
    }
    if((req.method==='GET'||req.method==='HEAD')&&url.pathname==='/robots.txt'){
      const robots='User-agent: Google-InspectionTool\nAllow: /\n\nUser-agent: Googlebot\nAllow: /\n\nUser-agent: *\nAllow: /\n\nSitemap: https://jiu-jitsu-legends.onrender.com/sitemap.xml\n';
      res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-cache, no-store, must-revalidate','pragma':'no-cache','expires':'0','x-content-type-options':'nosniff'});
      res.end(req.method==='HEAD'?'':robots);
      return;
    }
    if((req.method==='GET'||req.method==='HEAD')&&['/','/index.html','/Jiu-Jitsu-Legends.html'].includes(url.pathname)){
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'strict-origin-when-cross-origin'});
      res.end(req.method==='HEAD'?'':page);
      return;
    }
    if(req.method==='GET'&&url.pathname==='/api/online'){json(res,200,{online:true});return;}
    if(req.method!=='POST'||url.pathname!=='/api/online'){json(res,404,{error:'Page not found.'});return;}
    if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'Use a JSON request.'});return;}
    const body=await readBody(req);
    if(body?.action==='register'){
      const auth=req.headers.authorization?.startsWith('Bearer ');
      if(auth)throw Object.assign(new Error('Already signed in.'),{status:400});
      limitRegistration(req.socket.remoteAddress);
      json(res,201,game.register(body.name));
    }else{
      const token=req.headers.authorization?.replace(/^Bearer /,'');
      if(body?.action==='stream')streamMatch(res,token,body.connection,req.socket.remoteAddress||'unknown');
      else if(body?.action==='input'){
        const view=game.dispatch(token,body,{includeView:body.noSnapshot!==true});
        res.setHeader('server-timing','game;dur='+(performance.now()-enteredAt).toFixed(2));
        if(view)json(res,200,{...view,serverSnapshotAt:Date.now()});
        else res.writeHead(204,{'cache-control':'no-store'}).end();
      }else{
        const view=game.dispatch(token,body);
        json(res,200,body?.action==='poll'?{...view,serverSnapshotAt:Date.now()}:view);
      }
    }
  }catch(error){
    if(!error.status)console.error(error);
    if(!res.headersSent&&!res.destroyed)json(res,error.status||500,{error:error.status?error.message:'Online play is temporarily unavailable.'});
  }
});
const matchSockets=new WebSocketServer({noServer:true,maxPayload:8192});
const socketCounts=new Map();
let openSockets=0;
const maxSockets=500;
const maxSocketsPerAddress=8;
function sameOrigin(req){
  const origin=req.headers.origin;
  if(!origin)return true; // Native clients and local integration tests may omit Origin.
  try{
    const parsed=new URL(origin);
    const forwarded=req.headers['x-forwarded-proto'];
    const protocol=typeof forwarded==='string'?forwarded.split(',')[0].trim():
      (req.socket.encrypted?'https':'http');
    return parsed.host.toLowerCase()===String(req.headers.host||'').toLowerCase()&&
      parsed.protocol===protocol+':';
  }catch{return false;}
}
server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/api/match-socket'||!sameOrigin(req)){
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    return;
  }
  const address=req.socket.remoteAddress||'unknown';
  const count=socketCounts.get(address)||0;
  if(openSockets>=maxSockets||count>=maxSocketsPerAddress){
    socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    return;
  }
  matchSockets.handleUpgrade(req,socket,head,client=>{
    openSockets++;
    socketCounts.set(address,count+1);
    client.once('close',()=>{
      openSockets=Math.max(0,openSockets-1);
      const remaining=(socketCounts.get(address)||1)-1;
      if(remaining>0)socketCounts.set(address,remaining);
      else socketCounts.delete(address);
    });
    matchSockets.emit('connection',client);
  });
});
matchSockets.on('connection',client=>{
  let token,connection,updates;
  const authDeadline=setTimeout(()=>client.close(1008,'Sign in first'),2000);
  const messageWindow={started:Date.now(),count:0};
  const flush=()=>{
    if(client.readyState!==WebSocket.OPEN||client.bufferedAmount>32768)return;
    const view=game.dispatch(token,{action:'poll',connection});
    client.send(JSON.stringify({...view,serverSnapshotAt:Date.now()}));
    if(view.room?.phase!=='playing')client.close(1000,'Match ended');
  };
  client.on('error',()=>{});
  client.on('close',()=>{
    clearTimeout(authDeadline);
    clearInterval(updates);
  });
  client.on('message',raw=>{
    try{
      const now=Date.now();
      if(now-messageWindow.started>=1000){messageWindow.started=now;messageWindow.count=0;}
      if(++messageWindow.count>80)throw Error('Message rate exceeded');
      if(raw.length>8192)throw Error('Message too large');
      const data=JSON.parse(raw.toString());
      if(!token){
        if(data.action!=='auth'||typeof data.token!=='string'||data.token.length>128||
          typeof data.connection!=='string'||data.connection.length<8||data.connection.length>64)
          throw Error('Sign in first');
        const view=game.dispatch(data.token,{action:'poll',connection:data.connection});
        if(view.room?.phase!=='playing')throw Error('Match unavailable');
        token=data.token;
        connection=data.connection;
        clearTimeout(authDeadline);
        updates=setInterval(flush,50);
        flush();
      }else if(data.action==='input'){
        const entries=Array.isArray(data.entries)?data.entries.slice(0,24):[data.direction];
        game.dispatch(token,{action:'input',connection,matchId:data.matchId,commandId:data.commandId,
          directionSequence:data.directionSequence,entries},{includeView:false});
        if(typeof data.commandId==='string'&&data.commandId.length<=64&&client.readyState===WebSocket.OPEN){
          client.send(JSON.stringify({type:'input-ack',commandId:data.commandId}));
        }
      }else throw Error('Unsupported message');
    }catch{
      client.close(1008,'Match unavailable');
    }
  });
});
let tickAt=performance.now();
const timer=setInterval(()=>{
  const next=performance.now();
  game.tick(Math.min(.20,(next-tickAt)/1000));
  tickAt=next;
},25);
const cleanup=setInterval(()=>{const time=Date.now();for(const [key,value] of rates)if(time-value.at>60_000)rates.delete(key);},60_000);
server.on('close',()=>{clearInterval(timer);clearInterval(cleanup);});
async function shutdown(){
  server.close();
  try{await database?.flush();}catch(error){console.error('Final Neon save failed:',error);}
  try{await database?.close();}catch(error){console.error('Neon connection close failed:',error);}
}
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
server.listen(port,host,()=>console.log('Jiu-Jitsu Legends online at http://'+host+':'+server.address().port));
