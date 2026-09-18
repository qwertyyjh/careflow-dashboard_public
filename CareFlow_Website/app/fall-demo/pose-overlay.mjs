// Standard COCO-17 skeleton. Keep face landmarks connected only to the face:
// joining an ear directly to a shoulder turns a single bad face point into a
// full-screen diagonal line.
export const POSE_EDGES=Object.freeze([
  [0,1],[0,2],[1,3],[2,4],
  [5,6],[5,7],[7,9],[6,8],[8,10],
  [5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16],
]);

function finitePoint(point){
  return Array.isArray(point)&&point.length>=3&&point.slice(0,3).every(Number.isFinite);
}

export function posePointVisible(point,box,threshold=.35){
  if(!finitePoint(point)||!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||point[2]<threshold)return false;
  const [x1,y1,x2,y2]=box,width=Math.max(0,x2-x1),height=Math.max(0,y2-y1);
  const margin=Math.max(.01,Math.max(width,height)*.12);
  return point[0]>=x1-margin&&point[0]<=x2+margin&&point[1]>=y1-margin&&point[1]<=y2+margin;
}

export function poseEdgeVisible(points,box,a,b,threshold=.35){
  const p=points?.[a],q=points?.[b];
  if(!posePointVisible(p,box,threshold)||!posePointVisible(q,box,threshold))return false;
  const width=Math.max(0,box[2]-box[0]),height=Math.max(0,box[3]-box[1]);
  const diagonal=Math.hypot(width,height);
  return diagonal>0&&Math.hypot(p[0]-q[0],p[1]-q[1])<=diagonal*.7;
}
