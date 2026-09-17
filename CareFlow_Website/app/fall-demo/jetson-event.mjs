import {ROOM_RULE_VERSION} from './room-rules.mjs';

export function jetsonEventPayload(event) {
  const detectedAt=new Date(event.at);
  return {
    eventId:event.id,
    ...(event.jetson?{jetson:event.jetson}:{}),
    sourceId:`jetson:${event.roomId}:${event.regionId}:${event.cameraId?event.cameraId+":" : ""}${event.id}`,
    startedAt:new Date(event.at-(event.detectionPolicy==='bed-exterior-posture-immediate'?0:3000)).toISOString(),
    detectedAt:detectedAt.toISOString(),
    eventType:'fall_suspected',
    ruleVersion:ROOM_RULE_VERSION,
  };
}

export function koreanEventTime(value) {
  return new Date(value).toLocaleString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
}
