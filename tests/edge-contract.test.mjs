import {test} from 'node:test';
import assert from 'node:assert/strict';
import {edgeConnection,validateEdgeStatus,decodeEdgeFrame} from '../app/fall-demo/edge-contract.mjs';
const token='a'.repeat(43);
test('device keys only go to exact HTTPS Tailscale origins',()=>{
  assert.equal(edgeConnection('https://camera.example.ts.net',token).origin,'https://camera.example.ts.net');
  for(const url of ['http://camera.example.ts.net','https://camera.ts.net.evil.test','https://camera.example.ts.net/?key=x','https://camera.example.ts.net/path','https://user@camera.example.ts.net','https://camera.example.ts.net:8443','https://example.com'])assert.throws(()=>edgeConnection(url,token));
  assert.throws(()=>edgeConnection('https://camera.example.ts.net','short'));
});
const status=()=>({bootId:'boot',captureId:'capture',width:640,height:360,config:null,configVersion:0,appliedVersion:0,state:'unknown',detail:'ready',results:{},events:[],sequence:0});
test('reject malformed device events before alert rendering',()=>{
  const s=status();s.events=[{id:'event',roomId:'101',regionId:'1',at:Date.now(),acknowledged:false,configVersion:1,sequence:1}];
  assert.equal(validateEdgeStatus(s),s);
  for(const patch of [{at:Infinity},{at:-1},{acknowledged:'false'},{roomId:'<script>'},{regionId:'7'},{id:''}]){const bad=structuredClone(s);Object.assign(bad.events[0],patch);assert.throws(()=>validateEdgeStatus(bad));}
  assert.throws(()=>validateEdgeStatus({...s,events:Array(201).fill(s.events[0])}));
  assert.throws(()=>validateEdgeStatus({...s,results:{1:{state:'normal'}}}));
});
test('reject malformed polygons and require known device state',()=>{
  assert.throws(()=>validateEdgeStatus({...status(),state:'normal'}));
  assert.throws(()=>validateEdgeStatus({...status(),config:{roomId:'101',beds:[{id:'1',points:null}],floor:[]}}));
});

test('stream frames are bounded JPEG with camera identity',()=>{
  assert.equal(decodeEdgeFrame(JSON.stringify({jpeg:'/9j/2Q==',captureId:'camera'})).captureId,'camera');
  assert.equal(decodeEdgeFrame('{"waiting":true}'),null);
  for(const p of [{jpeg:'<svg>',captureId:'camera'},{jpeg:'/9j/2Q=='},{jpeg:'/9j/2Q==',captureId:''}])assert.throws(()=>decodeEdgeFrame(JSON.stringify(p)));
  assert.throws(()=>decodeEdgeFrame('a'.repeat(2800001)));
});

test('person detections and hold progress are bounded before display',()=>{
 const good={...status(),holdSeconds:{1:2.5},modelFile:'careflow_yolov8n-pose_best.pt',detections:[{box:[.1,.1,.5,.8],confidence:.85,label:'standing',track:1}]};
 assert.equal(validateEdgeStatus(good),good);
 for(const patch of [{holdSeconds:{1:4}},{holdSeconds:{1:NaN}},{detections:[{...good.detections[0],box:[0,0,2,2]}]},{detections:[{...good.detections[0],confidence:2}]},{detections:Array(31).fill(good.detections[0])}])assert.throws(()=>validateEdgeStatus({...good,...patch}));
});

test('automatic floor status is bounded and old devices remain compatible',()=>{
 const good={...status(),autoFloor:{available:true,state:'ready',coverage:.12}};
 assert.equal(validateEdgeStatus(good),good);
 assert.equal(validateEdgeStatus(status()).autoFloor,undefined);
 for(const value of [{available:'true',state:'ready',coverage:.1},{available:true,state:'normal',coverage:.1},{available:true,state:'ready',coverage:2},{available:true,state:'ready',coverage:NaN}])assert.throws(()=>validateEdgeStatus({...status(),autoFloor:value}));
});
