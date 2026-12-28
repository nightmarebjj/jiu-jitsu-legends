import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf("const gamesKey='jjlNamedGamesV1';"),html.indexOf('const roster='));
test('deleting a named world preserves the other world and does not reimport deleted legacy progress',()=>{
  const files=new Map([['raProfile',JSON.stringify({name:'Original',stage:7,coins:880})],['jjlOnlineToken:temporary','temporary-token'],['jjlOnlineToken:original','original-token']]);
  const localStorage={get length(){return files.size;},key:index=>[...files.keys()][index]??null,getItem:key=>files.get(key)??null,setItem:(key,value)=>files.set(key,value),removeItem:key=>files.delete(key)};
  const context={localStorage,R:{moves:Array(22).fill(true)}};
  runInNewContext(source,context);
  runInNewContext(`
    const worlds=readNamedGames();
    worlds.push({id:'temporary',name:'Temp',profile:normalizeProfile(null)});
    writeNamedGames(worlds);
    removeNamedGame('temporary');
  `,context);
  let saved=JSON.parse(files.get('jjlNamedGamesV1'));
  assert.equal(saved.length,1);
  assert.equal(saved[0].profile.stage,7);
  assert.equal(saved[0].profile.coins,880);
  runInNewContext("removeNamedGame('original')",context);
  saved=JSON.parse(files.get('jjlNamedGamesV1'));
  assert.deepEqual(saved,[]);
  assert.equal(runInNewContext('readNamedGames().length',context),0);
  assert.equal(files.has('jjlOnlineToken:original'),false);
});
