import {advance,classifyPose,initialState,inside,validRegion} from './rules.mjs';
export const ROOM_RULE_VERSION='room-demo-1';
export const ROOM_COUNTS=[1,2,4,6];
export function roomLayout(count=1,view='ceiling') {
  if(!ROOM_COUNTS.includes(count))throw new Error('1·2·4·6인실만 선택할 수 있습니다.');
  const cols=count===1?1:count===6?3:2,rows=Math.ceil(count/cols);
  return Array.from({length:count},(_,i)=>{
    const zone={x:(i%cols)/cols,y:Math.floor(i/cols)/rows,w:1/cols,h:1/rows};
    const bed=view==='ceiling'?[[.12,.23],[.68,.23],[.68,.66],[.12,.66]]:[[.08,.28],[.92,.28],[.92,.60],[.08,.60]];
    return {id:String(i+1),zone,bed:bed.map(([x,y])=>({x,y}))};
  });
}
export function validRoom(regions) {
  return Array.isArray(regions)&&ROOM_COUNTS.includes(regions.length)&&new Set(regions.map(r=>r.id)).size===regions.length&&regions.every(r=>{
    const z=r.zone;
    return /^[1-6]$/.test(r.id)&&z&&[z.x,z.y,z.w,z.h].every(Number.isFinite)&&z.x>=0&&z.y>=0&&z.w>=.1&&z.h>=.1&&z.x+z.w<=1.000001&&z.y+z.h<=1.000001&&validRegion(r.bed);
  })&&regions.every((a,i)=>regions.slice(i+1).every(b=>JSON.stringify(globalBed(a))!==JSON.stringify(globalBed(b))));
}
export function globalBed(r){return r.bed.map(p=>({x:r.zone.x+p.x*r.zone.w,y:r.zone.y+p.y*r.zone.h}));}
function distance(p,poly){if(inside(p,poly))return 0;return Math.min(...poly.map((a,i)=>{const b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}));}
// Assign to the nearest unambiguous bed. Never assign one person
// to every bed, or silently identify a tracked body as a named patient.
export function observeRoom(poses,regions,width,height) {
  if(!validRoom(regions)||!width||!height)return [];
  const owners=new Map();
  for(const p of poses){const hips=p.keypoints.filter(k=>/^(left|right)_hip$/.test(k.name||'')&&k.score>=.35);if(!hips.length)continue;const center={x:hips.reduce((s,k)=>s+k.x,0)/hips.length/width,y:hips.reduce((s,k)=>s+k.y,0)/hips.length/height};const distances=regions.map(r=>({id:r.id,d:distance(center,globalBed(r))})).sort((a,b)=>a.d-b.d);if(distances.length===1||distances[1].d-distances[0].d>.015)owners.set(p,distances[0].id);}
  return regions.map(r=>{
    const occupants=poses.filter(p=>owners.get(p)===r.id);
    if(occupants.length!==1)return {id:r.id,observation:'unknown',track:null};
    const p=occupants[0];
    let observation=classifyPose(p.keypoints,globalBed(r),width,height);
    // A person supported by ANOTHER bed must not trigger a floor alert.
    if(observation==='lying'&&regions.some(other=>other.id!==r.id&&p.keypoints.some(k=>k.score>=.35&&inside({x:(k.x/width-other.zone.x)/other.zone.w,y:(k.y/height-other.zone.y)/other.zone.h},other.bed))))observation='unknown';
    return {id:r.id,observation,track:p.id??null};
  });
}
export function advanceRoom(previous,observations,now) {
  const state={},results=[];
  for(const o of observations){
    let old=previous[o.id]||{...initialState(),track:null};
    // Identity changes break the 3-second evidence, but do not rearm an incident.
    if(o.track!==old.track)old={...old,since:null,recovery:null};
    const r=advance(old,o.observation,now);
    state[o.id]={...r.state,track:o.track};results.push({...o,fire:r.fire,elapsed:r.elapsed});
  }
  return {state,results};
}
export function areaFromSource(source) {
  const m=/^(?:room|jetson|virtualroom):([0-9]{1,4}):([1-6]):/.exec(source||'');
  return m?`${m[1]}호 ${m[2]}구역`:'1구역';
}
