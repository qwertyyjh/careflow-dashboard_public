import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyConnectionChange} from '../scripts/connection-change-harness.mjs';
test('connection switch blocks stale, incomplete, falsely verified and changed backup evidence',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'connection-gate-'));
 try{
 const path=join(dir,'backup');await writeFile(path,'snapshot');const sha256=createHash('sha256').update('snapshot').digest('hex');const now=Date.now();
 const r={checkedAt:new Date(now).toISOString(),history:['708cf6e','e7dde68'],alternatives:['trusted-ca','encrypted-unverified','cloudsql-proxy'],target:'project-db-campus.smhrd.com:3310/careflow',policy:'academy-encrypted-unverified',explicitUserApproval:true,encrypted:true,serverIdentityVerified:false,dataIdentical:true,previewDbHealthy:true,writeRollbackPassed:true,backups:{source:{path,sha256},destination:{path,sha256}}};
 assert.equal((await verifyConnectionChange(r,now)).status,'passed');
 for(const change of [{checkedAt:new Date(now-3600001).toISOString()},{history:[]},{alternatives:[]},{explicitUserApproval:false},{serverIdentityVerified:true},{dataIdentical:false},{previewDbHealthy:false},{writeRollbackPassed:false},{target:'other'}])await assert.rejects(verifyConnectionChange({...r,...change},now));
 await writeFile(path,'changed');await assert.rejects(verifyConnectionChange(r,now),/백업/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
