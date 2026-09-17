import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticJetsonAddress,defaultJetsonOrigin} from '../app/fall-demo/jetson-autoconnect.mjs';
import {edgeConnection} from '../app/fall-demo/edge-contract.mjs';
test('restore saved Jetson address and support direct Jetson Chromium launch',()=>{
 assert.equal(automaticJetsonAddress('https://another.example.ts.net','Mac',''),'https://another.example.ts.net');
 assert.equal(automaticJetsonAddress('','Mozilla/5.0 (X11; Linux aarch64) Chrome/120',''),defaultJetsonOrigin);
 assert.equal(automaticJetsonAddress('','Mac','?edge=capture'),defaultJetsonOrigin);
 for(const platform of ['Mac','Windows','Linux aarch64','Android','iPhone'])
   assert.equal(automaticJetsonAddress('',platform,''),defaultJetsonOrigin);
 assert.equal(edgeConnection(defaultJetsonOrigin,'').key,'');
 assert.throws(()=>edgeConnection('https://evil.test',''));
});
