import express from 'express';
import {pairingTransition} from './jetson-pair-state.js';

export function postgresPairStore(pool) {
  return async (uid,action,body,access) => {
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('careflow-jetson-code'),hashtext($1))",[uid]);
      const clock=await client.query('SELECT extract(epoch from clock_timestamp()) * 1000 AS now');
      if (!access || (!access.isAdmin && !access.hospitalId)) throw Error('Hospital access required');
      const current=await client.query('SELECT state,hospital_domain_id FROM public.jetson_pair_codes WHERE owner_uid=$1 FOR UPDATE',[uid]);
      const sameHospital=!current.rowCount || access.isAdmin || current.rows[0].hospital_domain_id===access.hospitalId;
      if(!sameHospital && action!=='create'){await client.query('ROLLBACK');return {status:403,body:{error:'다른 병원의 연결은 사용할 수 없습니다.'}};}
      const result=pairingTransition(sameHospital?current.rows[0]?.state:undefined,action,body,Number(clock.rows[0].now));
      // Failed guesses MUST commit too; otherwise retries erase the attempt limit.
      await client.query('INSERT INTO public.jetson_pair_codes(owner_uid,state,hospital_domain_id) VALUES($1,$2::jsonb,$3) ON CONFLICT(owner_uid) DO UPDATE SET state=excluded.state,hospital_domain_id=excluded.hospital_domain_id',[uid,JSON.stringify(result.state),access.hospitalId]);
      await client.query('COMMIT');return result;
    } catch(error) {await client.query('ROLLBACK').catch(()=>{});throw error;}
    finally {client.release();}
  };
}

export function createJetsonPairRouter({pool,auth,env=process.env,store=postgresPairStore(pool)}) {
  const router=express.Router();
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
  router.use(express.json({limit:'24kb'}));
  router.use(async(req,res,next)=>{
    if(env.CAMERA_PAIRING_ENABLED!=='true'||!pool)return res.status(503).json({error:'Jetson 연결 서버 준비가 필요합니다.'});
    try {
      const header=req.get('authorization')||'';
      if(!header.startsWith('Bearer '))return res.status(401).json({error:'로그인이 필요합니다.'});
      const identity=await auth.verifyIdToken(header.slice(7),true);
      if(!(env.FALL_DEMO_ALLOWED_UIDS||'').split(',').map(s=>s.trim()).includes(identity.uid))return res.status(403).json({error:'카메라 연결 권한이 없습니다.'});
      const user=await auth.getUser(identity.uid);
      if(user.disabled||!user.emailVerified)return res.status(403).json({error:'인증된 사용 가능한 계정으로 로그인하세요.'});
      req.identity=identity;
    } catch {return res.status(401).json({error:'로그인 상태를 다시 확인하세요.'});}
    try {const db=await pool.query('SELECT current_database() AS name');if(db.rows[0]?.name!=='careflow')throw Error();}
    catch{return res.status(503).json({error:'허용된 careflow DB 연결이 필요합니다.'});}
    next();
  });
  for(const action of ['create','claim','answer','poll','cancel','complete'])router.post(`/${action}`,async(req,res)=>{
    try {const result=await store(req.identity.uid,action,req.body,req.access);return res.status(result.status).json(result.body);}
    catch{return res.status(503).json({error:'8자리 연결 서버 준비 또는 DB 연결을 확인하세요. URL 방식으로 우회하지 않습니다.'});}
  });
  return router;
}
