import {createHmac,timingSafeEqual} from 'node:crypto';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const deviceId=/^[A-Za-z0-9_-]{1,64}$/;
const cameraId=/^[A-Za-z0-9_-]{1,16}$/;
const hospitalId=/^[a-z0-9][a-z0-9_-]{0,49}$/;
export const JETSON_RULE_VERSION='jetson-signed-1';
export const JETSON_EVENT_MAX_AGE_MS=24*60*60*1000;
const fail=(status,message)=>Object.assign(new Error(message),{status});
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);

export function readJetsonRegistrations(env=process.env) {
  let registrations;
  try{registrations=JSON.parse(env.CAREFLOW_JETSON_REGISTRATIONS||'{}');}catch{throw fail(503,'젯슨 등록 설정을 확인해 주세요.');}
  if(!record(registrations)||Object.keys(registrations).length>100)throw fail(503,'젯슨 등록 설정을 확인해 주세요.');
  for(const [id,r] of Object.entries(registrations)) {
    if(!deviceId.test(id)||!record(r)||typeof r.secret!=='string'||Buffer.byteLength(r.secret)<32||Buffer.byteLength(r.secret)>256||typeof r.hospitalId!=='string'||!hospitalId.test(r.hospitalId)||!Array.isArray(r.cameraIds)||!r.cameraIds.length||r.cameraIds.length>3||new Set(r.cameraIds).size!==r.cameraIds.length||r.cameraIds.some(c=>typeof c!=='string'||!cameraId.test(c)))throw fail(503,'젯슨 등록 설정을 확인해 주세요.');
  }
  return registrations;
}

export function canonicalJetsonEvent(body) {
  const j=body.jetson;
  return JSON.stringify([1,j.deviceId,j.cameraId,body.eventId,j.roomId,j.regionId,j.at,j.configVersion]);
}

export function verifyJetsonEvent(body,registrations,now=Date.now()) {
  const j=body?.jetson;
  if(!record(body)||!record(j)||typeof body.eventId!=='string'||!uuid.test(body.eventId)||typeof j.deviceId!=='string'||!deviceId.test(j.deviceId)||typeof j.cameraId!=='string'||!cameraId.test(j.cameraId)||typeof j.roomId!=='string'||!/^\d{1,4}$/.test(j.roomId)||typeof j.regionId!=='string'||!/^[1-6]$/.test(j.regionId)||!Number.isSafeInteger(j.at)||j.at<0||!Number.isSafeInteger(j.configVersion)||j.configVersion<1||typeof j.signature!=='string'||!/^[a-f0-9]{64}$/.test(j.signature))throw fail(400,'젯슨 서명이 포함된 사건 형식이 필요합니다.');
  if(j.at<now-JETSON_EVENT_MAX_AGE_MS||j.at>now+60_000)throw fail(400,'젯슨 사건 시각이 허용 범위를 벗어났습니다. 장치 시간을 확인해 주세요.');
  if(body.sourceId!==`jetson:${j.roomId}:${j.regionId}:${j.cameraId}:${body.eventId}`||body.sourceId.length>80||typeof body.detectedAt!=='string'||Date.parse(body.detectedAt)!==j.at||(body.startedAt!==undefined&&(typeof body.startedAt!=='string'||Date.parse(body.startedAt)!==j.at-3000))||(body.eventType!==undefined&&body.eventType!=='fall_suspected')||typeof body.ruleVersion!=='string'||!body.ruleVersion.length||body.ruleVersion.length>80)throw fail(400,'사건 내용과 젯슨 서명 정보가 일치하지 않습니다.');
  const r=Object.hasOwn(registrations,j.deviceId)?registrations[j.deviceId]:null;
  if(!r||!r.cameraIds.includes(j.cameraId))throw fail(403,'등록된 젯슨 카메라의 사건만 저장할 수 있습니다.');
  const expected=createHmac('sha256',r.secret).update(canonicalJetsonEvent(body),'utf8').digest();
  if(!timingSafeEqual(expected,Buffer.from(j.signature,'hex')))throw fail(403,'젯슨 사건 서명을 확인하지 못했습니다.');
  return {eventId:body.eventId,hospitalId:r.hospitalId,sourceId:body.sourceId,room:j.roomId,bed:j.regionId,detectedAt:new Date(j.at).toISOString(),ruleVersion:JETSON_RULE_VERSION};
}

// Mount only behind verified Firebase identity and createHospitalAccess middleware.
export function createJetsonEventHandler(pool,{env=process.env,now=Date.now}={}) {
  return async (req,res)=>{
    let client;
    try {
      if(!req.access||(!req.access.isAdmin&&!req.access.hospitalId))throw fail(403,'로그인 및 요양병원 소속 확인이 필요합니다.');
      const event=verifyJetsonEvent(req.body,readJetsonRegistrations(env),now());
      if(req.access.isAdmin!==true&&req.access.hospitalId!==event.hospitalId)throw fail(403,'다른 요양병원의 젯슨 사건을 저장할 수 없습니다.');
      client=await(req.db||pool).connect();await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('careflow-unified-fall-events'))");
      const old=await client.query('SELECT id,hospital_domain_id,source_id,detection_method,detected_at FROM public.fall_events WHERE id=$1',[event.eventId]);
      if(old.rowCount) {
        const row=old.rows[0];
        if(row.hospital_domain_id!==event.hospitalId||row.source_id!==event.sourceId||row.detection_method!=='JETSON'||new Date(row.detected_at).getTime()!==Date.parse(event.detectedAt))throw fail(409,'같은 번호의 다른 사건이 이미 저장되어 있습니다.');
        await client.query('COMMIT');return res.json({ok:true,eventId:event.eventId,duplicate:true});
      }
      const count=await client.query("SELECT count(*)::int AS n FROM public.fall_events WHERE hospital_domain_id=$1 AND created_at >= date_trunc('day',now())",[event.hospitalId]);
      if(count.rows[0]?.n>=200)throw fail(429,'하루 발표용 알림 저장 한도에 도달했습니다.');
      await client.query(`INSERT INTO public.fall_events
        (id,hospital_domain_id,staff_id,source_id,detection_method,room,bed,detected_at,rule_version)
        VALUES($1,$2,$3,$4,'JETSON',$5,$6,$7,$8)`,[event.eventId,event.hospitalId,req.access.isAdmin?null:req.access.staffId||null,event.sourceId,event.room,event.bed,event.detectedAt,event.ruleVersion]);
      await client.query('COMMIT');return res.status(201).json({ok:true,eventId:event.eventId});
    }catch(error){
      if(client)await client.query('ROLLBACK').catch(()=>{});
      const status=Number.isInteger(error?.status)?error.status:503;
      return res.status(status).json({error:status===503?'젯슨 등록 설정 또는 DB 연결을 확인해 주세요. 같은 사건으로 다시 시도하세요.':error.message});
    }finally{await client?.release();}
  };
}
