import test from 'node:test';
import {hospitalPool} from './helpers/hospital-pool.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {EventEmitter,once} from 'node:events';
import {mkdtemp,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import {execFileSync} from 'node:child_process';
import {createIdentityGuards} from '../careflow-backend/src/identity-guards.js';
import {databaseConfig} from '../careflow-backend/src/db-config.js';
import {createRelay,PLAYBACK_TTL_MS} from '../camera-relay/session-relay.mjs';
const require=createRequire(new URL('../careflow-backend/package.json',import.meta.url));
const express=require('express');
const {Client}=require('pg');

async function serve(app) {
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(r=>server.close(r))};
}
test('business guard blocks unapproved, unverified, revoked, deleted and disabled users; signup remains possible',async()=>{
  const calls=[];
  const auth={verifyIdToken:async(token,revoked)=>{
    calls.push(revoked);if(token==='revoked'||token==='invalid')throw Error();
    return {uid:token,email:'stale-approved@example.test'};
  },getUser:async(uid)=>{
    if(uid==='deleted')throw Error();
    return {uid,email:`${uid}@example.test`,emailVerified:uid!=='unverified',disabled:uid==='disabled',displayName:uid,
      customClaims:uid==='allowed'?{careflowActive:true,careflowHospitalId:'hospital-a',careflowRole:'간호사'}:{}};
  }};
  const guards=createIdentityGuards({auth,pool:hospitalPool(new Map([['allowed',{id:'staff-allowed',active:true,role:'간호사',hospital_domain_id:'hospital-a'}]])),isApprovedAdmin:async u=>u.email==='mapped-admin@example.test'});
  const app=express();app.get('/data',guards.requireBusinessIdentity,(req,res)=>res.json({email:req.identity.email}));
  app.get('/claim',guards.requireIdentity,(_req,res)=>res.sendStatus(200));
  const f=await serve(app);
  try {
    const get=(uid,p='/data')=>fetch(f.url+p,{headers:uid?{Authorization:`Bearer ${uid}`}:{}});
    assert.equal((await get()).status,401);
    for(const uid of ['revoked','invalid','deleted','disabled'])assert.equal((await get(uid)).status,401,uid);
    for(const uid of ['outsider','unverified'])assert.equal((await get(uid)).status,403,uid);
    assert.equal((await get('admin')).status,403);
    assert.equal((await get('mapped-admin')).status,200);
    assert.deepEqual(await (await get('allowed')).json(),{email:'allowed@example.test'});
    assert.equal((await get('unverified','/claim')).status,200);
    assert.ok(calls.length>0&&calls.every(v=>v===true));
  } finally {await f.close();}
});
test('all general business entry points use verified identity and database membership and registration keeps its own approval',async()=>{
  const source=await readFile(new URL('../careflow-backend/src/server.js',import.meta.url),'utf8');
  for(const [method,url] of [['get','/api/dashboard'],['post','/api/alarms/:id/acknowledge'],['post','/api/cameras/aqara/session']]) {
    assert.ok(source.includes(`app.${method}('${url}', requireBusinessIdentity,`));
  }
  const accounts=await readFile(new URL('../careflow-backend/src/staff-accounts.js',import.meta.url),'utf8');
  assert.ok(accounts.includes("router.post('/auth/claim-username',requireIdentity"));
  assert.ok(accounts.includes('careflowSignupAllowed'));
  assert.ok(accounts.includes("router.get('/account/profile',requireIdentity"));
  assert.match(accounts,/WHERE auth_subject=\$1/);
  assert.ok(source.includes('createIdentityGuards({auth, isApprovedAdmin,pool})'));

});
test('TLS verifies certificates even with URL and PGSSLMODE bypass options; explicit non-TLS remains explicit',()=>{
  const envs=[{DB_SSL:'true'},{PGSSLMODE:'no-verify'},
    {DATABASE_URL:'postgres://test:pass@localhost/db?sslmode=no-verify'},
    {DATABASE_URL:'postgres://test:pass@localhost/db?ssl=no-verify'},
    {DATABASE_URL:'postgres://test:pass@localhost/db?sslmode=require&uselibpqcompat=true'},
    {DB_SSL:'true',DATABASE_URL:'postgres://test:pass@localhost/db?sslmode=disable'},
    {DATABASE_URL:'postgres://test:pass@localhost/db?connectionString=postgres%3A%2F%2Flocalhost%2Fdb%3Fsslmode%3Dno-verify&ssl=true'}];
  for(const env of envs) {
    const cfg=databaseConfig(env);assert.equal(cfg.connectionString,undefined);
    const ssl=new Client(cfg).connectionParameters.ssl;
    assert.equal(ssl.rejectUnauthorized,true);assert.equal(ssl.checkServerIdentity,undefined);
  }
  assert.equal(new Client(databaseConfig({DB_SSL:'false'})).connectionParameters.ssl,false);
  assert.equal(new Client(databaseConfig({DATABASE_URL:'postgres://localhost/db?sslmode=disable'})).connectionParameters.ssl,false);
});
test('real TLS handshake rejects untrusted certificate and wrong host, accepts trusted matching host',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'careflow-tls-test-'));
  const key=path.join(dir,'key.pem'),cert=path.join(dir,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost'],{stdio:'ignore'});
  const pem=await readFile(cert,'utf8');
  const server=tls.createServer({key:await readFile(key),cert:pem},s=>s.end());
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const connect=(ssl,servername)=>new Promise(resolve=>{
    const socket=tls.connect({host:'127.0.0.1',port:server.address().port,servername,...ssl});
    socket.once('secureConnect',()=>{socket.destroy();resolve('ok');});
    socket.once('error',e=>{socket.destroy();resolve(e.code);});
  });
  try {
    const verified=databaseConfig({DB_SSL:'true'}).ssl;
    assert.notEqual(await connect(verified,'localhost'),'ok');
    const trusted=databaseConfig({DB_SSL:'true',DB_SSL_CA:pem}).ssl;
    assert.equal(await connect(trusted,'localhost'),'ok');
    assert.equal(await connect(trusted,'wrong.example.test'),'ERR_TLS_CERT_ALTNAME_INVALID');
  } finally {await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});
test('all three DB callers share TLS policy',async()=>{
  for(const file of ['careflow-backend/src/server.js','careflow-backend/scripts/import-supabase-auth-export.mjs','scripts/prepare-camera-db.mjs']) {
    const s=await readFile(new URL('../'+file,import.meta.url),'utf8');
    assert.match(s,/databaseConfig\(/);assert.doesNotMatch(s,/rejectUnauthorized\s*:\s*false/);
  }
});
test('relay protects playlist and segments, revokes on replacement/stop/exit/expiry, and preserves output root',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'careflow-relay-test-'));
  await writeFile(path.join(root,'unrelated.txt'),'keep');
  await writeFile(path.join(root,'aqara.m3u8'),'legacy-private-video');
  const children=[];let clock=1000;
  const relay=createRelay({env:{RELAY_API_TOKEN:'a'.repeat(32),RELAY_PUBLIC_BASE_URL:'https://relay.example.test',RELAY_ALLOWED_HOSTS:'192.168.1.10',RELAY_OUTPUT_DIR:root},now:()=>clock,spawnProcess:()=>{
    const child=new EventEmitter();child.exitCode=null;
    child.kill=()=>{child.exitCode=0;queueMicrotask(()=>child.emit('close'));return true;};children.push(child);return child;
  }});
  const f=await serve(relay.app);
  const request=(p,body,auth=true)=>fetch(f.url+p,{method:body?'POST':'GET',headers:{...(auth?{Authorization:`Bearer ${'a'.repeat(32)}`} : {}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const body={rtspUrl:'rtsp://192.168.1.10/live',username:'test',password:'fixture-only',subject:'owner'};
  const create=async()=>{
    const response=await request('/v1/sessions',body);assert.equal(response.status,200);
    const result=await response.json();const url=new URL(result.playbackUrl).pathname;
    const entries=(await readdir(root)).filter(n=>n.startsWith('session-'));assert.equal(entries.length,1);
    await writeFile(path.join(root,entries[0],'aqara.m3u8'),'#EXTM3U\naqara0.ts\n');
    await writeFile(path.join(root,entries[0],'aqara0.ts'),'private-segment');
    return url;
  };
  try {
    assert.equal((await request('/v1/sessions',body,false)).status,401);
    assert.equal((await request('/v1/sessions',{...body,rtspUrl:'rtsp://127.0.0.1/live'})).status,400);
    assert.equal((await request('/hls/aqara.m3u8')).status,404);
    const first=await create();
    assert.equal((await request(first,undefined,false)).status,200);
    assert.equal(await (await request(first.replace('aqara.m3u8','aqara0.ts'),undefined,false)).text(),'private-segment');
    assert.equal((await request(first.replace(/\/hls\/[^/]+\//,'/hls/guessed/'))).status,404);
    assert.equal((await request(first.replace('aqara.m3u8','unrelated.txt'))).status,404);
    assert.equal((await request('/v1/stop',{},false)).status,401);
    const second=await create();assert.notEqual(first,second);
    assert.equal((await request(first)).status,404);
    assert.equal((await request('/v1/stop',{})).status,200);
    assert.equal((await request(second)).status,404);
    assert.deepEqual((await readdir(root)).sort(),['aqara.m3u8','unrelated.txt']);
    const third=await create();clock+=PLAYBACK_TTL_MS;
    assert.equal((await request(third)).status,404);
    const fourth=await create();children.at(-1).exitCode=1;children.at(-1).emit('close');
    assert.equal((await request(fourth)).status,404);
    assert.equal(await readFile(path.join(root,'unrelated.txt'),'utf8'),'keep');
  } finally {await relay.close();await f.close();await rm(root,{recursive:true,force:true});}
});

test('user-approved academy TLS exception remains encrypted and rejects other endpoints',()=>{
  const approved={DB_HOST:'project-db-campus.smhrd.com',DB_PORT:'3310',DB_NAME:'careflow',DB_SSL:'true',DB_TLS_POLICY:'academy-encrypted-unverified'};
  assert.deepEqual(databaseConfig(approved).ssl,{rejectUnauthorized:false});
  for(const changes of [{DB_HOST:'elsewhere.example'},{DB_PORT:'5432'},{DB_NAME:'other'},{DB_SSL:'false'},{DATABASE_URL:'postgres://u:p@elsewhere.example:3310/careflow'}]){
    assert.throws(()=>databaseConfig({...approved,...changes}),/authorized only/);
  }
  assert.equal(databaseConfig({...approved,DB_TLS_POLICY:'verify'}).ssl.rejectUnauthorized,true);
  assert.throws(()=>databaseConfig({...approved,DB_TLS_POLICY:'typo'}),/Unknown/);
});
