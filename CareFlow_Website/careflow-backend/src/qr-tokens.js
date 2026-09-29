import {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import express from 'express';
import {scopeValues} from './hospital-access.js';

function encryptionKey(){
  // Prefer a dedicated Secret Manager value; for the existing deployment, derive
  // a domain-separated key from its already secret DB password until provisioned.
  const value=String(process.env.CAREFLOW_QR_ENCRYPTION_KEY||process.env.DB_PASSWORD||'');
  if(!process.env.CAREFLOW_QR_ENCRYPTION_KEY&&value)return createHmac('sha256',value).update('careflow-patient-qr-encryption-v1').digest();
  if(/^[a-f0-9]{64}$/i.test(value))return Buffer.from(value,'hex');
  const decoded=Buffer.from(value,'base64');
  return decoded.length===32?decoded:null;
}
function seal(value,key){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  const ciphertext=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return {ciphertext:ciphertext.toString('base64url'),iv:iv.toString('base64url'),tag:cipher.getAuthTag().toString('hex')};
}
function unseal(row,key){
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(row.token_iv,'base64url'));
  decipher.setAuthTag(Buffer.from(row.token_tag,'hex'));
  return Buffer.concat([decipher.update(Buffer.from(row.token_ciphertext,'base64url')),decipher.final()]).toString('utf8');
}
const hash=value=>createHash('sha256').update(value).digest('hex');
const tokenValue=()=>randomBytes(32).toString('base64url');
const canManage=req=>req.access?.isAdmin===true||req.access?.role==='관리자';

export function createQrRouter(){
  const router=express.Router();
  router.get('/settings',async(req,res)=>{
    const [admin,hospital]=scopeValues(req);const hospitalId=admin?String(req.query.hospitalId||''):hospital;
    if(!/^[a-z0-9][a-z0-9_-]{0,49}$/.test(hospitalId))return res.status(400).json({error:'병원을 선택해 주세요.'});
    try{
      const result=await req.db.query("SELECT COALESCE((to_jsonb(s)->>'rotation_minutes')::integer,rotation_hours*60) AS rotation_minutes,updated_at FROM public.qr_rotation_settings s WHERE hospital_domain_id=$1",[hospitalId]);
      const rotationMinutes=result.rows[0]?.rotation_minutes||43200;
      return res.json({rotationMinutes,rotationHours:rotationMinutes/60,updatedAt:result.rows[0]?.updated_at||null,canManage:canManage(req)});
    }catch{return res.status(503).json({error:'QR 설정을 읽지 못했습니다.'});}
  });
  router.get('/tokens',async(req,res)=>{
    const key=encryptionKey();if(!key)return res.status(503).json({error:'QR 암호화 키 설정이 필요합니다.'});
    const [admin,hospital]=scopeValues(req);if(admin&&!req.query.hospitalId)return res.status(400).json({error:'병원을 선택해 주세요.'});
    const hospitalId=admin?String(req.query.hospitalId):hospital;
    if(!/^[a-z0-9][a-z0-9_-]{0,49}$/.test(hospitalId))return res.status(400).json({error:'병원 정보가 올바르지 않습니다.'});
    const db=req.db;
    try{
      await db.query('BEGIN');
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",[`careflow-qr:${hospitalId}`]);
      const settings=await db.query("SELECT COALESCE((to_jsonb(s)->>'rotation_minutes')::integer,rotation_hours*60) AS rotation_minutes FROM public.qr_rotation_settings s WHERE hospital_domain_id=$1",[hospitalId]);
      const rotationMinutes=settings.rows[0]?.rotation_minutes||43200;
      const patients=await db.query('SELECT id FROM public.patients WHERE hospital_domain_id=$1 AND deleted_at IS NULL',[hospitalId]);
      const tokens=[];
      for(const patient of patients.rows){
        await db.query(`UPDATE public.qr_patient_tokens SET revoked_at=now() WHERE hospital_domain_id=$1 AND patient_id=$2 AND revoked_at IS NULL AND expires_at<=now()`,[hospitalId,patient.id]);
        let result=await db.query(`SELECT id,token_hash,token_ciphertext,token_iv,token_tag,expires_at,revoked_at
          FROM public.qr_patient_tokens WHERE hospital_domain_id=$1 AND patient_id=$2 AND revoked_at IS NULL AND expires_at>now()
          ORDER BY issued_at DESC LIMIT 1`,[hospitalId,patient.id]);
        let row=result.rows[0];
        if(row){try{unseal(row,key);}catch{await db.query('UPDATE public.qr_patient_tokens SET revoked_at=now() WHERE id=$1',[row.id]);row=null;}}
        if(!row){
          const token=tokenValue(),sealed=seal(token,key),expiresAt=new Date(Date.now()+rotationMinutes*60000).toISOString();
          result=await db.query(`INSERT INTO public.qr_patient_tokens
            (hospital_domain_id,patient_id,token_hash,token_ciphertext,token_iv,token_tag,expires_at)
            VALUES($1,$2,$3,$4,$5,$6,$7)
            RETURNING id,token_hash,token_ciphertext,token_iv,token_tag,expires_at,revoked_at`,
            [hospitalId,patient.id,hash(token),sealed.ciphertext,sealed.iv,sealed.tag,expiresAt]);
          row=result.rows[0];
        }
        tokens.push({id:row.id,patient_id:patient.id,token:unseal(row,key),token_hash:row.token_hash,expires_at:row.expires_at,revoked_at:row.revoked_at});
      }
      await db.query('COMMIT');
      return res.json({tokens,rotationMinutes,rotationHours:rotationMinutes/60,canManage:canManage(req)});
    }catch{await db.query('ROLLBACK').catch(()=>{});return res.status(503).json({error:'환자 QR 정보를 불러오지 못했습니다.'});}
  });
  router.patch('/settings',async(req,res)=>{
    if(!canManage(req))return res.status(403).json({error:'병원 관리자만 QR 변경 주기를 설정할 수 있습니다.'});
    const hasMinutes=Object.hasOwn(req.body||{},'rotationMinutes');
    const hasHours=Object.hasOwn(req.body||{},'rotationHours');
    const value=hasMinutes?req.body.rotationMinutes:req.body?.rotationHours;
    const minutes=typeof value==='number'?value*(hasMinutes?1:60):NaN;
    if(hasMinutes===hasHours||!Number.isInteger(minutes)||minutes<1||minutes>525600)return res.status(400).json({error:'변경 주기는 1분~8760시간으로 입력해 주세요.'});
    const [admin,hospital]=scopeValues(req);const hospitalId=admin?String(req.body?.hospitalId||''):hospital;
    if(!/^[a-z0-9][a-z0-9_-]{0,49}$/.test(hospitalId))return res.status(400).json({error:'병원 정보가 올바르지 않습니다.'});
    const db=req.db;
    try{
      await db.query('BEGIN');
      const staff=await db.query(`SELECT id FROM public.staff WHERE auth_subject=$1 AND active AND role='관리자' AND hospital_domain_id=$2`,[req.identity.uid,hospitalId]);
      const staffId=staff.rows[0]?.id||null;
      if(!admin&&!staffId){await db.query('ROLLBACK');return res.status(403).json({error:'병원 관리자만 변경할 수 있습니다.'});}
      const minuteSchema=(await db.query("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='qr_rotation_settings' AND column_name='rotation_minutes') AS ready")).rows[0]?.ready;
      if(!minuteSchema&&minutes%60!==0){await db.query('ROLLBACK');return res.status(409).json({error:'분 단위 저장을 위한 DB 구조 적용이 필요합니다.'});}
      await db.query(`INSERT INTO public.qr_rotation_settings(hospital_domain_id,rotation_hours,updated_by,updated_at${minuteSchema?',rotation_minutes':''})
        VALUES($1,$2,$3,now()${minuteSchema?',$4':''}) ON CONFLICT(hospital_domain_id) DO UPDATE SET rotation_hours=excluded.rotation_hours,updated_by=excluded.updated_by,updated_at=now()${minuteSchema?',rotation_minutes=excluded.rotation_minutes':''}`,[hospitalId,Math.ceil(minutes/60),staffId,...(minuteSchema?[minutes]:[])]);
      await db.query(`UPDATE public.qr_patient_tokens SET revoked_at=now() WHERE hospital_domain_id=$1 AND revoked_at IS NULL`,[hospitalId]);
      await db.query('COMMIT');return res.json({ok:true,rotationMinutes:minutes,rotationHours:minutes/60});
    }catch{await db.query('ROLLBACK').catch(()=>{});return res.status(503).json({error:'QR 변경 주기를 저장하지 못했습니다.'});}
  });
  router.post('/lookup',async(req,res)=>{
    const token=typeof req.body?.token==='string'?req.body.token:'';
    if(Object.keys(req.body||{}).some(key=>key!=='token'&&key!=='hospitalId')||!/^[A-Za-z0-9_-]{43}$/.test(token))return res.status(400).json({error:'유효하지 않은 QR코드입니다.'});
    const [admin,hospital]=scopeValues(req);
    if(!admin&&req.body?.hospitalId!==undefined)return res.status(400).json({error:'병원 정보가 올바르지 않습니다.'});
    const hospitalId=admin?String(req.body?.hospitalId||''):hospital;
    if(!/^[a-z0-9][a-z0-9_-]{0,49}$/.test(hospitalId))return res.status(400).json({error:'병원 정보가 올바르지 않습니다.'});
    try{
      const result=await req.db.query(`SELECT t.id,t.patient_id FROM public.qr_patient_tokens t
        JOIN public.patients p ON p.id=t.patient_id AND p.hospital_domain_id=t.hospital_domain_id
        WHERE t.token_hash=$1 AND t.hospital_domain_id=$2 AND t.revoked_at IS NULL AND t.expires_at>now() AND p.deleted_at IS NULL`,[hash(token),hospitalId]);
      if(!result.rowCount)return res.status(404).json({error:'유효하지 않거나 만료된 QR코드입니다.'});
      await req.db.query('UPDATE public.qr_patient_tokens SET last_scanned_at=now() WHERE id=$1',[result.rows[0].id]);
      return res.json({ok:true,patientId:result.rows[0].patient_id});
    }catch{return res.status(503).json({error:'QR코드를 조회하지 못했습니다.'});}
  });
  return router;
}
