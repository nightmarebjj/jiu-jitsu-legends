import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { createMultiplayer } from './multiplayer.mjs';

const directory=dirname(fileURLToPath(import.meta.url));
const page=readFileSync(resolve(directory,'public/index.html'),'utf8');
const engine=page.match(/<script>\(function\(root\)\{[\s\S]*?<\/script>/)?.[0].slice(8,-9);
if(!engine)throw new Error('The game engine is missing from public/index.html.');
const context=createContext({});
runInContext(engine,context);
const dataFile=resolve(process.env.JJL_DATA||resolve(directory,'data','players.json'));
const persistent=process.env.JJL_EPHEMERAL!=='1';
let players=[];
if(persistent){
  mkdirSync(dirname(dataFile),{recursive:true});
  try{players=JSON.parse(readFileSync(dataFile,'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
}
const game=createMultiplayer(context.Roll,{initial:players,store:persistent?(data)=>{
  writeFileSync(dataFile+'.tmp',JSON.stringify(data),{mode:0o600});
  renameSync(dataFile+'.tmp',dataFile);
}:null});
const host=process.env.JJL_HOST||'127.0.0.1';
const port=Number(process.env.JJL_PORT||3095);
const rates=new Map();
function json(res,status,value){
  res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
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
  if(!current||time-current.at>60_000){rates.set(address,{at:time,count:1});return;}
  if(++current.count>12)throw Object.assign(new Error('Try again in a minute.'),{status:429});
}
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if((req.method==='GET'||req.method==='HEAD')&&['/','/index.html','/Jiu-Jitsu-Legends.html'].includes(url.pathname)){
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'});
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
      json(res,200,game.dispatch(token,body));
    }
  }catch(error){
    if(!error.status)console.error(error);
    if(!res.headersSent&&!res.destroyed)json(res,error.status||500,{error:error.status?error.message:'Online play is temporarily unavailable.'});
  }
});
let tickAt=performance.now();
const timer=setInterval(()=>{
  const next=performance.now();
  game.tick(Math.min(.20,(next-tickAt)/1000));
  tickAt=next;
},25);
const cleanup=setInterval(()=>{const time=Date.now();for(const [key,value] of rates)if(time-value.at>60_000)rates.delete(key);},60_000);
server.on('close',()=>{clearInterval(timer);clearInterval(cleanup);});
server.listen(port,host,()=>console.log('Jiu-Jitsu Legends online at http://'+host+':'+port));
