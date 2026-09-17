import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestFall,FallRequestError,retryDelay,SaveRetryGate} from '../app/fall-demo/request-policy.mjs';
import {fallDiagnostics} from '../careflow-backend/src/fall-diagnostics.js';
test('403 stops the entire save lane including new events until manual reset',async()=>{
 const gate=new SaveRetryGate();let calls=0;
 const task=()=>{calls++;throw new FallRequestError('권한',403)};
 assert.equal((await gate.run(task)).delay,null);
 for(let i=0;i<20;i++)assert.equal((await gate.run(task)).kind,'skipped');
 assert.equal(calls,1);gate.reset();await gate.run(task);assert.equal(calls,2);
});
test('transient failures back off and success resets; only one request is in flight',async()=>{
 const gate=new SaveRetryGate();let complete;
 const pending=gate.run(()=>new Promise(r=>complete=r));
 assert.equal((await gate.run(()=>assert.fail())).kind,'skipped');complete({ok:true});await pending;
 assert.equal((await gate.run(()=>{throw new FallRequestError('offline')})).delay,5000);
 assert.equal((await gate.run(()=>assert.fail())).kind,'skipped');
 gate.nextAt=0;assert.equal((await gate.run(()=>{throw new FallRequestError('offline')})).delay,10000);
 gate.nextAt=0;await gate.run(()=>({ok:true}));assert.equal(gate.failures,0);
 assert.equal(retryDelay(new FallRequestError('',503),99),60000);
 assert.equal(retryDelay(new FallRequestError('',429,'DAILY_LIMIT'),1),null);
});
test('request errors retain status/reference but logs omit tokens and body',async()=>{
 const logs=[];const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 await assert.rejects(requestFall({token:'secret-token',path:'/events',body:{jetson:{signature:'secret-signature'}},log:x=>logs.push(x),fetcher:async()=>new Response(JSON.stringify({error:'서명 오류',code:'JETSON_SIGNATURE_INVALID',requestId:id}),{status:403})}),e=>e.status===403&&e.requestId===id);
 assert.equal(logs[0].method,'POST');assert.ok(!JSON.stringify(logs).includes('secret'));
});
test('HTML errors preserve HTTP status, invalid success is retryable, retry-after respected',async()=>{
 await assert.rejects(requestFall({token:'t',path:'/events',log:()=>{},fetcher:async()=>new Response('forbidden',{status:403})}),e=>e.status===403);
 await assert.rejects(requestFall({token:'t',path:'/events',log:()=>{},fetcher:async()=>new Response('{}',{status:200})}),e=>e.status===502);
 await assert.rejects(requestFall({token:'t',path:'/events',log:()=>{},fetcher:async()=>new Response('{}',{status:429,headers:{'retry-after':'120'}})}),e=>retryDelay(e,1)===120000);
});
test('server logs stable reason and matching reference, never secrets or raw errors',()=>{
 const logs=[];let output;
 const res={statusCode:403,json:x=>{output=x;return x}};
 fallDiagnostics(x=>logs.push(x))({method:'POST',body:{signature:'secret',eventId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},headers:{authorization:'secret'}},res,()=>{});
 res.json({error:'젯슨 사건 서명을 확인하지 못했습니다.'});
 assert.equal(output.code,'JETSON_SIGNATURE_INVALID');assert.equal(output.requestId,logs[0].requestId);
 assert.ok(!JSON.stringify(logs).includes('secret'));assert.equal(logs[0].eventId,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
});

test('invalid old event does not stop different new events',async()=>{
 const gate=new SaveRetryGate();
 assert.equal((await gate.run(()=>{throw new FallRequestError('expired',400)},Date.now(),'old')).delay,null);
 assert.equal((await gate.run(()=>assert.fail(),Date.now(),'old')).kind,'skipped');
 assert.equal((await gate.run(()=>({ok:true}),Date.now(),'new')).kind,'success');
});
