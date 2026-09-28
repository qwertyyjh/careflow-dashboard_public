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
test('frame-aligned overlay capability is optional and diagnostics are bounded',()=>{
  const s={...status(),poseOverlayMode:'frame-aligned-v1',poseOverlayStatus:'ready',poseAgeMs:80,overlayRenderMs:2.5};
  assert.equal(validateEdgeStatus(s),s);
  assert.equal(validateEdgeStatus(status()).poseOverlayMode,undefined);
  for(const patch of [{poseOverlayMode:'unknown'},{poseOverlayStatus:'normal'},{poseAgeMs:-1},{overlayRenderMs:Infinity},{overlayRenderMs:'2'}])assert.throws(()=>validateEdgeStatus({...s,...patch}));
});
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
 const good={...status(),holdSeconds:{1:2.5},modelFile:'careflow_yolov8n-pose_best.pt',models:{pose:'careflow_yolov8n-pose_best.pt',detect:'careflow_yolov8n_best.pt',classifier:'pose_classifier_final2.engine',fusion:'required'},detections:[{box:[.1,.1,.5,.8],confidence:.85,label:'standing_out_of_bed',track:1,poseLabel:'standing_out_of_bed',poseConfidence:.85,detectLabel:'standing_out_of_bed',detectConfidence:.81,teamLabel:'standing_out_of_bed',teamConfidence:.9,inSafeZone:false}]};
 assert.equal(validateEdgeStatus(good),good);
 for(const patch of [{holdSeconds:{1:4}},{holdSeconds:{1:NaN}},{models:{...good.models,fusion:'optional'}},{detections:[{...good.detections[0],box:[0,0,2,2]}]},{detections:[{...good.detections[0],teamLabel:'fall'}]},{detections:[{...good.detections[0],confidence:2}]},{detections:Array(31).fill(good.detections[0])}])assert.throws(()=>validateEdgeStatus({...good,...patch}));
});

test('YOLO11s pose-only status carries skeleton and fall alerts without YOLOv8 models',()=>{
 const points=Array.from({length:17},()=>[.5,.5,.9]);
 const good={...status(),models:{pose:'careflow_yolo11s_pose_best.engine',modelSet:'s'},detections:[{box:[.1,.1,.5,.8],confidence:.9,label:'lying_in_bed',track:1,keypoints:points}],events:[{id:'fall',roomId:'101',regionId:'1',at:Date.now(),acknowledged:false,configVersion:1,sequence:1,detectionPolicy:'floor-posture-held'}]};
 assert.equal(validateEdgeStatus(good),good);
 for(const models of [{...good.models,detect:'careflow_yolov8n_best.engine'},{...good.models,pose:'careflow_yolov8m-pose_5class_best.engine'}])assert.throws(()=>validateEdgeStatus({...good,models}));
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

test('pending live analysis diagnostics accept null values from a healthy camera',()=>{
 const live={...status(),cameraId:'camera-1',cameraLabel:'카메라 1',frameAgeMs:69,inferenceMs:66,analysisFrameAgeMs:null,detectionReason:'YOLOv8 Pose 관절 17개를 가진 사람 없음 · 카메라 각도 또는 Pose 모델 확인 필요',models:{pose:'careflow_yolov8n-pose_best.pt',detect:'careflow_yolov8n_best.pt',classifier:'pose_classifier_final2.engine',fusion:'required',personFallback:'yolov8n-pose.pt',modelSet:'n'},autoFloor:{available:true,state:'loading',coverage:0},detections:[]};
 assert.equal(validateEdgeStatus(live),live);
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

test('sustained floor policy accepts 2.5 seconds and keeps legacy devices readable',()=>{
 const s={...status(),fallHoldSeconds:2.5,events:[{id:'held-event',roomId:'101',regionId:'1',at:Date.now(),acknowledged:false,configVersion:1,sequence:1,detectionPolicy:'floor-posture-held'}]};
 assert.equal(validateEdgeStatus(s),s);
 for(const fallHoldSeconds of [0,1.9,3.1,NaN,'2.5'])assert.throws(()=>validateEdgeStatus({...s,fallHoldSeconds}));
 assert.equal(validateEdgeStatus(status()).fallHoldSeconds,undefined);
 assert.throws(()=>validateEdgeStatus({...s,events:[{...s.events[0],detectionPolicy:'skip-duration'}]}));
});
