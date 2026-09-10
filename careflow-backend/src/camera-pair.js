import express from 'express';
import {randomUUID} from 'node:crypto';
import {scopeValues} from './hospital-access.js';
export function createCameraPairRouter({pool,requireIdentity,auth,env=process.env}) {
 const r=express.Router();
 r.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});r.use(requireIdentity);
 r.use(async(req,res,next)=>{
  if(env.CAMERA_PAIRING_ENABLED!=='true'||!pool)return res.status(503).json({error:'카메라 연결 서버 준비가 필요합니다.'});
  if(!(env.FALL_DEMO_ALLOWED_UIDS||'').split(',').map(x=>x.trim()).includes(req.identity.uid))return res.status(403).json({error:'카메라 연결 권한이 없습니다.'});
  try{const u=await auth.getUser(req.identity.uid);if(u.disabled||!u.emailVerified)return res.status(403).json({error:'계정을 확인하세요.'});scopeValues(req);const db=await pool.query('SELECT current_database() AS name');if(db.rows[0]?.name!=='careflow')return res.status(503).json({error:'careflow DB가 필요합니다.'});next();}
  catch{return res.status(503).json({error:'연결 권한을 확인하지 못했습니다.'});}
 });
 const valid=(b,t)=>b&&Object.keys(b).length===2&&b.type===t&&typeof b.sdp==='string'&&b.sdp.startsWith('v=0')&&b.sdp.length<=20000;
 r.post('/',async(req,res)=>{
  if(!valid(req.body,'offer'))return res.status(400).json({error:'잘못된 연결 정보입니다.'});
  try{const id=randomUUID();const camera={id,offer:req.body.sdp,answer:null,expires_at:new Date(Date.now()+120000).toISOString()};
   await pool.query(`INSERT INTO public.jetson_pair_codes(owner_uid,state,hospital_domain_id)
    VALUES($1,jsonb_build_object('camera',$2::jsonb),$3)
    ON CONFLICT(owner_uid) DO UPDATE SET state=CASE
     WHEN public.jetson_pair_codes.hospital_domain_id IS NOT DISTINCT FROM EXCLUDED.hospital_domain_id
     THEN public.jetson_pair_codes.state || EXCLUDED.state ELSE EXCLUDED.state END,
     hospital_domain_id=EXCLUDED.hospital_domain_id`,[req.identity.uid,JSON.stringify(camera),scopeValues(req)[1]]);
   res.json({id});}catch{res.status(503).json({error:'연결 정보를 저장하지 못했습니다.'});}
 });
 r.use('/:id',(req,res,next)=>{if(!/^[a-f0-9-]{36}$/i.test(req.params.id))return res.status(400).json({error:'잘못된 연결 번호입니다.'});next();});
 r.get('/:id',async(req,res)=>{
  try{const q=await pool.query(`SELECT state->'camera'->>'offer' AS offer,state->'camera'->>'answer' AS answer
   FROM public.jetson_pair_codes WHERE owner_uid=$1 AND state->'camera'->>'id'=$2
   AND (state->'camera'->>'expires_at')::timestamptz>now()
   AND ($3::boolean OR hospital_domain_id=$4)`,[req.identity.uid,req.params.id,...scopeValues(req)]);
   return q.rowCount?res.json(q.rows[0]):res.status(403).json({error:'사용할 수 없는 연결입니다.'});}
  catch{res.status(503).json({error:'연결 조회 실패'});}
 });
 r.post('/:id/answer',async(req,res)=>{
  if(!valid(req.body,'answer'))return res.status(400).json({error:'잘못된 응답입니다.'});
  try{const q=await pool.query(`UPDATE public.jetson_pair_codes
   SET state=jsonb_set(state,'{camera,answer}',to_jsonb($3::text))
   WHERE owner_uid=$1 AND state->'camera'->>'id'=$2
   AND (state->'camera'->>'expires_at')::timestamptz>now()
   AND state->'camera'->>'answer' IS NULL AND ($4::boolean OR hospital_domain_id=$5)
   RETURNING owner_uid`,[req.identity.uid,req.params.id,req.body.sdp,...scopeValues(req)]);
   return q.rowCount?res.json({ok:true}):res.status(403).json({error:'사용할 수 없는 연결입니다.'});}
  catch{res.status(503).json({error:'연결 응답 저장 실패'});}
 });
 return r;
}
