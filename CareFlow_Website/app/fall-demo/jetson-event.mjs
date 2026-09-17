import {ROOM_RULE_VERSION} from './room-rules.mjs';

export function jetsonEventPayload(event) {
  const detectedAt=new Date(event.at);
  return {
    eventId:event.id,
    ...(event.jetson?{jetson:event.jetson}:{}),
    sourceId:`jetson:${event.roomId}:${event.regionId}:${event.cameraId?event.cameraId+":" : ""}${event.id}`,
    // The signed-event backend validates a fixed 3-second observation window.
    // Keep this invariant even when the UI labels the policy as immediate.
    startedAt:new Date(event.at-3000).toISOString(),
    detectedAt:detectedAt.toISOString(),
    eventType:'fall_suspected',
    ruleVersion:ROOM_RULE_VERSION,
  };
}

export function koreanEventTime(value) {
  return new Date(value).toLocaleString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
}
