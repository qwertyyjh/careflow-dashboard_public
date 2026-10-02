import {scopeValues} from './hospital-access.js';
import {hasSkeleton} from './media-variants.js';

// Per-request discovery lets the new server run before and after DB cutover.
// Never cache the old schema across a migration.
export async function hasFallEvents(pool) {
  return Boolean((await pool.query("SELECT to_regclass('public.fall_events') IS NOT NULL AS active")).rows[0]?.active);
}

async function actor(db,req) {
  const [admin,hospital]=scopeValues(req);
  const result=await db.query(`SELECT id,hospital_domain_id FROM public.staff
    WHERE auth_subject=$1 AND active AND hospital_domain_id IS NOT NULL
    AND ($2::boolean OR hospital_domain_id=$3)`,[req.identity.uid,admin,hospital]);
  return result.rows[0];
}

export function unifiedFallHandlers(pool) {
  return {
    async create(req,res) {
      let client;
      try {
        client=await (req.db||pool).connect();await client.query('BEGIN');
        await client.query('LOCK TABLE public.fall_events IN ROW EXCLUSIVE MODE');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('careflow-unified-fall-events'))");
        const staff=await actor(client,req);
        if(!staff){await client.query('ROLLBACK');return res.status(409).json({error:'로그인 계정과 담당자의 병원 소속을 먼저 연결해 주세요.'});}
        const old=await client.query('SELECT id,staff_id,hospital_domain_id FROM public.fall_events WHERE id=$1',[req.body.eventId]);
        if(old.rowCount){
          await client.query('COMMIT');
          return old.rows[0].staff_id===staff.id&&old.rows[0].hospital_domain_id===staff.hospital_domain_id
            ?res.json({ok:true,eventId:req.body.eventId,duplicate:true})
            :res.status(409).json({error:'다른 사건 번호를 사용해야 합니다.'});
        }
        const count=await client.query("SELECT count(*)::int AS n FROM public.fall_events WHERE hospital_domain_id=$1 AND created_at >= date_trunc('day',now())",[staff.hospital_domain_id]);
        if(count.rows[0].n>=200){await client.query('ROLLBACK');return res.status(429).json({error:'하루 발표용 알림 저장 한도에 도달했습니다.'});}
        const location=/^(?:room|jetson):([0-9]{1,4}):([1-6]):/.exec(req.body.sourceId);
        const method=req.body.sourceId.startsWith('jetson:')?'JETSON':'BROWSER';
        // A room/region is not proof of patient identity: patient_id stays unassigned.
        const legacy = await legacyEventColumns(client);
        await client.query(`INSERT INTO public.fall_events
          (id,staff_id,hospital_domain_id,source_id,detection_method,room,bed,detected_at,rule_version${legacy ? ',started_at' : ''})
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9${legacy ? ',$10' : ''})`,
          [req.body.eventId,staff.id,staff.hospital_domain_id,req.body.sourceId,method,location?.[1]||null,location?.[2]||null,req.body.detectedAt,req.body.ruleVersion,...(legacy ? [req.body.startedAt] : [])]);
        await client.query('COMMIT');return res.status(201).json({ok:true,eventId:req.body.eventId});
      }catch{if(client)await client.query('ROLLBACK').catch(()=>{});return res.status(503).json({error:'낙상 사건을 저장하지 못했습니다. 같은 사건으로 다시 시도하세요.'});}
      finally{await client?.release();}
    },
    async list(req,res) {
      try{
        const db=req.db||pool;
        const media=Boolean((await db.query("SELECT count(*)=2 AS ready FROM information_schema.columns WHERE table_schema='public' AND table_name='fall_events' AND column_name IN ('evidence_gif','evidence_mp4')")).rows[0]?.ready);
        const rows=await db.query(`SELECT id AS event_id,source_id,detected_at,acknowledged_at,
          ${media?'evidence_gif IS NOT NULL':'false'} AS has_gif,${media?'evidence_mp4 IS NOT NULL':'false'} AS has_mp4
          FROM public.fall_events WHERE ($1::boolean OR hospital_domain_id=$2) ORDER BY detected_at DESC LIMIT 50`,scopeValues(req));
        return res.json({events:rows.rows.map(row=>({...row,
          has_skeleton_gif:Boolean(row.has_gif)&&hasSkeleton(row.event_id,'gif'),
          has_skeleton_mp4:Boolean(row.has_mp4)&&hasSkeleton(row.event_id,'mp4')}))});
      }catch{return res.status(503).json({error:'낙상 사건을 읽지 못했습니다.'});}
    },
    async acknowledge(req,res) {
      try{
        const result=await acknowledgeEvent(req.db||pool, req.params.id, req);
        return result.rowCount?res.json({ok:true,event:result.rows[0]}):res.status(403).json({error:'이 알림을 확인할 권한이 없습니다.'});
      }catch{return res.status(503).json({error:'확인 상태를 저장하지 못했습니다.'});}
    },
  };
}

export async function unifiedDashboard(pool,req,res) {
  const values=scopeValues(req);
  const hospitals=(await pool.query(`SELECT hospital_domain_id AS id,max(COALESCE(NULLIF(hospital_name,''),hospital_domain_id)) AS name FROM public.staff WHERE hospital_domain_id IS NOT NULL AND ($1::boolean OR hospital_domain_id=$2) GROUP BY hospital_domain_id ORDER BY name`,values)).rows;
  if(req.query?.hospitalId){if(!req.access.isAdmin || !hospitals.some(h=>h.id===req.query.hospitalId))return res.status(403).json({error:'이 요양병원을 조회할 권한이 없습니다.'});values[0]=false;values[1]=req.query.hospitalId;}
  const [patients,staff,events]=await Promise.all([
    pool.query(`SELECT p.*,p.name AS display_name FROM public.patients p
      WHERE ($1::boolean OR hospital_domain_id=$2) AND deleted_at IS NULL
      ORDER BY ward,room,bed,name,id`,values),
    pool.query(`SELECT id,name,name AS display_name,role,active,hospital_domain_id,hospital_name,data_origin
      FROM public.staff WHERE ($1::boolean OR hospital_domain_id=$2) AND auth_subject IS NULL
      ORDER BY name,id`,values),
    pool.query(`SELECT id,staff_id,hospital_domain_id,patient_id,source_id,detection_method,ward,room,bed,
      detected_at,rule_version,evidence_path,fall_status,
      acknowledged_at,handled_by,processed_at,handling_note,created_at,data_origin
      FROM public.fall_events WHERE ($1::boolean OR hospital_domain_id=$2)
      ORDER BY detected_at DESC LIMIT 100`,values),
  ]);
  const alarms=events.rows.map(e=>({id:e.id,patient_id:e.patient_id,occurred_at:e.detected_at,
    notification_status:e.acknowledged_at?'ACKNOWLEDGED':'PENDING',fall_status:e.fall_status,data_origin:e.data_origin,
    acknowledged_at:e.acknowledged_at,alarm_type:'낙상 의심',message:'낙상 의심 사건을 확인해 주세요.',severity:'높음'}));
  return res.json({ok:true,source:'postgresql-careflow',schema:'hospital-scoped',access:req.access,hospitals,patients:patients.rows,staff:staff.rows,devices:[],fallEvents:events.rows,alarms});
}

export async function unifiedAlarmAck(pool,req,res) {
  const result=await acknowledgeEvent(req.db||pool, req.params.id, req);
  return result.rowCount?res.json({ok:true,alarm:result.rows[0]}):res.status(403).json({error:'이 알림을 확인할 권한이 없습니다.'});
}

export async function recordFallAction(pool,req,res) {
  const note=typeof req.body?.note==='string'?req.body.note.trim():'';
  const outcome=typeof req.body?.outcome==='string'?req.body.outcome:'';
  const patientId=typeof req.body?.patientId==='string'?req.body.patientId:'';
  const outcomes=new Set(['CONFIRMED','FALSE_ALARM','RESOLVED']);
  if(!/^[a-f0-9-]{36}$/i.test(req.params.id)||!outcomes.has(outcome)||note.length<2||note.length>1000||
    Object.keys(req.body||{}).some(key=>!['outcome','note','patientId'].includes(key)) || (patientId&&!/^[a-f0-9-]{36}$/i.test(patientId)))
    return res.status(400).json({error:'현장 확인 결과와 2~1000자의 조치 내용을 입력해 주세요.'});
  const db=await (req.db||pool).connect();
  try{
    await db.query('BEGIN');
    const staff=await actor(db,req);
    if(!staff){await db.query('ROLLBACK');return res.status(409).json({error:'활성 상태인 병원 담당자 계정이 필요합니다.'});}
    if(patientId){
      const patient=await db.query('SELECT id FROM public.patients WHERE id=$1 AND hospital_domain_id=$2 AND deleted_at IS NULL',[patientId,staff.hospital_domain_id]);
      if(!patient.rowCount){await db.query('ROLLBACK');return res.status(404).json({error:'이 병원에서 확인할 수 있는 환자가 아닙니다.'});}
    }
    const result=await db.query(`UPDATE public.fall_events SET
      fall_status=$2,handled_by=$3,processed_at=now(),handling_note=$4,
      acknowledged_at=COALESCE(acknowledged_at,now()),patient_id=COALESCE(patient_id,$6::uuid)
      WHERE id=$1 AND hospital_domain_id=$5
      AND (patient_id IS NULL OR $6::uuid IS NULL OR patient_id=$6::uuid)
      RETURNING id AS event_id,patient_id,fall_status,processed_at,handling_note`,
      [req.params.id,outcome,staff.id,note,staff.hospital_domain_id,patientId||null]);
    if(!result.rowCount){await db.query('ROLLBACK');return res.status(403).json({error:'이 사건에 조치를 기록할 권한이 없습니다.'});}
    await db.query('COMMIT');return res.json({ok:true,event:result.rows[0]});
  }catch{await db.query('ROLLBACK').catch(()=>{});return res.status(503).json({error:'현장 조치 기록을 저장하지 못했습니다.'});}
  finally{db.release();}
}

// Transitional compatibility: remove only after every database has the new schema.
async function legacyEventColumns(db) {
  const r = await db.query("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='fall_events' AND column_name='started_at') AS legacy");
  return Boolean(r.rows[0]?.legacy);
}
async function acknowledgeEvent(pool, id, req) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('LOCK TABLE public.fall_events IN ROW EXCLUSIVE MODE');
    const legacy = await legacyEventColumns(db);
    const [admin,hospital]=scopeValues(req);
    let r;
    if(legacy){
      const staff=await actor(db,req);
      if(!staff){await db.query('ROLLBACK');return {rowCount:0,rows:[]};}
      r=await db.query(`UPDATE public.fall_events SET acknowledged_at=COALESCE(acknowledged_at,now()),
        acknowledged_by=COALESCE(acknowledged_by,$2),notification_status='ACKNOWLEDGED'
        WHERE id=$1 AND hospital_domain_id=$3 RETURNING id,id AS event_id,acknowledged_at`,[id,staff.id,staff.hospital_domain_id]);
    }else{
      r=await db.query(`UPDATE public.fall_events SET acknowledged_at=COALESCE(acknowledged_at,now())
        WHERE id=$1 AND ($2::boolean OR hospital_domain_id=$3)
        RETURNING id,id AS event_id,acknowledged_at`,[id,admin,hospital]);
    }
    await db.query('COMMIT'); return r;
  } catch(e) { await db.query('ROLLBACK'); throw e; }
  finally { db.release(); }
}
