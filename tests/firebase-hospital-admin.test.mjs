import test from 'node:test';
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
  const app=express();app.use(express.json());
  app.use('/api/admin',createHospitalAdminRouter({auth,requireAdminIdentity:(_req,_res,next)=>next(),isApprovedAdmin:async user=>user.uid==='root'}));
  const server=app.listen(0,'127.0.0.1');await once(server,'listening');
  return {users,server,base:`http://127.0.0.1:${server.address().port}`};
}

test('administrator can assign an existing virtual hospital without PostgreSQL',async()=>{
  const {users,server,base}=await fixture();
  try {
    const response=await fetch(`${base}/api/admin/accounts/b/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({hospitalId:'hospital-a',role:'의사'})});
    assert.equal(response.status,200);
    assert.deepEqual(users.get('b').customClaims,{careflowHospitalId:'hospital-a',careflowHospitalName:'가상 A병원',careflowRole:'의사',careflowActive:true});
  } finally {server.close();}
});

test('administrator can create a virtual hospital and unrelated claims survive reassignment',async()=>{
  const {users,server,base}=await fixture();
  try {
    const response=await fetch(`${base}/api/admin/accounts/a/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({newHospitalName:'가상 새봄병원',role:'학생'})});
    assert.equal(response.status,200);const claims=users.get('a').customClaims;
    assert.equal(claims.otherClaim,'keep');assert.equal(claims.careflowHospitalName,'가상 새봄병원');assert.equal(claims.careflowRole,'학생');assert.match(claims.careflowHospitalId,/^[a-f0-9-]{36}$/);
  } finally {server.close();}
});

test('global administrator cannot be assigned and removing assignment fails closed',async()=>{
  const {users,server,base}=await fixture();
  try {
    const protectedResponse=await fetch(`${base}/api/admin/accounts/root/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({hospitalId:'hospital-a',role:'관리자'})});
    assert.equal(protectedResponse.status,403);
    const removed=await fetch(`${base}/api/admin/accounts/a/hospital`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({hospitalId:null})});
    assert.equal(removed.status,200);assert.deepEqual(users.get('a').customClaims,{otherClaim:'keep'});
  } finally {server.close();}
});
