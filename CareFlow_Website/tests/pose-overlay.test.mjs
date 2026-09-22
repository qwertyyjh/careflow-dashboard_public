import test from 'node:test';
import assert from 'node:assert/strict';
import {POSE_EDGES,poseEdgeVisible,posePointVisible} from '../app/fall-demo/pose-overlay.mjs';

test('uses native YOLO face, arm, torso and leg connections',()=>{
  assert.equal(POSE_EDGES.length,19);
  assert.equal(POSE_EDGES.some(([a,b])=>a===3&&b===5),true);
  assert.equal(POSE_EDGES.some(([a,b])=>a===4&&b===6),true);
});

test('rejects confident points and edges outside the person box',()=>{
  const box=[.4,.3,.7,.9],points=Array.from({length:17},()=>[.5,.5,.9]);
  points[3]=[0,0,.99];
  assert.equal(posePointVisible(points[3],box),false);
  assert.equal(poseEdgeVisible(points,box,1,3),false);
  assert.equal(poseEdgeVisible(points,box,5,6),true);
});

test('rejects low-confidence and implausibly long limbs',()=>{
  const box=[.1,.1,.9,.9],points=Array.from({length:17},()=>[.5,.5,.9]);
  points[5]=[.11,.11,.9];points[6]=[.89,.89,.9];
  assert.equal(poseEdgeVisible(points,box,5,6),false);
  points[6]=[.2,.2,.2];
  assert.equal(posePointVisible(points[6],box),false);
});
