import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {pairingTransition,CODE_TTL_MS,ATTEMPT_WINDOW_MS} from '../careflow-backend/src/jetson-pair-state.js';
import {createJetsonPairRouter,postgresPairStore} from '../careflow-backend/src/jetson-pair.js';
const express=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('express');
const now=1_800_000_000_000;
const create={offer:'v=0\r\n',room:'101',beds:6};
const claim={code:'1234-5678',room:'101',beds:6};
const issue=(state,time=now,code='12345678')=>pairingTransition(state,'create',create,time,()=>code);

test('server creates formatted eight digits and stores only hashes',()=>{
  const r=issue();assert.equal(r.status,201);assert.equal(r.body.code,'1234-5678');assert.equal(r.body.expiresAt,now+CODE_TTL_MS);
  assert.equal(JSON.stringify(r.state).includes('12345678'),false);assert.equal(JSON.stringify(r.state).includes(r.body.receiverToken),false);
  assert.equal(r.body.receiverToken.length,64);
});
test('leading zero codes remain eight digits; real RNG returns valid format',()=>{
  assert.equal(issue(null,now,'00001234').body.code,'0000-1234');
  assert.match(pairingTransition(null,'create',create,now).body.code,/^\d{4}-\d{4}$/);
});
test('correct code is immediately one-use, and answer requires separate capability',()=>{
  const a=issue(),b=pairingTransition(a.state,'claim',claim,now+1);assert.equal(b.status,200);assert.equal(b.state.pair.codeHash,undefined);
  assert.equal(pairingTransition(b.state,'claim',claim,now+2).status,400);
  assert.equal(pairingTransition(b.state,'answer',{id:b.body.id,senderToken:'wrong',answer:'v=0'},now+2).status,403);
  const answered=pairingTransition(b.state,'answer',{id:b.body.id,senderToken:b.body.senderToken,answer:'v=0'},now+2);assert.equal(answered.status,200);
  assert.equal(pairingTransition(answered.state,'answer',{id:b.body.id,senderToken:b.body.senderToken,answer:'v=0'},now+3).status,403);
  assert.equal(pairingTransition(answered.state,'poll',{id:a.body.id,receiverToken:'wrong'},now+3).status,403);
  const credentials={id:a.body.id,receiverToken:a.body.receiverToken};assert.equal(pairingTransition(answered.state,'poll',credentials,now+3).body.answer,'v=0');
  const done=pairingTransition(answered.state,'complete',credentials,now+3);assert.equal(done.state.pair,undefined);assert.equal(pairingTransition(done.state,'poll',credentials,now+4).status,404);
});
test('codes expire exactly at two minutes and new code differs from previous',()=>{
  const a=issue();assert.equal(pairingTransition(a.state,'claim',claim,now+CODE_TTL_MS).status,400);
  const expired=pairingTransition(a.state,'poll',{id:a.body.id,receiverToken:a.body.receiverToken},now+CODE_TTL_MS);assert.equal(expired.status,410);
  let calls=0;const next=pairingTransition(expired.state,'create',create,now+CODE_TTL_MS,()=>++calls===1?'12345678':'87654321');
  assert.equal(next.body.code,'8765-4321');assert.equal(calls,2);assert.equal(pairingTransition(next.state,'claim',claim,now+CODE_TTL_MS+1).status,400);
});
test('renewal must not reuse a consumed code and RNG collisions fail closed',()=>{
  const a=issue(),b=pairingTransition(a.state,'claim',claim,now+1);
  assert.equal(issue(b.state,now+2).status,503);assert.equal(issue(b.state,now+2,'22223333').status,201);
});
test('failed claim at expiry does not swallow the receiver renewal signal',()=>{
  const a=issue(),expired=pairingTransition(a.state,'claim',claim,now+CODE_TTL_MS);
  assert.equal(expired.status,400);
  const credentials={id:a.body.id,receiverToken:a.body.receiverToken};
  const poll=pairingTransition(expired.state,'poll',credentials,now+CODE_TTL_MS+1);
  assert.equal(poll.status,410);
  assert.equal(pairingTransition(poll.state,'poll',credentials,now+CODE_TTL_MS+2).status,410);
  assert.equal(JSON.stringify(poll.state).includes(a.body.receiverToken),false);
  const renewed=issue(poll.state,now+CODE_TTL_MS+3,'87654321');
  assert.equal(renewed.status,201);
  assert.equal(pairingTransition(renewed.state,'poll',credentials,now+CODE_TTL_MS+4).status,404);
  assert.equal(renewed.state.failures,1);
});
test('expiry signal requires receiver proof, is bounded and cannot revive a code',()=>{
  const a=issue(),t=now+CODE_TTL_MS;
  const expired=pairingTransition(a.state,'claim',claim,t);
  assert.notEqual(pairingTransition(expired.state,'poll',{id:a.body.id,receiverToken:'wrong'},t+1).status,410);
  assert.equal(pairingTransition(expired.state,'claim',claim,t+1).status,400);
  const gone=pairingTransition(expired.state,'poll',{id:a.body.id,receiverToken:a.body.receiverToken},t+CODE_TTL_MS);
  assert.equal(gone.status,404);assert.equal(gone.state.expiredPair,undefined);
});
test('wrong guesses are limited across renewals, then recover after server window',()=>{
  let r=issue();for(let i=0;i<5;i++){r=pairingTransition(r.state,'claim',{...claim,code:'0000-0000'},now+1+i);assert.equal(r.status,i===4?429:400);}
  const renewed=issue(r.state,now+10,'87654321');assert.equal(renewed.status,201);
  assert.equal(pairingTransition(renewed.state,'claim',{...claim,code:'8765-4321'},now+11).status,429);
  const after=issue(renewed.state,now+ATTEMPT_WINDOW_MS,'22223333');assert.equal(pairingTransition(after.state,'claim',{...claim,code:'2222-3333'},now+ATTEMPT_WINDOW_MS+1).status,200);
});
test('room, beds, malformed code and extra fields cannot bypass matching',()=>{
  const a=issue();for(const body of [{...claim,room:'102'},{...claim,beds:4},{...claim,code:'1234--5678'},{...claim,code:12345678},{...claim,bypass:true}])assert.notEqual(pairingTransition(a.state,'claim',body,now+1).status,200);
  assert.equal(pairingTransition(a.state,'claim',{...claim,code:'12345678'},now+1).status,200);
});
test('UUID alone cannot poll/cancel/complete and cancellation invalidates code',()=>{
  const a=issue();for(const action of ['poll','cancel','complete'])assert.equal(pairingTransition(a.state,action,{id:a.body.id},now+1).status,403);
  const canceled=pairingTransition(a.state,'cancel',{id:a.body.id,receiverToken:a.body.receiverToken},now+1);assert.equal(canceled.status,200);assert.equal(pairingTransition(canceled.state,'claim',claim,now+2).status,400);
});
test('request replacement returns not-found, not expiration that triggers renewal loops',()=>{
  const a=issue(),b=issue(a.state,now+1,'87654321');assert.equal(pairingTransition(b.state,'poll',{id:a.body.id,receiverToken:a.body.receiverToken},now+2).status,404);
});
test('issued code limit cannot be reset by new requests',()=>{
  let state;for(let i=0;i<10;i++){const r=issue(state,now+i,String(10000000+i));assert.equal(r.status,201);state=r.state;}
  assert.equal(issue(state,now+11,'87654321').status,429);
});
test('PostgreSQL transaction serializes owner state and commits failed guesses',async()=>{
  const statements=[];const state=issue().state;
  const client={query:async(sql,args)=>{statements.push({sql,args});if(sql.includes('clock_timestamp'))return{rows:[{now:now+1}]};if(sql.startsWith('SELECT state'))return{rows:[{state}]};return{rows:[]};},release(){statements.push({sql:'RELEASE'});}};
  const r=await postgresPairStore({connect:async()=>client})('owner','claim',{...claim,code:'0000-0000'},{isAdmin:false,hospitalId:'hospital-a'});assert.equal(r.status,400);
  assert.match(statements[1].sql,/pg_advisory_xact_lock/);assert.deepEqual(statements[1].args,['owner']);
  const write=statements.find(s=>s.sql.startsWith('INSERT'));assert.equal(JSON.parse(write.args[1]).failures,1);assert.equal(statements.at(-2).sql,'COMMIT');assert.equal(statements.at(-1).sql,'RELEASE');
});

async function fixture(options={}) {
  const states=new Map(),verified=[];
  const auth={verifyIdToken:async(value,revoked)=>{verified.push(revoked);if(value==='revoked')throw Error();return{uid:value};},getUser:async()=>({disabled:options.disabled||false,emailVerified:options.verified!==false})};
  const pool={query:async()=>({rows:[{name:options.database||'careflow'}]})};
  const store=async(uid,action,body)=>{const r=pairingTransition(states.get(uid),action,body,now);states.set(uid,r.state);return r;};
  const app=express();app.use('/pair',createJetsonPairRouter({pool,auth,store,env:{CAMERA_PAIRING_ENABLED:'true',FALL_DEMO_ALLOWED_UIDS:'owner,other',...options.env}}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const request=async(action,uid,body={},method='POST')=>{const response=await fetch(`http://127.0.0.1:${server.address().port}/pair/${action}`,{method,headers:{...(uid?{Authorization:`Bearer ${uid}`} :{}),'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})});return{status:response.status,body:response.headers.get('content-type')?.includes('json')?await response.json():null,cache:response.headers.get('cache-control')};};
  return{request,verified,close:()=>new Promise(resolve=>server.close(resolve))};
}
test('HTTP pairing requires login, verified allowed active account and revocation check',async()=>{
  const f=await fixture();try{assert.equal((await f.request('create',null,create)).status,401);assert.equal((await f.request('create','outsider',create)).status,403);assert.equal((await f.request('create','revoked',create)).status,401);assert.equal((await f.request('create','owner',create)).status,201);assert.ok(f.verified.every(Boolean));}finally{await f.close();}
  for(const opts of [{disabled:true},{verified:false},{database:'otherdb'},{env:{CAMERA_PAIRING_ENABLED:'false'}}]){const a=await fixture(opts);try{assert.notEqual((await a.request('create','owner',create)).status,201);}finally{await a.close();}}
});
test('HTTP same-owner handshake; another allowed user cannot consume code or poll UUID',async()=>{
  const f=await fixture();try{
    const a=await f.request('create','owner',create);assert.equal(a.cache,'no-store');
    assert.equal((await f.request('claim','other',{...claim,code:a.body.code})).status,400);
    assert.equal((await f.request('poll','other',{id:a.body.id,receiverToken:a.body.receiverToken})).status,404);
    assert.equal((await f.request(a.body.id,'owner',{},'GET')).status,404);
    const b=await f.request('claim','owner',{...claim,code:a.body.code});assert.equal(b.status,200);
    const c=await f.request('answer','owner',{id:b.body.id,senderToken:b.body.senderToken,answer:'v=0'});assert.equal(c.status,200);
    assert.equal((await f.request('poll','owner',{id:a.body.id,receiverToken:a.body.receiverToken})).body.answer,'v=0');
  }finally{await f.close();}
});
test('HTTP rejects oversized signaling before state mutation',async()=>{const f=await fixture();try{assert.equal((await f.request('create','owner',{...create,offer:'v=0'+'a'.repeat(25000)})).status,413);}finally{await f.close();}});
test('Jetson frontend has no legacy URL auto-pair and renews only actual expiry',async()=>{
  const source=await readFile(new URL('../app/fall-demo/JetsonLink.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(source,/parseJetsonLink|api\/camera-pair|exchange\(`\/\$\{/);assert.match(source,/api\/jetson-pair/);assert.match(source,/status===410/);assert.match(source,/8자리 연결 코드 만들기/);assert.match(source,/inputMode="numeric"/);
});
