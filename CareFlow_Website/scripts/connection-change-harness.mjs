import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mentorDrops} from './schema-change-harness.mjs';
export const cloudSqlInstance='project-20214079-3e84-4fbb-b9e:asia-northeast3:careflow-trial-20260915';
const fresh=(value,now)=>Number.isFinite(Date.parse(value))&&now-Date.parse(value)<=3600000&&Date.parse(value)<=now;
async function hashEvidence(e,label,now){
  if(!e?.path||!e.sha256||!fresh(e.checkedAt,now))throw Error(label+' 근거 파일과 1시간 이내 확인 시각이 필요합니다.');
  if(createHash('sha256').update(await readFile(e.path)).digest('hex')!==e.sha256)throw Error(label+' 근거 파일이 변경되었습니다.');
}
export async function verifyConnectionChange(r,now=Date.now()){
  if(!Number.isFinite(Date.parse(r.checkedAt))||now-Date.parse(r.checkedAt)>3600000||Date.parse(r.checkedAt)>now)throw Error('연결 근거는 1시간 이내여야 합니다.');
  if(!r.history?.includes('708cf6e')||!r.history?.includes('e7dde68'))throw Error('과거 TLS 도입·변경 이력 확인이 필요합니다.');
  if(!['trusted-ca','encrypted-unverified','cloudsql-proxy'].every(x=>r.alternatives?.includes(x)))throw Error('연결 대안 비교가 필요합니다.');
  const mode=r.mode||'academy-return';
  if(!['academy-return','cloudsql-switch'].includes(mode))throw Error('등록되지 않은 연결 변경 모드입니다.');
  if(mode==='cloudsql-switch'){
    if(r.target!==cloudSqlInstance||r.host!=='/cloudsql/'+cloudSqlInstance||r.database!=='careflow'||r.policy!=='verify'||r.dbSsl!==false||r.explicitUserApproval!==true)throw Error('승인된 Cloud SQL 인스턴스·소켓·TLS 정책과 일치하지 않습니다.');
    if(r.serverIdentityVerified!==true||r.encrypted!==true||r.proxyTlsVerified!==true)throw Error('로컬 소켓과 프록시의 원격 TLS 검증을 구분하세요.');
    const role=r.runtimeRole;
    if(role?.name!=='careflow_app'||role.superuser!==false||role.bypassRls!==false||role.ownsDatabase!==false||role.ownsTables!==false)throw Error('실행 계정의 관리자·RLS 우회·소유자 권한 검증이 필요합니다.');
    const ignored=r.comparison?.ignoredColumns;
    if(r.comparison?.latestRowsSynced!==true||!Array.isArray(ignored)||JSON.stringify([...ignored].sort())!==JSON.stringify([...mentorDrops].sort()))throw Error('최신 행 동기화와 승인된 여섯 컬럼만 제외한 비교가 필요합니다.');
    const trial=r.noCharge;
    if(trial?.account!=='smarthrd12345@gmail.com'||trial.state!=='FREE_TRIAL'||trial.actualChargeKrw!==0||trial.paidUpgrade!==false||trial.useThroughKst!=='2026-10-06')throw Error('승인 계정·무료 체험·0원·사용 기한을 확인하세요.');
    for(const key of ['comparison','preview','role','trial'])await hashEvidence(r.evidence?.[key],key,now);
  }else{
    if(r.target!=='project-db-campus.smhrd.com:3310/careflow'||r.policy!=='academy-encrypted-unverified'||r.explicitUserApproval!==true)throw Error('승인된 대상·TLS 정책과 일치하지 않습니다.');
    if(r.serverIdentityVerified!==false||r.encrypted!==true)throw Error('암호화와 서버 신원 검증을 구분하세요.');
  }
  if(r.dataIdentical!==true||r.previewDbHealthy!==true||r.writeRollbackPassed!==true)throw Error('데이터 일치·시험 서버 연결·쓰기 롤백 검증이 필요합니다.');
  for(const k of ['source','destination']){
    const b=r.backups?.[k];
    if(mode==='cloudsql-switch'&&!fresh(b?.checkedAt,now))throw Error('백업은 1시간 이내여야 합니다.');
    if(!b?.path||!b.sha256)throw Error('양쪽 데이터 백업이 필요합니다.');
    if(createHash('sha256').update(await readFile(b.path)).digest('hex')!==b.sha256)throw Error('백업 근거가 변경되었습니다.');
  }
  return {status:'passed',mode,target:r.target,serverIdentityVerified:r.serverIdentityVerified,encrypted:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{console.log(JSON.stringify(await verifyConnectionChange(JSON.parse(await readFile(process.argv[2],'utf8')))));}
  catch(e){console.error('CONNECTION_GATE_BLOCKED: '+e.message);process.exitCode=1;}
}
