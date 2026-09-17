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

test('CloudSQL gate requires exact proxy target, recent evidence, zero charge and non-owner runtime role',async()=>{
 const {cloudSqlInstance}=await import('../scripts/connection-change-harness.mjs');
 const {mentorDrops}=await import('../scripts/schema-change-harness.mjs');
 const dir=await mkdtemp(join(tmpdir(),'cloudsql-gate-'));
 try{
 const path=join(dir,'evidence');await writeFile(path,'snapshot');const now=Date.now(),checkedAt=new Date(now).toISOString();
 const proof={path,checkedAt,sha256:createHash('sha256').update('snapshot').digest('hex')};
 const r={mode:'cloudsql-switch',checkedAt,history:['708cf6e','e7dde68'],alternatives:['trusted-ca','encrypted-unverified','cloudsql-proxy'],target:cloudSqlInstance,host:'/cloudsql/'+cloudSqlInstance,database:'careflow',policy:'verify',dbSsl:false,explicitUserApproval:true,encrypted:true,serverIdentityVerified:true,proxyTlsVerified:true,dataIdentical:true,previewDbHealthy:true,writeRollbackPassed:true,backups:{source:proof,destination:proof},runtimeRole:{name:'careflow_app',superuser:false,bypassRls:false,ownsDatabase:false,ownsTables:false},comparison:{latestRowsSynced:true,ignoredColumns:mentorDrops},noCharge:{account:'smarthrd12345@gmail.com',state:'FREE_TRIAL',actualChargeKrw:0,paidUpgrade:false,useThroughKst:'2026-10-06'},evidence:{comparison:proof,preview:proof,role:proof,trial:proof}};
 assert.equal((await verifyConnectionChange(r,now)).status,'passed');
 for(const change of [{mode:'other'},{host:'127.0.0.1'},{target:'other-instance'},{dbSsl:true},{proxyTlsVerified:false},{serverIdentityVerified:false},{policy:'academy-encrypted-unverified'},{runtimeRole:{...r.runtimeRole,ownsTables:true}},{runtimeRole:{...r.runtimeRole,bypassRls:true}},{runtimeRole:{...r.runtimeRole,superuser:true}},{noCharge:{...r.noCharge,paidUpgrade:true}},{noCharge:{...r.noCharge,actualChargeKrw:1}},{comparison:{...r.comparison,ignoredColumns:[...mentorDrops,'fall_events.source_id']}},{backups:{...r.backups,source:{...proof,checkedAt:new Date(now-3600001).toISOString()}}},{evidence:{...r.evidence,trial:{...proof,checkedAt:new Date(now+1).toISOString()}}}])await assert.rejects(verifyConnectionChange({...r,...change},now));
 await writeFile(path,'changed');await assert.rejects(verifyConnectionChange(r,now),/근거 파일/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
