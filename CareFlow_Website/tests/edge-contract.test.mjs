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
 const joints=Array.from({length:17},(_,i)=>[.2+i*.01,.3+i*.01,.9]);
 const good={...status(),holdSeconds:{1:2.5},modelFile:'careflow_pose_n_feature_extractor_best.pt',models:{pose:'careflow_pose_n_feature_extractor_best.pt',detect:'careflow_detect_n_feature_extractor_best.pt',classifier:'pose_classifier_final2.engine',fusion:'required',modelSet:'n'},detections:[{box:[.1,.1,.5,.8],confidence:.85,label:'standing_out_of_bed',track:1,poseLabel:'standing_out_of_bed',poseConfidence:.85,detectLabel:'standing_out_of_bed',detectConfidence:.81,keypoints:joints,teamLabel:'standing_out_of_bed',teamConfidence:.9,inSafeZone:false}]};
 assert.equal(validateEdgeStatus(good),good);
 for(const patch of [{holdSeconds:{1:4}},{holdSeconds:{1:NaN}},{models:{...good.models,fusion:'optional'}},{models:{...good.models,modelSet:'mixed'}},{detections:[{...good.detections[0],box:[0,0,2,2]}]},{detections:[{...good.detections[0],keypoints:undefined}]},{detections:[{...good.detections[0],keypoints:joints.slice(0,16)}]},{detections:[{...good.detections[0],teamLabel:'fall'}]},{detections:[{...good.detections[0],confidence:2}]},{detections:Array(31).fill(good.detections[0])}])assert.throws(()=>validateEdgeStatus({...good,...patch}));
});

test('three-model event evidence is bounded before browser alert',()=>{
 const good=status();good.events=[{id:'event',roomId:'101',regionId:'1',at:Date.now(),acknowledged:false,configVersion:1,sequence:1,evidence:{poseClass:'supine_in_bed',detectClass:'left_side_in_bed',teamClass:'lying_out_of_bed',teamConfidence:.91,inSafeZone:false,decision:'three-model-zone-duration'}}];
 assert.equal(validateEdgeStatus(good),good);
 for(const evidence of [{...good.events[0].evidence,teamClass:'fall'},{...good.events[0].evidence,teamConfidence:2},{...good.events[0].evidence,extra:true}])assert.throws(()=>validateEdgeStatus({...good,events:[{...good.events[0],evidence}]}));
});

test('automatic floor status is bounded and old devices remain compatible',()=>{
 const good={...status(),autoFloor:{available:true,state:'ready',coverage:.12}};
 assert.equal(validateEdgeStatus(good),good);
 assert.equal(validateEdgeStatus(status()).autoFloor,undefined);
 for(const value of [{available:'true',state:'ready',coverage:.1},{available:true,state:'normal',coverage:.1},{available:true,state:'ready',coverage:2},{available:true,state:'ready',coverage:NaN}])assert.throws(()=>validateEdgeStatus({...status(),autoFloor:value}));
});

test('multi-camera response rejects duplicate cameras and cross-camera events',async()=>{
 const {validateCameraStatuses}=await import('../app/fall-demo/edge-contract.mjs');
 const cameras=['a','b','c'].map(cameraId=>({...status(),cameraId,cameraLabel:cameraId,events:[{id:'same-event',cameraId,cameraLabel:cameraId,roomId:'101',regionId:'1',at:Date.now(),acknowledged:false,configVersion:1,sequence:1}]}));
 assert.equal(validateCameraStatuses({cameras}).length,3);
 assert.throws(()=>validateCameraStatuses({cameras:[cameras[0],cameras[0]]}));
 assert.throws(()=>validateCameraStatuses({cameras:[]}));
 assert.throws(()=>validateCameraStatuses({cameras:[...cameras,cameras[0]]}));
 const bad=structuredClone(cameras);bad[1].events[0].cameraId='a';assert.throws(()=>validateCameraStatuses({cameras:bad}));
});


test('disabled floor accepts only empty geometry and preserves bed validation',()=>{
 const quad=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
 const good={...status(),config:{roomId:'101',beds:[{id:'1',points:quad}],floorMode:'disabled',floor:[],floorRegions:[]}};
 assert.equal(validateEdgeStatus(good),good);
 for(const patch of [{floor:quad},{floorRegions:[quad]},{floorMode:'manual'},{floorMode:'auto'},{beds:[{id:'1',points:[]}]}])assert.throws(()=>validateEdgeStatus({...good,config:{...good.config,...patch}}));
});


test('bed-only policy accepts optional furniture exclusions and rejects malformed zones',()=>{
 const quad=[{x:.1,y:.1},{x:.4,y:.1},{x:.4,y:.4},{x:.1,y:.4}];
 const zone={id:'chair-1',kind:'chair',points:quad};
 const good={...status(),config:{roomId:'101',beds:[{id:'1',points:quad}],floorMode:'outside_beds',floor:[],floorRegions:[],safeZones:[zone]}};
 assert.equal(validateEdgeStatus(good),good);
 assert.doesNotThrow(()=>validateEdgeStatus({...good,config:{...good.config,safeZones:[{...zone,kind:'caregiver_bed'}]}}));
 for(const patch of [{floor:quad},{floorRegions:[quad]},{beds:[]},{safeZones:[zone,zone]},{safeZones:[{...zone,kind:'floor'}]},{safeZones:[{...zone,id:'<script>'}]},{safeZones:[{...zone,points:[]}]},{safeZones:Array(13).fill(zone)}])assert.throws(()=>validateEdgeStatus({...good,config:{...good.config,...patch}}));
 const event={id:'event',roomId:'101',regionId:'1',at:Date.now(),acknowledged:false,configVersion:1,sequence:1,detectionPolicy:'bed-exterior-posture-immediate'};
 assert.doesNotThrow(()=>validateEdgeStatus({...good,events:[event]}));
 assert.throws(()=>validateEdgeStatus({...good,events:[{...event,detectionPolicy:'anything'}]}));
});
