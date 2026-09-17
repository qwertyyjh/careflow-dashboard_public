import test from 'node:test';
import {hospitalPool} from './helpers/hospital-pool.mjs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {once} from 'node:events';
import {createHospitalAdminRouter} from '../careflow-backend/src/hospital-admin.js';
const require=createRequire(new URL('../careflow-backend/package.json',import.meta.url));
const express=require('express');

async function fixture() {
  const users=new Map([
    ['root',{uid:'root',email:'yangjeehoo0925@gmail.com',emailVerified:true,customClaims:{otherClaim:'keep'}}],
    ['a',{uid:'a',email:'a@example.test',emailVerified:true,customClaims:{otherClaim:'keep',careflowHospitalId:'hospital-a',careflowHospitalName:'가상 A병원',careflowRole:'간호사',careflowActive:true}}],
    ['b',{uid:'b',email:'b@example.test',emailVerified:true,customClaims:{}}],
  ]);
  const auth={
    getUser:async uid=>{const user=users.get(uid);if(!user)throw Error('missing');return user;},
    listUsers:async()=>({users:[...users.values()]}),
    setCustomUserClaims:async(uid,claims)=>{users.get(uid).customClaims=claims;},
  };
  const members=new Map([['a',{auth_subject:'a',hospital_domain_id:'hospital-a',hospital_name:'가상 A병원',role:'간호사',active:true}]]);
  const db=hospitalPool(members);
  const app=express();app.use(express.json());
  app.use('/api/admin',createHospitalAdminRouter({auth,requireAdminIdentity:(req,_res,next)=>{req.db=db;next();},isApprovedAdmin:async user=>user.uid==='root'}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  return {users,members,server,base:`http://127.0.0.1:${server.address().port}`};
}

test('administrator can assign an existing virtual hospital in PostgreSQL',async()=>{
  const {users,members,server,base}=await fixture();
  try {
    const response=await fetch(`${base}/api/admin/accounts/b/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({hospitalId:'hospital-a',role:'의사'})});
    assert.equal(response.status,200);
    assert.equal(members.get('b').hospital_domain_id,'hospital-a');assert.equal(members.get('b').role,'의사');assert.deepEqual(users.get('b').customClaims,{});
  } finally {server.close();}
});

test('administrator can create a virtual hospital and unrelated claims survive reassignment',async()=>{
  const {users,members,server,base}=await fixture();
  try {
    const response=await fetch(`${base}/api/admin/accounts/a/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({newHospitalName:'가상 새봄병원',role:'간호조무사'})});
    assert.equal(response.status,200);const claims=users.get('a').customClaims;
    assert.equal(claims.otherClaim,'keep');assert.equal(members.get('a').hospital_name,'가상 새봄병원');assert.equal(members.get('a').role,'간호조무사');assert.match(members.get('a').hospital_domain_id,/^[a-f0-9-]{36}$/);
  } finally {server.close();}
});

test('global administrator cannot be assigned and removing assignment fails closed',async()=>{
  const {users,members,server,base}=await fixture();
  try {
    const protectedResponse=await fetch(`${base}/api/admin/accounts/root/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({hospitalId:'hospital-a',role:'관리자'})});
    assert.equal(protectedResponse.status,403);
    const removed=await fetch(`${base}/api/admin/accounts/a/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({hospitalId:null})});
    assert.equal(removed.status,200);assert.equal(members.get('a').active,false);assert.equal(members.get('a').hospital_domain_id,null);assert.equal(users.get('a').customClaims.otherClaim,'keep');
  } finally {server.close();}
});
