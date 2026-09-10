import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const express=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('express');
import {once} from 'node:events';
import {createCameraPairRouter} from '../careflow-backend/src/camera-pair.js';
import {createFallRouter} from '../careflow-backend/src/fall-demo.js';

// Exercise the HTTP boundary with a deterministic DB/auth fixture.
// Actual Firebase token verification and live PostgreSQL are separate integration checks.
async function fixture(options={}) {
  const statements=[];
  const pool={query:async(sql,args=[])=>{
    statements.push({sql,args});
    if(sql.includes('current_database'))return {rows:[{name:options.database||'careflow'}]};
    if(sql.includes('jetson_pair_codes')&&sql.startsWith('SELECT'))return {rows:args[0]==='owner'?[{offer:'v=0\r\n',answer:null}]:[],rowCount:args[0]==='owner'?1:0};
    if(sql.startsWith('UPDATE'))return {rows:[],rowCount:0};
    return {rows:[],rowCount:0};
  }};
  const requireIdentity=(req,res,next)=>{const uid=req.headers.authorization?.replace('Bearer ','');if(!uid)return res.sendStatus(401);req.identity={uid};req.access={isAdmin:false,hospitalId:'hospital-a'};next();};
  const auth={getUser:async()=>({disabled:options.disabled??false,emailVerified:true})};
  const env={FALL_DEMO_ENABLED:'true',CAMERA_PAIRING_ENABLED:'true',FALL_DEMO_ALLOWED_UIDS:'owner,other',...options.env};
  const app=express();app.use(express.json({limit:'22kb'}));
  app.use('/pair',createCameraPairRouter({pool,requireIdentity,auth,env}));
  app.use('/fall',createFallRouter({pool,requireIdentity,auth,env}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const request=async(path,uid,body)=>fetch(`http://127.0.0.1:${server.address().port}${path}`,{method:body?'POST':'GET',headers:{...(uid?{Authorization:`Bearer ${uid}`} : {}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  return {request,statements,close:()=>new Promise(r=>server.close(r))};
}
const id='9b6f0632-1b09-4f44-9cab-251d07250897';
test('camera API requires authentication and the demo allowlist',async()=>{const f=await fixture();try{assert.equal((await f.request('/pair/'+id)).status,401);assert.equal((await f.request('/pair/'+id,'outsider')).status,403);}finally{await f.close();}});
test('same camera code cannot be read or answered by another allowed account',async()=>{const f=await fixture();try{assert.equal((await f.request('/pair/'+id,'owner')).status,200);assert.equal((await f.request('/pair/'+id,'other')).status,403);assert.equal((await f.request('/pair/'+id+'/answer','other',{type:'answer',sdp:'v=0\r\n'})).status,403);assert.ok(f.statements.filter(x=>x.sql.includes('jetson_pair_codes')&&(x.sql.startsWith('SELECT')||x.sql.startsWith('UPDATE'))).every(x=>x.sql.includes('owner_uid=$1')&&x.sql.includes('::timestamptz>now()')&&x.sql.includes('hospital_domain_id')));}finally{await f.close();}});
test('camera signaling rejects video payloads and oversized descriptions',async()=>{const f=await fixture();try{assert.equal((await f.request('/pair','owner',{type:'offer',sdp:'v=0',video:'data:video'})).status,400);assert.equal((await f.request('/pair','owner',{type:'offer',sdp:'v=0'+'x'.repeat(20000)})).status,400);}finally{await f.close();}});
test('disabled identity and wrong database fail closed',async()=>{for(const options of [{disabled:true},{database:'otherdb'}]){const f=await fixture(options);try{for(const path of ['/pair/'+id,'/fall/status'])assert.equal((await f.request(path,'owner')).status,options.disabled?403:503);}finally{await f.close();}}});
test('feature switches disable camera pairing and fall alerts',async()=>{const f=await fixture({env:{FALL_DEMO_ENABLED:'false',CAMERA_PAIRING_ENABLED:'false'}});try{assert.equal((await f.request('/pair/'+id,'owner')).status,503);assert.equal((await f.request('/fall/status','owner')).status,503);}finally{await f.close();}});
test('fall listing and acknowledgement stay scoped to the signed-in owner',async()=>{const f=await fixture();try{assert.equal((await f.request('/fall/events','owner')).status,200);assert.equal((await f.request('/fall/events/'+id+'/acknowledge','other',{})).status,403);assert.equal((await f.request('/fall/events/'+id+'/acknowledge','owner',{video:'forbidden'})).status,400);const list=f.statements.find(x=>x.sql.includes('ORDER BY detected_at'));assert.ok(list.sql.includes('WHERE owner_uid=$1'));assert.deepEqual(list.args,['owner',false,'hospital-a']);const ack=f.statements.find(x=>x.sql.startsWith('UPDATE public.browser_fall_alerts'));assert.ok(ack.sql.includes('owner_uid=$2'));assert.equal(ack.args[1],'other');}finally{await f.close();}});
