import test from 'node:test';
import assert from 'node:assert/strict';
import {readPairResponse} from '../app/fall-demo/pair-response.mjs';
test('missing production route returns actionable message instead of HTML parse error',async()=>{
  await assert.rejects(readPairResponse(new Response('<html>Cannot POST /api/jetson-pair/create</html>',{status:404})),e=>e.status===404&&/발급 서버가 아직 준비/.test(e.message));
});
test('expiry and lockout preserve status and retry deadline',async()=>{
  for(const status of [410,429])await assert.rejects(readPairResponse(Response.json({error:'제한',retryAt:123},{status})),e=>e.status===status&&e.retryAt===123);
});
test('valid response passes through; malformed responses fail closed',async()=>{
  assert.deepEqual(await readPairResponse(Response.json({code:'1234-5678'})),{code:'1234-5678'});
  for(const response of [new Response('<html>bad</html>',{status:502}),Response.json(null),Response.json([])])await assert.rejects(readPairResponse(response),/연결 서버/);
});
