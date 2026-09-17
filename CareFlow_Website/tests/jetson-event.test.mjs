import test from 'node:test';
import assert from 'node:assert/strict';
import {jetsonEventPayload,koreanEventTime} from '../app/fall-demo/jetson-event.mjs';

test('Jetson fall event keeps room, bed, and exact second for careflow DB',()=>{
  const event={id:'123e4567-e89b-42d3-a456-426614174000',roomId:'101',regionId:'2',at:1789341296000};
  const payload=jetsonEventPayload(event);
  assert.equal(payload.sourceId,`jetson:101:2:${event.id}`);
  assert.equal(Date.parse(payload.detectedAt)-Date.parse(payload.startedAt),3000);
  assert.equal(payload.ruleVersion,'room-demo-1');
  assert.match(koreanEventTime(payload.detectedAt),/2026/);
});

test('multiple camera sources retain camera, room and region in accepted backend payload',async()=>{
 const {validEvent}=await import('../careflow-backend/src/fall-demo.js');
 const event={id:'123e4567-e89b-42d3-a456-426614174000',roomId:'101',regionId:'2',at:Date.now()};
 const sources=['cam-a','cam-b','cam-c'].map(cameraId=>jetsonEventPayload({...event,cameraId}));
 assert.equal(new Set(sources.map(p=>p.sourceId)).size,3);
 for(const payload of sources)assert.equal(validEvent(payload),true);
 assert.equal(validEvent(jetsonEventPayload({...event,cameraId:'../evil'})),false);
});


test('immediate bed-exterior event preserves the signed three-second window',()=>{
 const at=Date.parse('2026-09-17T06:00:00Z');
 const payload=jetsonEventPayload({id:'bed-exterior',at,roomId:'101',regionId:'1',detectionPolicy:'bed-exterior-posture-immediate'});
 assert.equal(Date.parse(payload.detectedAt)-Date.parse(payload.startedAt),3000);
});
