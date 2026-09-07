import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,advance,validRegion,classifyPose} from '../app/fall-demo/rules.mjs';
import {validEvent} from '../careflow-backend/src/fall-demo.js';
const bed=[{x:.05,y:.05},{x:.45,y:.05},{x:.45,y:.4},{x:.05,y:.4}];
test('region rejects crossing, collapsed, out-of-bounds coordinates',()=>{
 assert.equal(validRegion(bed),true);assert.equal(validRegion([bed[0],bed[2],bed[1],bed[3]]),false);assert.equal(validRegion(Array(4).fill({x:.1,y:.1})),false);assert.equal(validRegion([...bed.slice(0,3),{x:2,y:1}]),false);
});
test('continuous lying needs 3s and emits once, not every frame',()=>{let s=initialState(),fires=0;for(let t=0;t<=6000;t+=250){const r=advance(s,'lying',t);s=r.state;if(t<3000)assert.equal(r.fire,false);fires+=+r.fire;}assert.equal(fires,1);});
test('occlusion and missing frames restart time; do not clear active incident latch',()=>{let s=initialState();for(let t=0;t<3000;t+=250)s=advance(s,'lying',t).state;s=advance(s,'unknown',3000).state;assert.equal(advance(s,'lying',3250).fire,false);assert.equal(advance(s,'lying',6500).fire,false);s={...s,latched:true};assert.equal(advance(s,'unknown',7000).state.latched,true);});
test('normal recovery before next incident; short recovery does not rearm',()=>{let s={...initialState(),latched:true};s=advance(s,'normal',0).state;s=advance(s,'lying',250).state;assert.equal(s.latched,true);for(let t=500;t<=3500;t+=250)s=advance(s,'normal',t).state;assert.equal(s.latched,false);let fires=0;for(let t=3750;t<=6750;t+=250){const r=advance(s,'lying',t);s=r.state;fires+=+r.fire;}assert.equal(fires,1);});
const kp=(coords)=>coords.map(([name,x,y])=>({name,x,y,score:.9}));
test('horizontal outside bed, vertical standing, missing knees and boundary ambiguity',()=>{
 const lying=kp([['left_shoulder',500,600],['left_hip',650,600],['left_knee',780,600],['left_ankle',900,600]]);
 assert.equal(classifyPose(lying,bed,1000,1000),'lying');
 assert.equal(classifyPose(lying.filter(p=>!p.name.includes('knee')),bed,1000,1000),'unknown');
 assert.equal(classifyPose(kp([['left_shoulder',650,450],['left_hip',650,600],['left_knee',650,750],['left_ankle',650,900]]),bed,1000,1000),'normal');
 assert.equal(classifyPose(kp([['left_shoulder',450,400],['left_hip',650,600],['left_knee',780,600],['left_ankle',900,600]]),bed,1000,1000),'unknown');
});
test('server only accepts compact expected metadata, rejects images and forged time',()=>{
 const now=Date.now(),e={eventId:'9b6f0632-1b09-4f44-9cab-251d07250897',sourceId:'pc:test',startedAt:new Date(now-3000).toISOString(),detectedAt:new Date(now).toISOString(),eventType:'fall_suspected',ruleVersion:'bed-demo-1'};
 assert.equal(validEvent(e,now),true);assert.equal(validEvent({...e,video:'data:image/jpeg;base64,test'},now),false);assert.equal(validEvent({...e,startedAt:e.detectedAt},now),false);assert.equal(validEvent({...e,sourceId:'https://secret.example'},now),false);
});
test('upright standing projected over bed and seated torso above bed do not become falls',()=>{
 const r=[{x:.1,y:.3},{x:.9,y:.3},{x:.9,y:.6},{x:.1,y:.6}];
 assert.equal(classifyPose(kp([['left_shoulder',800,100],['left_hip',800,450],['left_knee',800,650],['left_ankle',800,850]]),r,1000,1000),'normal');
 assert.equal(classifyPose(kp([['left_shoulder',250,100],['left_hip',250,450],['left_knee',450,450],['left_ankle',650,450]]),r,1000,1000),'normal');
 assert.equal(classifyPose(kp([['left_shoulder',250,500],['left_hip',250,750],['left_knee',450,750],['left_ankle',650,750]]),r,1000,1000),'unknown');
});
test('a supported body at the bed edge stays normal without exempting an outside floor body',()=>{
 const r=[{x:.2,y:.46},{x:.8,y:.46},{x:.9,y:.6},{x:.1,y:.6}];
 const inBed=kp([['left_shoulder',300,450],['left_hip',480,490],['left_knee',630,490],['left_ankle',790,480]]);
 assert.equal(classifyPose(inBed,r,1000,1000),'normal');
 const outside=inBed.map(p=>({...p,y:p.y+300}));
 assert.equal(classifyPose(outside,r,1000,1000),'lying');
 let s=initialState(),fires=0;for(let t=0;t<10000;t+=250){const next=advance(s,classifyPose(inBed,r,1000,1000),t);s=next.state;fires+=+next.fire;}assert.equal(fires,0);
});
