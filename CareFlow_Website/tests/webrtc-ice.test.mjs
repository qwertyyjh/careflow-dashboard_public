import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForIceGathering} from '../app/fall-demo/webrtc-ice.mjs';

test('an already complete peer does not add an ICE listener',async()=>{
 const peer={iceGatheringState:'complete',addEventListener(){throw Error('must not listen');},removeEventListener(){}};
 await waitForIceGathering(peer,10);
});

test('the offer waits until ICE gathering completes',async()=>{
 let listener;
 const peer={iceGatheringState:'gathering',addEventListener(_name,fn){listener=fn;},removeEventListener(_name,fn){assert.equal(fn,listener);}};
 const pending=waitForIceGathering(peer,100);
 peer.iceGatheringState='complete';listener();
 await pending;
});
