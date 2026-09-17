import express from 'express';
import {randomUUID} from 'node:crypto';
const roles=new Set(['의사','간호사','간호조무사','관리자']);
const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);

export function createHospitalAdminRouter({auth,requireAdminIdentity,isApprovedAdmin}) {
 const router=express.Router();router.use(requireAdminIdentity);
 router.get('/hospitals',async(req,res)=>{
  try{res.json({hospitals:(await req.db.query(`SELECT hospital_domain_id AS id,max(COALESCE(NULLIF(hospital_name,''),hospital_domain_id)) AS name FROM public.staff WHERE hospital_domain_id IS NOT NULL GROUP BY hospital_domain_id ORDER BY name`)).rows});}
  catch{res.status(503).json({error:'요양병원 목록을 읽지 못했습니다.'});}
 });
 router.patch('/accounts/:uid/hospital',async(req,res)=>{
  const {hospitalId,role,newHospitalName}=req.body||{};
  const name=typeof newHospitalName==='string'?newHospitalName.trim():'';
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(req.params.uid)||Object.keys(req.body||{}).some(k=>!['hospitalId','role','newHospitalName'].includes(k))||
    (name?(name.length>50||hospitalId!==undefined):!(hospitalId===null||validId(hospitalId)))||((name||hospitalId!==null)&&!roles.has(role)))
    return res.status(400).json({error:'요양병원과 직무를 확인해 주세요.'});
  let client;
  try{
   const target=await auth.getUser(req.params.uid);
   if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자는 모든 요양병원을 관리합니다.'});
   client=await req.db.connect();await client.query('BEGIN');
   let id=hospitalId,hospitalName=name;
   if(name)id=randomUUID();
   else if(id!==null){const found=await client.query('SELECT hospital_name FROM public.staff WHERE hospital_domain_id=$1 ORDER BY hospital_name NULLS LAST LIMIT 1',[id]);if(!found.rowCount){await client.query('ROLLBACK');return res.status(400).json({error:'등록된 요양병원을 선택해 주세요.'});}hospitalName=found.rows[0].hospital_name||id;}
   // Referenced clinical staff cannot move: preserve historical hospital identity.
   // ON UPDATE restrictions fail the entire transaction without partially assigning access.
   await client.query(`INSERT INTO public.staff(auth_subject,name,role,active,hospital_domain_id,hospital_name,data_origin)
     VALUES($1,$2,$3,$4,$5,$6,'SAMPLE')
     ON CONFLICT(auth_subject) DO UPDATE SET hospital_domain_id=EXCLUDED.hospital_domain_id,
       hospital_name=EXCLUDED.hospital_name,role=EXCLUDED.role,active=EXCLUDED.active,updated_at=now()`,
     [target.uid,target.displayName||target.email||'직원',id===null?null:role,id!==null,id,hospitalName||null]);
   await client.query('COMMIT');res.json({ok:true,message:id===null?'병원 접근을 해제했습니다.':'요양병원 소속과 직무를 저장했습니다.'});
  }catch(e){if(client)await client.query('ROLLBACK').catch(()=>{});res.status(e.code==='23503'?409:503).json({error:e.code==='23503'?'환자·사건 기록에 연결된 직원입니다. 기존 기록을 보존하는 전원 절차가 필요합니다.':'요양병원 소속을 저장하지 못했습니다.'});}
  finally{await client?.release();}
 });
 return router;
}
