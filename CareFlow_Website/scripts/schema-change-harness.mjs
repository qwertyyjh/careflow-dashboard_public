#!/usr/bin/env node
// A review gate, not a database driver. It never executes SQL or edits the DB.
import {readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const mentorDrops=['patients.display_order','staff.display_order','fall_events.started_at','fall_events.confidence','fall_events.notification_status','fall_events.acknowledged_by'];
export const mentorKeeps=['patients.status','staff.username','staff.username_normalized','staff.active','fall_events.source_id','fall_events.detected_at','fall_events.acknowledged_at','fall_events.handled_by','fall_events.processed_at','fall_events.fall_status','fall_events.created_at','patients.data_origin','staff.data_origin','fall_events.data_origin'];
export function reviewSchema(document,{intent='signup-allowlist',storage='existing-columns'}={}){
  const arrays=Array.isArray(document)?[document]:Object.values(document||{}).filter(Array.isArray);
  const rows=arrays.flat();
  if(!rows.length||rows.some(r=>!r||typeof r.table_name!=='string'||typeof r.column_name!=='string'))throw Error('현재 DB에서 내보낸 테이블·컬럼 근거가 필요합니다.');
  if(intent==='mentor-simplification'){
    const columns=new Set(rows.map(r=>r.table_name+'.'+r.column_name));
    const tables=[...new Set(rows.map(r=>r.table_name))].sort();
    if(storage!=='existing-columns'||tables.join(',')!=='fall_events,patients,staff')throw Error('승인된 기존 3개 테이블만 변경할 수 있습니다.');
    const missing=[...mentorDrops,...mentorKeeps].filter(c=>!columns.has(c));
    if(missing.length)throw Error('삭제 전 현재 구조와 유지 컬럼 확인 필요: '+missing.join(', '));
    return {intent,storage,tables,drop:mentorDrops,keep:mentorKeeps,schemaChangeRequired:true,allowedTables:tables,blockedActions:['CREATE TABLE','DROP TABLE','CASCADE'],status:'reviewed'};
  }
  if(intent!=='signup-allowlist')throw Error('등록되지 않은 변경 목적입니다. 요구사항과 재사용 기준을 먼저 추가하세요.');
  const tables=[...new Set(rows.map(r=>r.table_name))].sort();
  const staff=new Set(rows.filter(r=>r.table_name==='staff').map(r=>r.column_name));
  const required=['email','signup_allowed','name','active','role','auth_subject','account_profile','created_at','updated_at'];
  const missing=required.filter(c=>!staff.has(c));
  if(missing.length)throw Error('기존 staff 컬럼을 확인하세요: '+missing.join(', '));
  if(storage!=='existing-columns')throw Error('중복 저장 구조 차단: staff.email과 staff.signup_allowed가 이미 존재합니다. 신규 테이블을 만들 수 없습니다.');
  if(tables.join(',')!=='fall_events,patients,staff')throw Error('승인된 3개 테이블 구조와 다릅니다. 실제 DB 상태를 재검토하세요.');
  return {intent,storage,tables,reuse:['staff.email','staff.signup_allowed'],schemaChangeRequired:false,allowedTables:['staff'],blockedActions:['CREATE TABLE','DROP TABLE','ALTER TABLE'],status:'reviewed'};
}
const sha=data=>createHash('sha256').update(data).digest('hex');
export async function verifyRecord(recordPath,{now=Date.now()}={}){
  const record=JSON.parse(await readFile(recordPath,'utf8'));
  if(record.version!==1||!Number.isFinite(Date.parse(record.reviewedAt))||now-Date.parse(record.reviewedAt)>86400000||Date.parse(record.reviewedAt)>now+60000)throw Error('검토 기록이 없거나 24시간이 지났습니다. 현재 DB를 다시 확인하세요.');
  const bytes=await readFile(record.schemaPath);
  if(sha(bytes)!==record.schemaSha256)throw Error('DB 구조 근거가 바뀌었습니다. 변경안을 다시 검토하세요.');
  const result=reviewSchema(JSON.parse(bytes),record);
  if(JSON.stringify(result)!==JSON.stringify(record.review))throw Error('검토 기록과 변경 목적이 일치하지 않습니다.');
  return result;
}
async function main(){
  const [command,...rest]=process.argv.slice(2),args={};
  for(let i=0;i<rest.length;i+=2){if(!rest[i]?.startsWith('--')||!rest[i+1])throw Error('옵션 이름과 값이 필요합니다.');args[rest[i].slice(2)]=rest[i+1];}
  if(command==='review'){
    if(!args.schema||!args.record||!args.storage)throw Error('--schema, --record, --storage가 필요합니다.');
    const schemaPath=resolve(args.schema),bytes=await readFile(schemaPath);
    const info=await stat(schemaPath);
    if(Date.now()-info.mtimeMs>86400000)throw Error('오래된 구조 파일입니다. DBeaver에서 현재 구조를 다시 내보내세요.');
    const options={intent:args.intent||'signup-allowlist',storage:args.storage};
    const review=reviewSchema(JSON.parse(bytes),options);
    await writeFile(args.record,JSON.stringify({version:1,reviewedAt:new Date().toISOString(),schemaPath,schemaSha256:sha(bytes),...options,review},null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(JSON.stringify(review));
  }else if(command==='verify'){
    if(!args.record)throw Error('--record가 필요합니다.');
    console.log(JSON.stringify(await verifyRecord(args.record)));
  }else throw Error('review 또는 verify를 지정하세요.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(e=>{console.error('SCHEMA_GATE_BLOCKED: '+e.message);process.exitCode=1;});
