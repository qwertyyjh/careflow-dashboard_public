import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {FallRequestError,requestFall,retryDelay} from '../app/fall-demo/request-policy.mjs';

test('Jetson event displays warning before starting the independent DB save',async()=>{
  const source=await readFile(new URL('../app/fall-demo/JetsonSession.tsx',import.meta.url),'utf8');
  const loop=source.slice(source.indexOf('for(const e of all.flatMap'),source.indexOf('}catch(e){if(current())',source.indexOf('for(const e of all.flatMap')));
  assert.ok(loop.includes('announceFall('));
  assert.ok(loop.includes('saveEvent(e);'));
  assert.ok(loop.indexOf('announceFall(')<loop.indexOf('saveEvent(e);'));
  assert.doesNotMatch(loop,/closed\.has\(|await\s+saveEvent/);
});

test('a distinct event is not blocked by another event save in flight',async()=>{
  const source=await readFile(new URL('../app/fall-demo/JetsonSession.tsx',import.meta.url),'utf8');
  assert.match(source,/const eventKey=`\$\{e\.cameraId\|\|'legacy'\}:\$\{e\.id\}`/);
  assert.match(source,/saving\.current\.has\(eventKey\)/);
  assert.doesNotMatch(source,/saveGate\.current\.busy/);
  assert.match(source,/void fallRequest\('\/events'/);
});

test('fall API starts POST immediately and retains retryable failure metadata',async()=>{
  let called=0;
  const pending=new Promise(()=>{});
  void requestFall({token:'token',path:'/events',body:{eventId:'event-1'},log:()=>{},fetcher:()=>{called++;return pending;}});
  await Promise.resolve();
  assert.equal(called,1);
  assert.equal(retryDelay(new FallRequestError('offline',503),1),5000);
  assert.equal(retryDelay(new FallRequestError('forbidden',403),1),null);
});

test('warning dialog keeps later distinct events queued',async()=>{
  const source=await readFile(new URL('../app/fall-demo/FallWarning.tsx',import.meta.url),'utf8');
  assert.match(source,/setQueue\(q=>\[\.\.\.q,n\]\)/);
  assert.match(source,/다음 \$\{queue\.length-1\}건/);
  assert.match(source,/경고가 표시되는 즉시 DB 저장도 요청합니다/);
});
