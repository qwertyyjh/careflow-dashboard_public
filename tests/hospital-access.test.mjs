import test from 'node:test';
import assert from 'node:assert/strict';
import {createIdentityGuards} from '../careflow-backend/src/identity-guards.js';
import {createGlobalAdminCheck} from '../careflow-backend/src/global-admin.js';
import {scopeValues} from '../careflow-backend/src/hospital-access.js';

function response(){return {code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}};}
function fixture(){
 const staff=new Map([['a',{id:'staff-a',hospital_domain_id:'hospital-a'}],['b',{id:'staff-b',hospital_domain_id:'hospital-b'}]]);
 const auth={verifyIdToken:async(token,revoked)=>{assert.equal(revoked,true);if(token==='bad')throw Error();return {uid:token};},getUser:async uid=>({uid,email:'person@example.invalid',emailVerified:true,disabled:false})};
 const pool={query:async(sql,values)=>{assert.match(sql,/s\.auth_subject=\$1/);const s=staff.get(values[0]);return {rowCount:s?1:0,rows:s?[s]:[]};}};
 return {staff,guard:createIdentityGuards({auth,pool,isApprovedAdmin:async()=>false}).requireBusinessIdentity};
}
test('missing or invalid token returns 401; an unlinked valid identity returns 403',async()=>{
 const {guard}=fixture();
 for(const [token,code] of [['',401],['bad',401],['unlinked',403]]){
  const res=response();await guard({get:()=>token?'Bearer '+token:''},res,()=>assert.fail('access granted'));
  assert.equal(res.code,code);
 }
});
test('hospital selection from body, query and headers cannot override staff membership',async()=>{
 const {guard}=fixture();const req={get:()=> 'Bearer a',body:{hospital_domain_id:'hospital-b'},query:{hospital_domain_id:'hospital-b'}};
 let next=false;await guard(req,response(),()=>{next=true;});assert.ok(next);
 assert.deepEqual(scopeValues(req),[false,'hospital-a']);assert.ok(Object.isFrozen(req.access));
});
test('membership is read on each request, including after reassignment or removal',async()=>{
 const {guard,staff}=fixture();staff.set('a',{id:'staff-a',hospital_domain_id:'hospital-b'});
 const req={get:()=> 'Bearer a'};await guard(req,response(),()=>{});assert.equal(req.access.hospitalId,'hospital-b');
 staff.delete('a');const res=response();await guard({get:()=> 'Bearer a'},res,()=>assert.fail());assert.equal(res.code,403);
});
test('global administrator requires verified email AND UID-bound username, not displayName',async()=>{
 const check=createGlobalAdminCheck({email:'yangjeehoo0925@gmail.com',username:'admin',pool:{query:async(_sql,args)=>({rowCount:args[0]==='root'?1:0,rows:args[0]==='root'?[{username:'admin'}]:[]})}});
 assert.equal(await check({uid:'root',email:'yangjeehoo0925@gmail.com',emailVerified:true}),true);
 assert.equal(await check({uid:'other',email:'yangjeehoo0925@gmail.com',emailVerified:true,displayName:'admin'}),false);
 assert.equal(await check({uid:'root',email:'other@example.invalid',emailVerified:true}),false);
 assert.equal(await check({uid:'root',email:'yangjeehoo0925@gmail.com',emailVerified:false}),false);
});
test('global administrator can operate without a hospital; missing context never grants global access',async()=>{
 const auth={verifyIdToken:async()=>({uid:'root'}),getUser:async()=>({emailVerified:true})};
 const guard=createIdentityGuards({auth,pool:{},isApprovedAdmin:async()=>true}).requireBusinessIdentity;
 const req={get:()=> 'Bearer root'};await guard(req,response(),()=>{});assert.deepEqual(scopeValues(req),[true,null]);
 assert.throws(()=>scopeValues({}));assert.throws(()=>scopeValues({access:{isAdmin:false,hospitalId:null}}));
});
