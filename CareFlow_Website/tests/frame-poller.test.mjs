import test from 'node:test';
import assert from 'node:assert/strict';
import {createFramePoller,videoRecoveryDue} from '../app/fall-demo/frame-poller.mjs';
const flush=()=>new Promise(r=>setImmediate(r));
function fixture(load){const frames=[],errors=[],timers=[];return {frames,errors,timers,p:createFramePoller({load,onFrame:f=>frames.push(f),onError:e=>errors.push(e),setTimer:fn=>{timers.push(fn);return fn;},clearTimer:fn=>{const i=timers.indexOf(fn);if(i>=0)timers.splice(i,1);}})};}
test('slow frame requests never overlap and only schedule after completion',async()=>{
 let resolve,calls=0;const f=fixture(()=>{calls++;return new Promise(r=>resolve=r);});f.p.start();f.p.start();assert.equal(calls,1);assert.equal(f.timers.length,0);
 resolve('frame1');await flush();assert.deepEqual(f.frames,['frame1']);assert.equal(f.timers.length,1);f.timers.shift()();assert.equal(calls,2);f.p.stop();resolve('late');await flush();assert.deepEqual(f.frames,['frame1']);assert.equal(f.timers.length,0);
});
test('camera cleanup drops late results and resume starts only one request',async()=>{
 let resolve,calls=0;const f=fixture(()=>{calls++;return new Promise(r=>resolve=r);});f.p.start();f.p.stop();f.p.start();assert.equal(calls,1);resolve('old-camera');await flush();assert.deepEqual(f.frames,[]);assert.equal(f.timers.length,1);f.timers.shift()();assert.equal(calls,2);f.p.stop();resolve('discard');await flush();
});
test('401 and 403 stop fallback requests; transient failure retries serially',async()=>{
 for(const status of [401,403,503]){const f=fixture(async()=>{throw {status};});f.p.start();await flush();assert.equal(f.errors.length,1);assert.equal(f.timers.length,status===503?1:0);f.p.stop();}
});

test('video recovery starts at three seconds without a new frame',()=>{
 const base={lastFrame:1000,startedAt:100,onscreen:true,hidden:false};
 assert.equal(videoRecoveryDue({...base,now:3999}),false);
 assert.equal(videoRecoveryDue({...base,now:4000}),true);
 assert.equal(videoRecoveryDue({...base,now:4100,lastFrame:4000}),false);
 assert.equal(videoRecoveryDue({...base,lastFrame:0,now:3100}),true);
 assert.equal(videoRecoveryDue({...base,now:4000,hidden:true}),false);
 assert.equal(videoRecoveryDue({...base,now:4000,onscreen:false}),false);
});
