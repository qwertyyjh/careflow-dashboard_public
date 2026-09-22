import test from 'node:test';
import assert from 'node:assert/strict';
import {statusPollDelay} from '../app/fall-demo/status-poll-policy.mjs';
test('visible camera includes response duration in its 250 ms cadence',()=>{
  assert.equal(statusPollDelay({viewing:true,elapsed:80}),170);
  assert.equal(statusPollDelay({viewing:true,elapsed:800}),50);
});
test('hidden screens and failures keep a bounded background request rate',()=>{
  assert.equal(statusPollDelay({viewing:true,hidden:true,elapsed:80}),920);
  assert.equal(statusPollDelay({viewing:false,elapsed:80}),920);
  assert.equal(statusPollDelay({viewing:true,failed:true,elapsed:800}),1000);
});
