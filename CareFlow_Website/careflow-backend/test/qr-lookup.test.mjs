import assert from 'node:assert/strict';
import {test} from 'node:test';
import express from 'express';
import {createQrRouter} from '../src/qr-tokens.js';

test('QR lookup uses the authenticated hospital scope', async () => {
  const queries=[];
  let access={isAdmin:true,hospitalId:null};
  const app=express();
  app.use(express.json());
  app.use((req,_res,next)=>{
    req.access=access;
    req.db={query:async(sql,params)=>{
      queries.push({sql,params});
      return sql.startsWith('SELECT')?{rowCount:1,rows:[{id:'token-id',patient_id:'patient-id'}]}:{rowCount:1};
    }};
    next();
  });
  app.use('/api/qr',createQrRouter());
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise(resolve=>server.once('listening',resolve));
    const url=`http://127.0.0.1:${server.address().port}/api/qr/lookup`;
    const post=async body=>{
      const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      return {status:response.status,data:await response.json()};
    };
    const token='A'.repeat(43);
    assert.equal((await post({token})).status,400);
    assert.deepEqual((await post({token,hospitalId:'sample-careflow-20260914'})).data,{ok:true,patientId:'patient-id'});
    assert.equal(queries.find(({sql})=>sql.startsWith('SELECT')).params[1],'sample-careflow-20260914');
    access={isAdmin:false,hospitalId:'ward-hospital'};
    assert.equal((await post({token,hospitalId:'other-hospital'})).status,400);
    assert.equal((await post({token})).status,200);
    assert.equal(queries.filter(({sql})=>sql.startsWith('SELECT')).at(-1).params[1],'ward-hospital');
  } finally {
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
});
