import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
test('main browser script parses',()=>{
  assert.ok(scripts.length>1,'expected the main inline browser script');
  new vm.Script(scripts[1][2],{filename:'main-inline.js'});
});
