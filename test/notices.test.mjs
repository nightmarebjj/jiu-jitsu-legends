import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function recordFriendPresence('),html.indexOf('function onlineStatus('));
test('friends coming online, friend requests, and room invites appear in the top bar for 30 seconds',()=>{
  let now=1000;
  const nodes=new Map(['lobbyNoticeStrip','lobbyOnlineInvite','matchOnlineInvite'].map(id=>[id,{setAttribute(){}}]));
  const network={enabled:true,view:{invites:[],requests:[]},friendPresence:new Map(),
    friendNotice:null,inviteSeenAt:new Map(),requestSeenAt:new Map()};
  const context={network,Date:{now:()=>now},playing:false,ending:false,$:selector=>nodes.get(selector.slice(1)),
    setText(element,text){element.textContent=text;},openNetworkLobby(){}};
  runInNewContext(source,context);
  const draw=()=>runInNewContext('showInviteIndicators()',context);
  runInNewContext("recordFriendPresence([{id:'f',name:'BillyBob',online:true}])",context);
  draw();
  assert.equal(nodes.get('lobbyOnlineInvite').textContent,'BillyBob is online');
  network.view.requests=[{id:'b',name:'BillyBob'}];
  draw();
  assert.equal(nodes.get('lobbyOnlineInvite').textContent,'BillyBob sent you a friend request');
  network.view.invites=[{id:'i',name:'BillyBob'}];
  draw();
  assert.equal(nodes.get('lobbyOnlineInvite').textContent,'BillyBob invited you');
  assert.equal(nodes.get('matchOnlineInvite').hidden,false);
  context.playing=true;
  now+=29000;
  draw();
  assert.equal(nodes.get('lobbyOnlineInvite').hidden,false);
  assert.equal(nodes.get('matchOnlineInvite').disabled,true);
  now+=1001;
  draw();
  assert.equal(nodes.get('lobbyOnlineInvite').hidden,true);
});
