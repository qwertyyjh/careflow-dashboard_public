import express from 'express';
import {randomUUID} from 'node:crypto';
export function createCameraPairRouter({pool,requireIdentity,auth,env=process.env}) {
 const r=express.Router();
 r.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});r.use(requireIdentity);
 r.use(async(req,res,next)=>{
  if(env.CAMERA_PAIRING_ENABLED!=='true'||!pool)return res.status(503).json({error:'스마트폰 연결 서버 활성화가 필요합니다.'});
  if(!(env.FALL_DEMO_ALLOWED_UIDS||'').split(',').map(x=>x.trim()).includes(req.identity.uid))return res.status(403).json({error:'카메라 연결 권한이 없습니다.'});
  try{const u=await auth.getUser(req.identity.uid);if(u.disabled||!u.emailVerified)return res.status(403).json({error:'계정을 확인하세요.'});const db=await pool.query('SELECT current_database() AS name');if(db.rows[0].name!=='careflow')return res.status(503).json({error:'careflow DB가 필요합니다.'});next();}catch{return res.status(503).json({error:'연결 권한을 확인하지 못했습니다.'});}
 });
 const valid=(body,type)=>body&&Object.keys(body).length===2&&body.type===type&&typeof body.sdp==='string'&&body.sdp.startsWith('v=0')&&body.sdp.length<=20000;
 r.post('/',async(req,res)=>{if(!valid(req.body,'offer'))return res.status(400).json({error:'잘못된 카메라 연결 정보입니다.'});try{const id=randomUUID();await pool.query("INSERT INTO public.camera_pair_sessions(owner_uid,id,offer,expires_at) VALUES($1,$2,$3,now()+interval '2 minutes') ON CONFLICT(owner_uid) DO UPDATE SET id=excluded.id,offer=excluded.offer,answer=NULL,expires_at=excluded.expires_at",[req.identity.uid,id,req.body.sdp]);res.json({id});}catch{res.status(503).json({error:'카메라 연결 정보를 저장하지 못했습니다.'});}});
 r.use('/:id',(req,res,next)=>{if(!/^[a-f0-9-]{36}$/i.test(req.params.id))return res.status(400).json({error:'잘못된 연결 번호입니다.'});next();});
 r.get('/:id',async(req,res)=>{try{const q=await pool.query('SELECT offer,answer FROM public.camera_pair_sessions WHERE owner_uid=$1 AND id=$2 AND expires_at>now()',[req.identity.uid,req.params.id]);return q.rowCount?res.json(q.rows[0]):res.status(404).json({error:'같은 계정의 유효한 카메라 연결이 아닙니다.'});}catch{return res.status(503).json({error:'연결 조회 실패'});}});
 r.post('/:id/answer',async(req,res)=>{if(!valid(req.body,'answer'))return res.status(400).json({error:'잘못된 응답입니다.'});try{const q=await pool.query('UPDATE public.camera_pair_sessions SET answer=$3 WHERE owner_uid=$1 AND id=$2 AND expires_at>now() AND answer IS NULL RETURNING id',[req.identity.uid,req.params.id,req.body.sdp]);return q.rowCount?res.json({ok:true}):res.status(404).json({error:'만료되었거나 다른 PC에서 연결한 카메라입니다.'});}catch{return res.status(503).json({error:'연결 응답 저장 실패'});}});
 return r;
}
