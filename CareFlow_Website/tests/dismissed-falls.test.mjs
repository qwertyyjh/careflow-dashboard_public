import test from 'node:test';
import assert from 'node:assert/strict';
import {dismissedFalls} from '../app/fall-demo/dismissed-falls.mjs';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),map};};
test('closing first event survives reload but second event still alerts',()=>{
  const s=storage(),a=dismissedFalls(s,'user-a');a.add('event-1');
  const afterReload=dismissedFalls(s,'user-a');
  assert.equal(afterReload.has('event-1'),true);assert.equal(afterReload.has('event-2'),false);
  assert.equal(dismissedFalls(s,'user-b').has('event-1'),false);
  assert.equal(dismissedFalls(s,'').has('event-1'),false);
});
test('storage denied or corrupt keeps in-memory close behavior',()=>{
  for(const s of [null,{getItem(){throw Error();},setItem(){throw Error();}},{getItem:()=>'{',setItem(){}}]){
    const a=dismissedFalls(s,'user');a.add('event-1');assert.equal(a.has('event-1'),true);
  }
});
test('bounded list contains only opaque IDs',()=>{
  const s=storage(),a=dismissedFalls(s,'user');for(let i=0;i<205;i++)a.add(`event-${i}`);
  a.add('Bearer secret value');assert.equal(a.has('Bearer secret value'),false);
  const b=dismissedFalls(s,'user');assert.equal(b.has('event-0'),false);assert.equal(b.has('event-204'),true);
  assert.equal(JSON.parse([...s.map.values()][0]).length,200);
});
