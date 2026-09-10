import express from 'express';
import {randomUUID} from 'node:crypto';
const roles=new Set(['의사','간호사','관리자','학생']);
const validId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,49}$/.test(v);

// A hospital is identified by staff.hospital_domain_id; no seventh registry
// table is needed. New hospital names are saved with the first assignment.
export function createHospitalAdminRouter({pool,auth,requireAdminIdentity,isApprovedAdmin}) {
 const r=express.Router();r.use(requireAdminIdentity);
 r.get('/hospitals',async(_req,res)=>{
  try{const q=await pool.query(`SELECT hospital_domain_id AS id,min(hospital_name) AS name
   FROM public.staff WHERE hospital_domain_id IS NOT NULL GROUP BY hospital_domain_id ORDER BY name,id`);res.json({hospitals:q.rows});}
  catch{res.status(503).json({error:'요양병원 목록을 읽지 못했습니다.'});}
 });
 r.patch('/accounts/:uid/hospital',async(req,res)=>{
  const {hospitalId,role,newHospitalName}=req.body||{};
  const name=typeof newHospitalName==='string'?newHospitalName.trim():'';
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(req.params.uid)||
   Object.keys(req.body||{}).some(k=>!['hospitalId','role','newHospitalName'].includes(k))||
   (name?name.length>50||hospitalId!==undefined:!(hospitalId===null||validId(hospitalId)))||
   ((name||hospitalId!==null)&&!roles.has(role)))return res.status(400).json({error:'요양병원과 직무를 확인해 주세요.'});
  let c;
  try{
   const target=await auth.getUser(req.params.uid);
   if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자 소속은 변경할 수 없습니다.'});
   c=await pool.connect();await c.query('BEGIN');
   await c.query("SELECT pg_advisory_xact_lock(hashtext('careflow-hospital-assignment'))");
   if(hospitalId===null&&!name){
    await c.query('UPDATE public.staff SET hospital_domain_id=NULL,hospital_name=NULL,updated_at=now() WHERE auth_subject=$1',[target.uid]);
   }else{
    let id=hospitalId,hospitalName=name;
    if(name){
     const existing=await c.query('SELECT hospital_domain_id AS id FROM public.staff WHERE hospital_name=$1 AND hospital_domain_id IS NOT NULL LIMIT 1',[name]);
     id=existing.rows[0]?.id||randomUUID();
    }else{
     const h=await c.query('SELECT hospital_name FROM public.staff WHERE hospital_domain_id=$1 AND hospital_name IS NOT NULL LIMIT 1',[id]);
     if(!h.rowCount){await c.query('ROLLBACK');return res.status(400).json({error:'등록된 요양병원을 선택해 주세요.'});}
     hospitalName=h.rows[0].hospital_name;
    }
    const updated=await c.query(`UPDATE public.staff SET auth_subject=$1,role=$2,
     hospital_domain_id=$3,hospital_name=$4,active=true,updated_at=now()
     WHERE auth_subject=$1 OR (auth_subject IS NULL AND lower(email)=$5) RETURNING id`,
     [target.uid,role,id,hospitalName,String(target.email||'').toLowerCase()]);
    if(!updated.rowCount)await c.query(`INSERT INTO public.staff(auth_subject,display_name,role,hospital_domain_id,hospital_name,email)
     VALUES($1,$2,$3,$4,$5,$6)`,[target.uid,target.displayName||target.email||target.uid,role,id,hospitalName,target.email||null]);
   }
   await c.query('COMMIT');res.json({ok:true,message:hospitalId===null&&!name?'병원 접근을 해제했습니다.':'소속 요양병원을 저장했습니다.'});
  }catch{if(c)await c.query('ROLLBACK').catch(()=>{});res.status(503).json({error:'소속 요양병원을 저장하지 못했습니다.'});}
  finally{c?.release();}
 });
 const resources={patients:'patient_code',devices:'device_code'};
 r.get('/hospital-resources/:kind',async(req,res)=>{
  if(!Object.hasOwn(resources,req.params.kind))return res.status(400).json({error:'지원하지 않는 자료입니다.'});
  try{const q=await pool.query(`SELECT id,${resources[req.params.kind]} AS label,hospital_domain_id FROM public.${req.params.kind} ORDER BY ${resources[req.params.kind]} LIMIT 500`);res.json({resources:q.rows});}
  catch{res.status(503).json({error:'자료 목록을 읽지 못했습니다.'});}
 });
 r.patch('/hospital-resources/:kind/:id',async(req,res)=>{
  if(!Object.hasOwn(resources,req.params.kind)||!/^[a-f0-9-]{36}$/i.test(req.params.id)||!validId(req.body?.hospitalId)||Object.keys(req.body).some(k=>k!=='hospitalId'))return res.status(400).json({error:'자료와 병원을 확인해 주세요.'});
  try{const q=await pool.query(`UPDATE public.${req.params.kind} SET hospital_domain_id=$2
   WHERE id=$1 AND (hospital_domain_id IS NULL OR hospital_domain_id=$2)
   AND EXISTS(SELECT 1 FROM public.staff WHERE hospital_domain_id=$2) RETURNING id`,[req.params.id,req.body.hospitalId]);
   if(!q.rowCount)return res.status(409).json({error:'이미 다른 병원 소속이거나 지정할 수 없는 자료입니다.'});res.json({ok:true});}
  catch{res.status(503).json({error:'자료 소속을 저장하지 못했습니다.'});}
 });
 return r;
}
