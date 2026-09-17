// Browser-only geometry and temporal rules. Coordinates are normalized [0, 1].
export const RULE_VERSION = 'bed-demo-1';
export const HOLD_MS = 3000;
export const MAX_GAP_MS = 750;
export const RECOVERY_MS = 3000;
export function validRegion(points) {
  if (!Array.isArray(points) || points.length !== 4 || points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) return false;
  const crosses = points.map((a, i) => { const b=points[(i+1)%4], c=points[(i+2)%4]; return (b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x); });
  const area=Math.abs(points.reduce((s,a,i)=>{const b=points[(i+1)%4]; return s+a.x*b.y-b.x*a.y;},0))/2;
  return area>=0.01 && (crosses.every(c=>c>0.0001)||crosses.every(c=>c< -0.0001));
}
export function inside(p, polygon) {
  let yes=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i],b=polygon[j];
    if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) yes=!yes;
  }
  return yes;
}
function edgeDistance(p, poly) {
  return Math.min(...poly.map((a,i)=> { const b=poly[(i+1)%poly.length], dx=b.x-a.x,dy=b.y-a.y; const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy))); return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy); }));
}
export function classifyPose(keypoints, region, width, height) {
  if(!validRegion(region)||!width||!height) return 'unknown';
  const get=name=>keypoints.find(p=>p.name===name && p.score>=0.35 && Number.isFinite(p.x)&&Number.isFinite(p.y));
  // Require a visible complete body side, including knees: do not infer lying
  // from a shoulder/hip pair alone or from missing/occluded joints.
  const sides=['left','right'].map(side=>['shoulder','hip','knee','ankle'].map(j=>get(`${side}_${j}`))).filter(s=>s.every(Boolean));
  if(!sides.length) return 'unknown';
  const results=sides.map(([s,h,k,a])=>{
    const pts=[s,h,k,a].map(p=>({x:p.x/width,y:p.y/height}));
    if(pts.some(p=>p.x<0||p.x>1||p.y<0||p.y>1)) return 'unknown';
    const flags=pts.map(p=>inside(p,region));
    const torso=Math.hypot(s.x-h.x,s.y-h.y), leg=Math.hypot(h.x-a.x,h.y-a.y);
    if(torso<height*0.05||leg<height*0.08) return 'unknown';
    const straight=Math.hypot(h.x-a.x,h.y-a.y)/(Math.hypot(h.x-k.x,h.y-k.y)+Math.hypot(k.x-a.x,k.y-a.y))>0.8;
    const upright=Math.abs(s.y-h.y)>Math.abs(s.x-h.x)*1.5 && h.y>s.y;
    const vertical=upright && Math.abs(h.y-a.y)>Math.abs(h.x-a.x)*1.5 && a.y>h.y;
    // Standing remains non-fall even when its projected body overlaps the bed.
    if(vertical&&straight) return 'normal';
    // A seated person's upper torso can extend above the mattress polygon.
    if(upright&&flags.slice(1).every(Boolean)&&pts.slice(1).every(p=>edgeDistance(p,region)>=0.025)) return 'normal';
    // Small keypoint offsets at the mattress edge are common in side views.
    // Require actual bed support and every visible joint to remain nearby;
    // a fully outside body must never be normalized by this tolerance alone.
    if(flags.filter(Boolean).length>=2&&pts.every((p,i)=>flags[i]||edgeDistance(p,region)<=0.04)) return 'normal';
    if(pts.some(p=>edgeDistance(p,region)<0.025)) return 'unknown';
    if(flags.every(Boolean)) return 'normal';
    if(flags.some(Boolean)) return 'unknown';
    const horizontal=Math.abs(s.x-h.x)>Math.abs(s.y-h.y)*1.5 && Math.abs(h.x-a.x)>Math.abs(h.y-a.y)*1.5;
    if(horizontal&&straight) return 'lying';
    return 'unknown';
  });
  return results.every(r=>r===results[0])?results[0]:'unknown';
}
export function initialState() {return {last:null,since:null,recovery:null,latched:false};}
export function advance(state, observation, now) {
  let s={...state}, fire=false;
  if(!Number.isFinite(now)) return {state:initialState(),fire:false,elapsed:0};
  if(s.last!==null&&(now<=s.last||now-s.last>MAX_GAP_MS)){s.since=null;s.recovery=null;}
  s.last=now;
  if(observation==='unknown'){s.since=null;s.recovery=null;}
  else if(observation==='normal'){
    s.since=null;s.recovery??=now;
    if(now-s.recovery>=RECOVERY_MS)s.latched=false;
  } else if(observation==='lying'){
    s.recovery=null;
    if(!s.latched){s.since??=now; if(now-s.since>=HOLD_MS){fire=true;s.latched=true;}}
  }
  return {state:s,fire,elapsed:s.since===null?0:Math.min(HOLD_MS,now-s.since)};
}
