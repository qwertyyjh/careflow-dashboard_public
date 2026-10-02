import express from 'express';
import {scopeValues} from './hospital-access.js';
import {hasFallEvents,unifiedFallHandlers} from './fall-events.js';
import {createJetsonEventHandler} from './jetson-events.js';
import {skeletonMedia} from './media-variants.js';
export const EVENT_KEYS=['eventId','sourceId','startedAt','detectedAt','eventType','ruleVersion'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEDIA={gif:{column:'evidence_gif',type:'image/gif',limit:3*1024*1024},mp4:{column:'evidence_mp4',type:'video/mp4',limit:5*1024*1024}};
export function validEvent(b, now=Date.now()) {
  if(!b||Array.isArray(b)||Object.keys(b).length!==EVENT_KEYS.length||Object.keys(b).some(k=>!EVENT_KEYS.includes(k)))return false;
  const start=Date.parse(b.startedAt),end=Date.parse(b.detectedAt);
  return uuid.test(b.eventId)&&typeof b.sourceId==='string'&&/^[a-zA-Z0-9:_-]{1,80}$/.test(b.sourceId)&&b.eventType==='fall_suspected'&&['bed-demo-1','room-demo-1'].includes(b.ruleVersion)&&(b.ruleVersion!=='room-demo-1'||/^(?:room:[0-9]{1,4}:[1-6]:|jetson:[0-9]{1,4}:[1-6]:(?:[A-Za-z0-9_-]{1,16}:)?)[0-9a-f-]{36}$/.test(b.sourceId))&&Number.isFinite(start)&&Number.isFinite(end)&&end-start>=3000&&end-start<=60000&&end<=now+30000&&end>=now-86400000;
}
export function createFallRouter({pool,requireIdentity,auth,env=process.env}) {
  const unified=unifiedFallHandlers(pool);
  const jetsonCreate=createJetsonEventHandler(pool,{env});
  const router=express.Router();
 router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
  router.use(express.json({limit:'2kb'}),requireIdentity);
  router.use(async(req,res,next)=>{
    if(env.FALL_DEMO_ENABLED!=='true')return res.status(503).json({error:'낙상 알림 서버는 아직 활성화되지 않았습니다. 로컬 시험만 가능합니다.'});
    if(!pool)return res.status(503).json({error:'careflow DB 연결이 필요합니다.'});
    const allowed=new Set((env.FALL_DEMO_ALLOWED_UIDS||'').split(',').map(x=>x.trim()).filter(Boolean));

    try {
      const user=await auth.getUser(req.identity.uid);
      if(user.disabled||!user.emailVerified)return res.status(403).json({error:'사용 가능한 인증 계정이 필요합니다.'});
      const db=await pool.query('SELECT current_database() AS name');
      if(db.rows[0]?.name!=='careflow')return res.status(503).json({error:'허용된 careflow DB가 아닙니다.'});
      req.threeTableSchema=await hasFallEvents(pool);
      if(!req.threeTableSchema&&!allowed.has(req.identity.uid))return res.status(403).json({error:'발표용 낙상 알림 사용 권한이 없습니다.'});
      next();
    }catch{return res.status(503).json({error:'계정 또는 careflow DB 확인에 실패했습니다.'});}
  });
  router.get('/status',async(_req,res)=>{
    try{
      await pool.query(_req.threeTableSchema?'SELECT id FROM public.fall_events LIMIT 0':'SELECT event_id FROM public.browser_fall_alerts LIMIT 0');
      const media=_req.threeTableSchema&&(await pool.query("SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema='public' AND table_name='fall_events' AND column_name IN ('evidence_gif','evidence_mp4')")).rows[0]?.ready;
      return res.json({enabled:true,storage:'postgresql-careflow',videoUpload:Boolean(media)});
    }
    catch{return res.status(503).json({error:'발표용 알림 테이블 준비가 필요합니다.'});}
  });
  router.post('/events',async(req,res)=>{
    if(req.threeTableSchema)return req.body?.jetson?jetsonCreate(req,res):validEvent(req.body)?unified.create(req,res):res.status(400).json({error:'올바른 낙상 의심 사건 정보가 필요합니다.'});
    if(!validEvent(req.body))return res.status(400).json({error:'올바른 낙상 의심 사건 정보가 필요합니다. 영상은 전송할 수 없습니다.'});
    let client;
    try{
      client=await pool.connect();await client.query('BEGIN');
      // Serializes retry and daily-limit checks across Cloud Run instances.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('careflow-browser-demo-events'))");
      const [admin,hospital]=scopeValues(req);
      const old=await client.query('SELECT event_id,owner_uid,hospital_domain_id FROM public.browser_fall_alerts WHERE event_id=$1',[req.body.eventId]);
      if(old.rowCount){await client.query('COMMIT');return old.rows[0].owner_uid===req.identity.uid&&(admin || old.rows[0].hospital_domain_id===hospital)?res.json({ok:true,eventId:req.body.eventId,duplicate:true}):res.status(409).json({error:'다른 사건 번호를 사용해야 합니다.'});}
      const count=await client.query("SELECT count(*)::int AS n FROM public.browser_fall_alerts WHERE created_at >= date_trunc('day',now())");
      if(count.rows[0].n>=200){await client.query('ROLLBACK');return res.status(429).json({error:'하루 발표용 알림 저장 한도에 도달했습니다.'});}
      await client.query('INSERT INTO public.browser_fall_alerts(event_id,owner_uid,source_id,started_at,detected_at,rule_version,hospital_domain_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[req.body.eventId,req.identity.uid,req.body.sourceId,req.body.startedAt,req.body.detectedAt,req.body.ruleVersion,hospital]);
      await client.query('COMMIT');return res.status(201).json({ok:true,eventId:req.body.eventId});
    }catch{if(client)await client.query('ROLLBACK').catch(()=>{});return res.status(503).json({error:'careflow DB에 저장하지 못했습니다. 같은 사건으로 다시 시도하세요.'});}
    finally{client?.release();}
  });
  router.get('/events',async(req,res)=>{
    if(req.threeTableSchema)return unified.list(req,res);
    try{const rows=await pool.query('SELECT event_id,source_id,started_at,detected_at,acknowledged_at FROM public.browser_fall_alerts WHERE owner_uid=$1 AND ($2::boolean OR hospital_domain_id=$3) ORDER BY detected_at DESC LIMIT 50',[req.identity.uid,...scopeValues(req)]);res.json({events:rows.rows});}
    catch{res.status(503).json({error:'알림 기록을 읽지 못했습니다.'});}
  });
  router.put('/events/:id/media/:format',express.raw({type:'application/octet-stream',limit:'5mb'}),async(req,res)=>{
    if(req.query.variant!==undefined)return res.status(400).json({error:'파생 영상은 업로드로 덮어쓸 수 없습니다.'});
    const media=MEDIA[req.params.format];
    if(!req.threeTableSchema||!media)return res.status(404).json({error:'지원하지 않는 낙상 미디어입니다.'});
    const signature=Buffer.isBuffer(req.body)?req.body.subarray(0,12):Buffer.alloc(0);
    const validBytes=req.params.format==='gif'?/^GIF8[79]a$/.test(signature.toString('ascii',0,6)):signature.toString('ascii',4,8)==='ftyp';
    if(!uuid.test(req.params.id)||req.headers['x-media-type']!==media.type||!Buffer.isBuffer(req.body)||!req.body.length||req.body.length>media.limit||!validBytes)
      return res.status(400).json({error:'미디어 형식 또는 크기가 올바르지 않습니다.'});
    try{
      const schema=await pool.query("SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema='public' AND table_name='fall_events' AND column_name IN ('evidence_gif','evidence_mp4')");
      if(!schema.rows[0]?.ready)return res.status(503).json({error:'Cloud SQL 미디어 열 마이그레이션이 필요합니다.'});
      const [admin,hospital]=scopeValues(req);
      const saved=await pool.query(`UPDATE public.fall_events SET ${media.column}=$1
        WHERE id=$2 AND ($3::boolean OR hospital_domain_id=$4) RETURNING id`,[req.body,req.params.id,admin,hospital]);
      return saved.rowCount?res.json({ok:true}):res.status(404).json({error:'접근 가능한 낙상 사건을 찾을 수 없습니다.'});
    }catch{return res.status(503).json({error:'미디어 저장에 실패했습니다.'});}
  });
  router.get('/events/:id/media/:format',async(req,res)=>{
    const media=MEDIA[req.params.format];
    if(!req.threeTableSchema||!media||!uuid.test(req.params.id))return res.status(404).end();
    if(req.query.variant!==undefined&&req.query.variant!=='skeleton')return res.status(400).end();
    try{
      const schema=await pool.query("SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema='public' AND table_name='fall_events' AND column_name IN ('evidence_gif','evidence_mp4')");
      if(!schema.rows[0]?.ready)return res.status(503).json({error:'Cloud SQL 미디어 열 마이그레이션이 필요합니다.'});
      const [admin,hospital]=scopeValues(req);
      const result=await pool.query(`SELECT ${media.column} AS media FROM public.fall_events
        WHERE id=$1 AND ($2::boolean OR hospital_domain_id=$3)`,[req.params.id,admin,hospital]);
      if(!result.rowCount||!result.rows[0].media)return res.status(404).end();
      const bytes=req.query.variant==='skeleton'
        ?await skeletonMedia(req.params.id,req.params.format,result.rows[0].media):result.rows[0].media;
      if(!bytes)return res.status(404).end();
      res.type(media.type).set('X-Content-Type-Options','nosniff').set('Content-Length',String(bytes.length)).send(bytes);
    }catch{return res.status(503).json({error:'미디어를 읽지 못했습니다.'});}
  });
  router.post('/events/:id/acknowledge',async(req,res)=>{
    if(Object.keys(req.body||{}).length||!uuid.test(req.params.id))return res.status(400).json({error:'잘못된 사건 번호입니다.'});
    if(req.threeTableSchema)return unified.acknowledge(req,res);
    try{const result=await pool.query('UPDATE public.browser_fall_alerts SET acknowledged_at=COALESCE(acknowledged_at,now()),acknowledged_by=COALESCE(acknowledged_by,$2) WHERE event_id=$1 AND owner_uid=$2 AND ($3::boolean OR hospital_domain_id=$4) RETURNING event_id,acknowledged_at',[req.params.id,req.identity.uid,...scopeValues(req)]);return result.rowCount?res.json({ok:true,event:result.rows[0]}):res.status(403).json({error:'이 알림을 확인할 권한이 없습니다.'});}
    catch{return res.status(503).json({error:'확인 상태를 저장하지 못했습니다.'});}
  });
  return router;
}
