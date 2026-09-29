import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {createQrRouter} from '../src/qr-tokens.js';

test('QR rotation stores exact minutes and keeps legacy hours compatible',async()=>{
  let minuteColumn=true,storedMinutes=60,write=null,revoked=false,expiresAt=null;
  const previousKey=process.env.CAREFLOW_QR_ENCRYPTION_KEY;
  process.env.CAREFLOW_QR_ENCRYPTION_KEY='11'.repeat(32);
  const app=express();
  app.use(express.json());
  app.use((req,_res,next)=>{
    req.identity={uid:'admin-id'};
    req.access={isAdmin:true,hospitalId:null};
    req.db={query:async(sql,args=[])=>{
      if(sql.startsWith('SELECT COALESCE'))return {rows:[{rotation_minutes:storedMinutes}]};
      if(sql.startsWith('SELECT EXISTS'))return {rows:[{ready:minuteColumn}]};
      if(sql.startsWith('SELECT id FROM public.staff'))return {rows:[]};
      if(sql.startsWith('SELECT id FROM public.patients'))return {rows:[{id:'patient-1'}]};
      if(sql.includes('FROM public.qr_patient_tokens WHERE'))return {rows:[]};
      if(sql.startsWith('INSERT INTO public.qr_patient_tokens')){
        expiresAt=args[6];
        return {rows:[{id:'token-1',token_hash:args[2],token_ciphertext:args[3],token_iv:args[4],token_tag:args[5],expires_at:expiresAt,revoked_at:null}]};
      }
      if(sql.startsWith('INSERT INTO public.qr_rotation_settings')){write=args;storedMinutes=args[3]??args[1]*60;}
      if(sql.startsWith('UPDATE public.qr_patient_tokens'))revoked=true;
      return {rows:[],rowCount:1};
    }};
    next();
  });
  app.use('/api/qr',createQrRouter());
  const server=app.listen(0,'127.0.0.1');
  try{
    await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}/api/qr`;
    const save=async body=>fetch(`${base}/settings`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({hospitalId:'sample-careflow-20260914',...body})});
    assert.equal((await save({rotationMinutes:15})).status,200);
    assert.deepEqual(write,['sample-careflow-20260914',1,null,15]);
    assert.equal(revoked,true);
    assert.equal((await (await fetch(`${base}/settings?hospitalId=sample-careflow-20260914`)).json()).rotationMinutes,15);
    assert.equal((await fetch(`${base}/tokens?hospitalId=sample-careflow-20260914`)).status,200);
    assert.ok(Date.parse(expiresAt)-Date.now()>=14*60000);
    assert.ok(Date.parse(expiresAt)-Date.now()<=15*60000);
    assert.equal((await save({rotationMinutes:90})).status,200);
    assert.deepEqual(write,['sample-careflow-20260914',2,null,90]);
    assert.equal((await save({rotationHours:1})).status,200);
    assert.equal(storedMinutes,60);
    for(const body of [{rotationMinutes:0},{rotationMinutes:1.5},{rotationMinutes:15,rotationHours:1}])assert.equal((await save(body)).status,400);
    minuteColumn=false;
    assert.equal((await save({rotationMinutes:15})).status,409);
  }finally{
    if(previousKey===undefined)delete process.env.CAREFLOW_QR_ENCRYPTION_KEY;
    else process.env.CAREFLOW_QR_ENCRYPTION_KEY=previousKey;
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
