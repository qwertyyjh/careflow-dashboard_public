import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export async function verifyConnectionChange(r,now=Date.now()){
  if(!Number.isFinite(Date.parse(r.checkedAt))||now-Date.parse(r.checkedAt)>3600000||Date.parse(r.checkedAt)>now)throw Error('연결 근거는 1시간 이내여야 합니다.');
  if(!r.history?.includes('708cf6e')||!r.history?.includes('e7dde68'))throw Error('과거 TLS 도입·변경 이력 확인이 필요합니다.');
  if(!['trusted-ca','encrypted-unverified','cloudsql-proxy'].every(x=>r.alternatives?.includes(x)))throw Error('연결 대안 비교가 필요합니다.');
  if(r.target!=='project-db-campus.smhrd.com:3310/careflow'||r.policy!=='academy-encrypted-unverified'||r.explicitUserApproval!==true)throw Error('승인된 대상·TLS 정책과 일치하지 않습니다.');
  if(r.serverIdentityVerified!==false||r.encrypted!==true)throw Error('암호화와 서버 신원 검증을 구분하세요.');
  if(r.dataIdentical!==true||r.previewDbHealthy!==true||r.writeRollbackPassed!==true)throw Error('데이터 일치·시험 서버 연결·쓰기 롤백 검증이 필요합니다.');
  for(const k of ['source','destination']){
    const b=r.backups?.[k];if(!b?.path||!b.sha256)throw Error('양쪽 데이터 백업이 필요합니다.');
    if(createHash('sha256').update(await readFile(b.path)).digest('hex')!==b.sha256)throw Error('백업 근거가 변경되었습니다.');
  }
  return {status:'passed',target:r.target,serverIdentityVerified:false,encrypted:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{console.log(JSON.stringify(await verifyConnectionChange(JSON.parse(await readFile(process.argv[2],'utf8')))));}
  catch(e){console.error('CONNECTION_GATE_BLOCKED: '+e.message);process.exitCode=1;}
}
