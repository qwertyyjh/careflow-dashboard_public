import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {createStaffAccountsRouter} from '../careflow-backend/src/staff-accounts.js';
const express=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('express');

test('pre-signup permissions: admin authorization, normalization, retries, signup, pause and removal',async()=>{
  const entries=new Map();const users=new Map();
  const pool={query:async(sql,args=[])=>{
    if(sql==='BEGIN'||sql==='COMMIT'||sql==='ROLLBACK'||sql.includes('set_config'))return {rows:[]};
    if(sql.startsWith('INSERT')){const email=args[0];const entry=entries.get(email)||{id:'1',email,created_at:'now',name:'가입 대기',activeStaff:false};entry.active=args[1];entry.visible=true;entries.set(email,entry);return {rows:[entry]};}
    if(sql.startsWith('UPDATE')){const removed=sql.includes('signup_allowed=false');const entry=[...entries.values()].find(e=>e.id===(removed?args[0]:args[1]));if(entry){entry.active=removed?false:args[0];entry.visible=!removed;}return {rows:entry?[entry]:[]};}
    if(sql.includes('WHERE lower(email)='))return {rows:entries.has(args[0])?[entries.get(args[0])]:[]};
    if(sql.includes('WHERE id='))return {rows:[...entries.values()].filter(e=>e.id===args[0])};
    return {rows:[...entries.values()]};
  }};
  pool.connect=async()=>({query:(...args)=>pool.query(...args),release:async()=>{}});
  const auth={listUsers:async()=>({users:[...users.values()]}),getUserByEmail:async email=>{const user=users.get(email);if(user)return user;throw Object.assign(Error(),{code:'auth/user-not-found'});},setCustomUserClaims:async(uid,claims)=>{[...users.values()].find(u=>u.uid===uid).customClaims=claims;}};
  const app=express();app.use(express.json());
  app.use(createStaffAccountsRouter({auth,pool,adminEmail:'admin@example.test',adminUsername:'admin',isApprovedAdmin:async()=>false,
    requireAdminIdentity:(req,res,next)=>{req.db=pool;return req.get('authorization')==='admin'?next():res.sendStatus(403);},
    requireIdentity:(req,res,next)=>{req.identityUser=users.get(req.get('authorization'));return req.identityUser?next():res.sendStatus(401);}}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const request=async(path,method='GET',body,token='admin')=>fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{authorization:token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
  try{
    assert.equal((await request('/admin/signup-allowlist','POST',{email:'new@example.test'},'member')).status,403);
    assert.equal((await request('/admin/signup-allowlist','POST',{email:'invalid'})).status,400);
    assert.equal((await request('/admin/signup-allowlist','POST',{email:'admin@example.test'})).status,403);
    assert.equal((await request('/admin/signup-allowlist','POST',{email:' New@Example.Test '})).status,201);
    assert.equal(users.size,0,'allowlisting must not precreate an auth account');
    assert.equal((await request('/admin/signup-allowlist','POST',{email:'new@example.test'})).status,201);
    const list=await(await request('/admin/signup-allowlist')).json();assert.equal(list.entries.length,1);assert.equal(list.entries[0].email,'new@example.test');
    assert.equal(entries.get('new@example.test').activeStaff,false,'signup approval must not activate staff access');
    const user={uid:'new',email:'new@example.test',customClaims:{other:'keep'},metadata:{}};users.set(user.email,user);
    assert.equal((await request('/auth/claim-username','POST',{username:'newuser'},user.email)).status,201);assert.equal(user.customClaims.other,'keep');
    assert.equal((await request('/admin/signup-allowlist/staff:1','PATCH',{active:false})).status,200);
    user.customClaims.careflowSignupAllowed=true;
    assert.equal((await request('/auth/claim-username','POST',{username:'newuser'},user.email)).status,403,'inactive persisted permission overrides legacy approval');
    assert.equal((await request('/admin/signup-allowlist/staff:1','DELETE')).status,200);
    assert.equal(user.customClaims.careflowSignupAllowed,undefined);
    assert.equal(entries.size,1,'removing approval preserves staff row');
    assert.equal(entries.get('new@example.test').active,false);
    assert.equal((await(await request('/admin/signup-allowlist')).json()).entries.length,0);
    assert.equal((await request('/auth/claim-username','POST',{username:'newuser'},user.email)).status,403);
    pool.query=async()=>{throw Error('database unavailable');};
    assert.equal((await request('/admin/signup-allowlist','POST',{email:'new@example.test'})).status,503);
    assert.equal((await request('/auth/claim-username','POST',{username:'newuser'},user.email)).status,503);
  }finally{server.close();}
});
