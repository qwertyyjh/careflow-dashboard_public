import {displayText} from '../display-text.mjs';
// Labels describe the assigned place, never the identity of a detected person.
export function placeKey(camera, room, region) { return JSON.stringify([camera || '', room, region]); }
export function patientPlace(patients, assignments, camera, room, region) {
  const id = assignments[placeKey(camera, room, region)];
  const matches = patients.filter(p => p.id === id && !p.deleted_at);
  const patient = matches.length === 1 ? matches[0] : null;
  return `${room}호 · ${patient ? `${displayText(patient.display_name).replace(/\s*환자$/, '')} 환자 자리` : '환자 미배정'} · 침대 ${region}`;
}
