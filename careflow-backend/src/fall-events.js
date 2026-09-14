import {scopeValues} from './hospital-access.js';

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
        client=await pool.connect();await client.query('BEGIN');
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
        const count=await client.query("SELECT count(*)::int AS n FROM public.fall_events WHERE created_at >= date_trunc('day',now())");
        if(count.rows[0].n>=200){await client.query('ROLLBACK');return res.status(429).json({error:'하루 발표용 알림 저장 한도에 도달했습니다.'});}
        const location=/^(?:room|jetson):([0-9]{1,4}):([1-6]):/.exec(req.body.sourceId);
        // This endpoint analyzes pixels in the browser, even with a Jetson video source.
        // A room/region is not proof of patient identity: patient_id stays unassigned.
        await client.query(`INSERT INTO public.fall_events
          (id,staff_id,hospital_domain_id,source_id,detection_method,room,bed,started_at,detected_at,rule_version)
          VALUES($1,$2,$3,$4,'BROWSER',$5,$6,$7,$8,$9)`,
          [req.body.eventId,staff.id,staff.hospital_domain_id,req.body.sourceId,location?.[1]||null,location?.[2]||null,req.body.startedAt,req.body.detectedAt,req.body.ruleVersion]);
        await client.query('COMMIT');return res.status(201).json({ok:true,eventId:req.body.eventId});
      }catch{if(client)await client.query('ROLLBACK').catch(()=>{});return res.status(503).json({error:'낙상 사건을 저장하지 못했습니다. 같은 사건으로 다시 시도하세요.'});}
      finally{client?.release();}
    },
    async list(req,res) {
      try{
        const staff=await actor(pool,req);
        if(!staff)return res.status(409).json({error:'로그인 계정과 담당자의 병원 소속을 먼저 연결해 주세요.'});
        const rows=await pool.query(`SELECT id AS event_id,source_id,started_at,detected_at,acknowledged_at
          FROM public.fall_events WHERE staff_id=$1 AND hospital_domain_id=$2 ORDER BY detected_at DESC LIMIT 50`,[staff.id,staff.hospital_domain_id]);
        return res.json({events:rows.rows});
      }catch{return res.status(503).json({error:'낙상 사건을 읽지 못했습니다.'});}
    },
    async acknowledge(req,res) {
      try{
        const staff=await actor(pool,req);
        if(!staff)return res.status(409).json({error:'로그인 계정과 담당자의 병원 소속을 먼저 연결해 주세요.'});
        const result=await pool.query(`UPDATE public.fall_events
          SET acknowledged_at=COALESCE(acknowledged_at,now()),acknowledged_by=COALESCE(acknowledged_by,$2),notification_status='ACKNOWLEDGED'
          WHERE id=$1 AND staff_id=$2 AND hospital_domain_id=$3 RETURNING id AS event_id,acknowledged_at`,[req.params.id,staff.id,staff.hospital_domain_id]);
        return result.rowCount?res.json({ok:true,event:result.rows[0]}):res.status(403).json({error:'이 알림을 확인할 권한이 없습니다.'});
      }catch{return res.status(503).json({error:'확인 상태를 저장하지 못했습니다.'});}
    },
  };
}

export async function unifiedDashboard(pool,req,res) {
  const values=scopeValues(req);
  const [patients,staff,events]=await Promise.all([
    pool.query(`SELECT p.*,p.name AS display_name FROM public.patients p
      WHERE ($1::boolean OR hospital_domain_id=$2) AND deleted_at IS NULL
      ORDER BY COALESCE(display_order,999999),id`,values),
    pool.query(`SELECT id,name,name AS display_name,role,active,display_order,hospital_domain_id,data_origin
      FROM public.staff WHERE ($1::boolean OR hospital_domain_id=$2)
      ORDER BY COALESCE(display_order,999999),name`,values),
    pool.query(`SELECT * FROM public.fall_events WHERE ($1::boolean OR hospital_domain_id=$2)
      ORDER BY detected_at DESC LIMIT 100`,values),
  ]);
  const alarms=events.rows.map(e=>({id:e.id,patient_id:e.patient_id,occurred_at:e.detected_at,
    notification_status:e.notification_status,fall_status:e.fall_status,data_origin:e.data_origin,
    acknowledged_at:e.acknowledged_at,alarm_type:'낙상 의심',message:'낙상 의심 사건을 확인해 주세요.',severity:'높음'}));
  return res.json({ok:true,source:'postgresql-careflow',schema:'three-tables',patients:patients.rows,staff:staff.rows,devices:[],fallEvents:events.rows,alarms});
}

export async function unifiedAlarmAck(pool,req,res) {
  const staff=await actor(pool,req);
  if(!staff)return res.status(409).json({error:'로그인 계정과 담당자의 병원 소속을 먼저 연결해 주세요.'});
  const result=await pool.query(`UPDATE public.fall_events
    SET notification_status='ACKNOWLEDGED',acknowledged_at=COALESCE(acknowledged_at,now()),acknowledged_by=COALESCE(acknowledged_by,$2)
    WHERE id=$1 AND hospital_domain_id=$3 RETURNING id,acknowledged_at`,[req.params.id,staff.id,staff.hospital_domain_id]);
  return result.rowCount?res.json({ok:true,alarm:result.rows[0]}):res.status(403).json({error:'이 알림을 확인할 권한이 없습니다.'});
}
