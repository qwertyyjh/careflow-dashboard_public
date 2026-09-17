import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {reviewSchema,verifyRecord} from '../scripts/schema-change-harness.mjs';
const schema=[...['email','signup_allowed','name','active','role','auth_subject','account_profile','created_at','updated_at'].map(column_name=>({table_name:'staff',column_name})),{table_name:'patients',column_name:'id'},{table_name:'fall_events',column_name:'id'}];
test('existing signup fields require reuse and no DDL',()=>{
 const result=reviewSchema({export:schema});assert.equal(result.schemaChangeRequired,false);assert.deepEqual(result.tables,['fall_events','patients','staff']);
 assert.throws(()=>reviewSchema(schema,{storage:'new-table'}),/중복 저장 구조 차단/);
 assert.throws(()=>reviewSchema(schema.filter(r=>r.column_name!=='email')),/컬럼/);
 assert.throws(()=>reviewSchema([...schema,{table_name:'unexpected',column_name:'id'}]),/3개 테이블/);
});
test('missing, altered and stale review evidence blocks verification',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'careflow-schema-gate-'));
 try{
  const source=join(dir,'schema.json'),recordPath=join(dir,'review.json'),bytes=JSON.stringify(schema),now=Date.now();await writeFile(source,bytes);
  const record={version:1,reviewedAt:new Date(now).toISOString(),schemaPath:source,schemaSha256:createHash('sha256').update(bytes).digest('hex'),intent:'signup-allowlist',storage:'existing-columns',review:reviewSchema(schema)};
  await writeFile(recordPath,JSON.stringify(record));assert.equal((await verifyRecord(recordPath)).schemaChangeRequired,false);
  await assert.rejects(()=>verifyRecord(recordPath,{now:now+86400001}),/24시간/);
  await writeFile(source,'[]');await assert.rejects(()=>verifyRecord(recordPath),/근거가 바뀌었/);
  await assert.rejects(()=>verifyRecord(join(dir,'missing.json')));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('signup production implementation reuses staff and cannot resurrect the abandoned table',async()=>{
 const {readFile}=await import('node:fs/promises');
 const sources=await Promise.all(['staff-accounts.js','signup-permissions.js'].map(name=>readFile(new URL('../careflow-backend/src/'+name,import.meta.url),'utf8')));
 for(const source of sources)assert.doesNotMatch(source,/signup_email_permissions|CREATE\s+TABLE|DROP\s+TABLE/i);
 assert.match(sources[1],/INSERT INTO public\.staff\(name,email,role,active,signup_allowed,account_profile\)/);
 assert.doesNotMatch(sources[1],/DELETE FROM public\.staff/i);
});

test('mentor simplification permits only six columns and preserves multiple camera identity',async()=>{
 const {mentorDrops,mentorKeeps}=await import('../scripts/schema-change-harness.mjs');
 const current=[...new Set([...mentorDrops,...mentorKeeps])].map(name=>{const [table_name,column_name]=name.split('.');return {table_name,column_name};});
 const review=reviewSchema(current,{intent:'mentor-simplification'});
 assert.equal(review.drop.length,6);assert.ok(review.keep.includes('fall_events.source_id'));
 assert.throws(()=>reviewSchema(current.filter(r=>r.column_name!=='source_id'),{intent:'mentor-simplification'}),/유지 컬럼/);
 assert.throws(()=>reviewSchema(current,{intent:'mentor-simplification',storage:'new-table'}),/3개 테이블/);
});
