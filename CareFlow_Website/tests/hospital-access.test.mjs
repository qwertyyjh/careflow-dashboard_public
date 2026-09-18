import test from 'node:test';
import {hospitalPool} from './helpers/hospital-pool.mjs';
import assert from 'node:assert/strict';
import {createIdentityGuards} from '../careflow-backend/src/identity-guards.js';
import {createGlobalAdminCheck} from '../careflow-backend/src/global-admin.js';
import {scopeValues} from '../careflow-backend/src/hospital-access.js';

function response(){return {code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}};}
function fixture(){
 const users=new Map([
  ['a',{uid:'a',email:'a@example.invalid',emailVerified:true,disabled:false,customClaims:{careflowActive:true,careflowHospitalId:'hospital-a',careflowRole:'간호사'}}],
  ['b',{uid:'b',email:'b@example.invalid',emailVerified:true,disabled:false,customClaims:{careflowActive:true,careflowHospitalId:'hospital-b',careflowRole:'의사'}}],
 ]);
 const auth={verifyIdToken:async(token,revoked)=>{assert.equal(revoked,true);if(token==='bad')throw Error();return {uid:token};},getUser:async uid=>users.get(uid)||{uid,email:'person@example.invalid',emailVerified:true,disabled:false,customClaims:{}}};
 const members=new Map([['a',{id:'staff-a',role:'간호사',active:true,hospital_domain_id:'hospital-a'}],['b',{id:'staff-b',role:'의사',active:true,hospital_domain_id:'hospital-b'}]]);
 return {users,members,guard:createIdentityGuards({auth,pool:hospitalPool(members),isApprovedAdmin:async()=>false}).requireBusinessIdentity};
}
test('missing or invalid token returns 401; an unlinked valid identity returns 403',async()=>{
 const {guard}=fixture();
 for(const [token,code] of [['',401],['bad',401],['unlinked',403]]){
  const res=response();await guard({get:()=>token?'Bearer '+token:''},res,()=>assert.fail('access granted'));
  assert.equal(res.code,code);
 }
});
test('hospital selection from body and query cannot override database assignment',async()=>{
 const {guard}=fixture();const req={get:()=> 'Bearer a',body:{hospital_domain_id:'hospital-b'},query:{hospital_domain_id:'hospital-b'}};
 let next=false;await guard(req,response(),()=>{next=true;});assert.ok(next);
 assert.deepEqual(scopeValues(req),[false,'hospital-a']);assert.ok(Object.isFrozen(req.access));
});
test('Database assignment is read on each request, including reassignment or removal',async()=>{
 const {guard,members}=fixture();members.get('a').hospital_domain_id='hospital-b';
 const req={get:()=> 'Bearer a'};await guard(req,response(),()=>{});assert.equal(req.access.hospitalId,'hospital-b');
 members.delete('a');const res=response();await guard({get:()=> 'Bearer a'},res,()=>assert.fail());assert.equal(res.code,403);
});
test('global administrator requires verified email and the server-configured UID',async()=>{
 const check=createGlobalAdminCheck({email:'yangjeehoo0925@gmail.com',uid:'root'});
 assert.equal(await check({uid:'root',email:'yangjeehoo0925@gmail.com',emailVerified:true}),true);
 assert.equal(await check({uid:'other',email:'yangjeehoo0925@gmail.com',emailVerified:true,displayName:'admin'}),false);
 assert.equal(await check({uid:'root',email:'other@example.invalid',emailVerified:true}),false);
 assert.equal(await check({uid:'root',email:'yangjeehoo0925@gmail.com',emailVerified:false}),false);
});
test('global administrator can operate without a hospital; missing context never grants global access',async()=>{
 const auth={verifyIdToken:async()=>({uid:'root'}),getUser:async()=>({uid:'root',emailVerified:true})};
 const guard=createIdentityGuards({auth,isApprovedAdmin:async()=>true}).requireBusinessIdentity;
 const req={get:()=> 'Bearer root'};await guard(req,response(),()=>{});assert.deepEqual(scopeValues(req),[true,null]);
 assert.throws(()=>scopeValues({}));assert.throws(()=>scopeValues({access:{isAdmin:false,hospitalId:null}}));
});

test('stale token claims and privileged-looking names never grant database membership',async()=>{
 const {guard,members}=fixture();members.clear();const res=response();await guard({get:()=> 'Bearer a'},res,()=>assert.fail('claims bypass'));assert.equal(res.code,403);
});
test('database outage denies business access',async()=>{
 const auth={verifyIdToken:async()=>({uid:'a'}),getUser:async()=>({uid:'a',emailVerified:true})};
 const guard=createIdentityGuards({auth,pool:{connect:async()=>{throw Error('offline');}},isApprovedAdmin:async()=>false}).requireBusinessIdentity;
 const res=response();await guard({get:()=> 'Bearer a'},res,()=>assert.fail());assert.equal(res.code,503);
});
