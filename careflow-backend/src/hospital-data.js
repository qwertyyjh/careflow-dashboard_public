import {scopeValues} from './hospital-access.js';
import {hasFallEvents,unifiedDashboard,unifiedAlarmAck,recordFallAction} from './fall-events.js';

export function hospitalDashboard(pool) {
  return async(req,res)=>{
    try {
      if(await hasFallEvents(pool))return await unifiedDashboard(req.db,req,res);
      const values=scopeValues(req);
      const [patients,staff,devices,fallEvents,alarms]=await Promise.all([
        pool.query('SELECT * FROM public.patients WHERE ($1::boolean OR hospital_domain_id=$2) ORDER BY COALESCE(display_order,999999),id',values),
        pool.query('SELECT id,display_name,role,active,display_order,hospital_domain_id FROM public.staff WHERE ($1::boolean OR hospital_domain_id=$2) ORDER BY COALESCE(display_order,999999),display_name',values),
        pool.query('SELECT * FROM public.devices WHERE ($1::boolean OR hospital_domain_id=$2) ORDER BY device_code',values),
        pool.query(`SELECT e.* FROM public.fall_detection_events e
          WHERE $1::boolean OR (e.hospital_domain_id=$2
          AND EXISTS(SELECT 1 FROM public.patients p WHERE p.id=e.patient_id AND p.hospital_domain_id=$2)
          AND EXISTS(SELECT 1 FROM public.devices d WHERE d.id=e.device_id AND d.hospital_domain_id=$2))
          ORDER BY detected_at DESC LIMIT 100`,values),
        pool.query(`SELECT e.id,e.patient_id,e.detected_at AS occurred_at,
          e.notification_status,e.fall_status,e.data_origin,
          e.acknowledged_at,
          '낙상 의심'::text AS alarm_type,'낙상 의심 사건을 확인해 주세요.'::text AS message,
          '높음'::text AS severity FROM public.fall_detection_events e
          WHERE $1::boolean OR (e.hospital_domain_id=$2
          AND EXISTS(SELECT 1 FROM public.patients p WHERE p.id=e.patient_id AND p.hospital_domain_id=$2)
          AND EXISTS(SELECT 1 FROM public.devices d WHERE d.id=e.device_id AND d.hospital_domain_id=$2))
          ORDER BY e.detected_at DESC LIMIT 100`,values),
      ]);
      res.json({ok:true,source:'postgresql-careflow',patients:patients.rows,staff:staff.rows,devices:devices.rows,fallEvents:fallEvents.rows,alarms:alarms.rows});
    }catch{res.status(503).json({ok:false,error:'병원 자료를 읽지 못했습니다.'});}
  };
}

export function hospitalAlarmAck(pool) {
  return async(req,res)=>{
    if(!/^[a-f0-9-]{36}$/i.test(req.params.id) || Object.keys(req.body || {}).length) return res.status(400).json({error:'올바른 알림 번호가 필요합니다.'});
    try {
      if(await hasFallEvents(pool))return await unifiedAlarmAck(req.db,req,res);
      const [admin,hospital]=scopeValues(req);
      const result=await pool.query(`UPDATE public.fall_detection_events e
        SET notification_status='ACKNOWLEDGED',
            acknowledged_at=COALESCE(acknowledged_at,now()),acknowledged_by=COALESCE(acknowledged_by,$4::text)
        WHERE e.id=$1 AND ($2::boolean OR (e.hospital_domain_id=$3
          AND EXISTS(SELECT 1 FROM public.patients p WHERE p.id=e.patient_id AND p.hospital_domain_id=$3)
          AND EXISTS(SELECT 1 FROM public.devices d WHERE d.id=e.device_id AND d.hospital_domain_id=$3)))
        RETURNING e.id,e.acknowledged_at`,[req.params.id,admin,hospital,req.identity.uid]);
      if(!result.rowCount)return res.status(403).json({error:'이 알림을 확인할 권한이 없습니다.'});
      res.json({ok:true,alarm:result.rows[0]});
    }catch{res.status(503).json({ok:false,error:'알림 확인을 저장하지 못했습니다.'});}
  };
}

export function hospitalFallAction(pool) {
  return async(req,res)=>hasFallEvents(pool)
    .then(active=>active?recordFallAction(pool,req,res):res.status(409).json({error:'현장 조치 기록을 지원하는 DB 전환이 필요합니다.'}))
    .catch(()=>res.status(503).json({error:'현장 조치 기록 상태를 확인하지 못했습니다.'}));
}
