import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {canonicalJetsonEvent,createJetsonEventHandler,verifyJetsonEvent,readJetsonRegistrations,JETSON_RULE_VERSION,JETSON_EVENT_MAX_AGE_MS} from '../careflow-backend/src/jetson-events.js';
const now=1_800_000_000_000;
const secret='unit-test-secret-32-characters-at-least';
const registrations={'careflow-yahboom':{secret,hospitalId:'hospital-a',cameraIds:['camera-1','camera-2']}};
const env={CAREFLOW_JETSON_REGISTRATIONS:JSON.stringify(registrations)};
function event(overrides={}){
  const body={eventId:'12345678-1234-4234-8234-123456789012',detectedAt:new Date(now).toISOString(),startedAt:new Date(now-3000).toISOString(),ruleVersion:'room-demo-1',eventType:'fall_suspected',jetson:{deviceId:'careflow-yahboom',cameraId:'camera-1',roomId:'101',regionId:'1',at:now,configVersion:2,...overrides}};
  body.sourceId=`jetson:${body.jetson.roomId}:${body.jetson.regionId}:${body.jetson.cameraId}:${body.eventId}`;
  body.jetson.signature=createHmac('sha256',secret).update(canonicalJetsonEvent(body)).digest('hex');return body;
}
function pool(old=null){
  const calls=[];return {calls,async connect(){return {async query(sql,args){calls.push({sql,args});if(sql.startsWith('SELECT id,'))return {rows:old?[old]:[],rowCount:old?1:0};if(sql.includes('count(*)'))return {rows:[{n:0}]};return {rows:[],rowCount:1};},async release(){calls.push({sql:'RELEASE'});}};}};
}
async function run(body,{access={isAdmin:false,hospitalId:'hospital-a',staffId:'staff-a'},db=pool(),configuration=env}={}) {
  const res={code:200,status(n){this.code=n;return this;},json(body){this.body=body;return this;}};
  await createJetsonEventHandler(db,{env:configuration,now:()=>now})({body,access},res);return {...res,calls:db.calls};
}
test('canonical signed payload and registration produce server-owned hospital and rule version',()=>{
  const body=event();assert.equal(canonicalJetsonEvent(body),'[1,"careflow-yahboom","camera-1","12345678-1234-4234-8234-123456789012","101","1",1800000000000,2]');
  const verified=verifyJetsonEvent(body,registrations,now);assert.equal(verified.hospitalId,'hospital-a');assert.equal(verified.ruleVersion,JETSON_RULE_VERSION);
});
test('unsigned, forged, different camera, tampered source and timestamps never reach DB',async()=>{
  for(const mutate of [b=>delete b.jetson,b=>b.jetson.signature='0'.repeat(64),b=>b.jetson.roomId='102',b=>b.sourceId='jetson:102:1:camera-1:'+b.eventId,b=>b.detectedAt=new Date(now+1).toISOString(),b=>b.startedAt=new Date(now-4000).toISOString()]){
    const body=event();mutate(body);const r=await run(body);assert.ok([400,403].includes(r.code));assert.equal(r.calls.length,0);
  }
  const r=await run(event({cameraId:'camera-3'}));assert.equal(r.code,403);assert.equal(r.calls.length,0);
});
test('device time requires at most 24 hours old and 60 seconds future',()=>{
  for(const at of [now-JETSON_EVENT_MAX_AGE_MS-1,now+60_001])assert.throws(()=>verifyJetsonEvent(event({at}),registrations,now),/시각/);
  for(const at of [now-JETSON_EVENT_MAX_AGE_MS,now+60_000]){const b=event({at});b.detectedAt=new Date(at).toISOString();b.startedAt=new Date(at-3000).toISOString();assert.equal(verifyJetsonEvent(b,registrations,now).detectedAt,b.detectedAt);}
});
test('unauthorized and cross-hospital accounts cannot persist authentic events',async()=>{
  for(const access of [undefined,null,{isAdmin:false,hospitalId:'hospital-b',staffId:'staff-b'}]){const r=await run(event(),{access:access??null});assert.equal(r.code,403);assert.equal(r.calls.length,0);}
});
test('registered event stores only verified source hospital and schema-compatible JETSON columns',async()=>{
  const r=await run(event());assert.equal(r.code,201);const insert=r.calls.find(c=>c.sql.startsWith('INSERT'));
  assert.match(insert.sql,/'JETSON'/);assert.doesNotMatch(insert.sql,/started_at|confidence|notification_status|acknowledged_by/);assert.equal(insert.args[1],'hospital-a');assert.equal(insert.args[2],'staff-a');assert.equal(insert.args[7],JETSON_RULE_VERSION);assert.ok(r.calls.some(c=>c.sql==='COMMIT'));
  const admin=await run(event(),{access:{isAdmin:true}});assert.equal(admin.code,201);assert.equal(admin.calls.find(c=>c.sql.startsWith('INSERT')).args[2],null);
});
test('authentic replay is idempotent while same UUID in another hospital or source is rejected',async()=>{
  const b=event();const old={id:b.eventId,hospital_domain_id:'hospital-a',source_id:b.sourceId,detection_method:'JETSON',detected_at:b.detectedAt};
  const duplicate=await run(b,{db:pool(old)});assert.equal(duplicate.code,200);assert.equal(duplicate.body.duplicate,true);assert.equal(duplicate.calls.some(c=>c.sql.startsWith('INSERT')),false);
  for(const change of [{hospital_domain_id:'hospital-b'},{source_id:'other'},{detected_at:new Date(now-1).toISOString()},{detection_method:'BROWSER'}]){const r=await run(b,{db:pool({...old,...change})});assert.equal(r.code,409);assert.ok(r.calls.some(c=>c.sql==='ROLLBACK'));}
});
test('invalid secret registration is fail closed without leaking the secret',async()=>{
  for(const value of ['invalid','[]',JSON.stringify({'careflow-yahboom':{secret:'short',hospitalId:'hospital-a',cameraIds:['camera-1']}})])assert.throws(()=>readJetsonRegistrations({CAREFLOW_JETSON_REGISTRATIONS:value}));
  const r=await run(event(),{configuration:{}});assert.equal(r.code,403);assert.equal(JSON.stringify(r.body).includes(secret),false);
});
