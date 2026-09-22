// Ultralytics 8.3.59 Annotator COCO-17 topology. Colors below convert the
// device's OpenCV BGR palette to CSS RGB for legacy SVG video clients.
export const POSE_EDGES=Object.freeze([
  [15,13],[13,11],[16,14],[14,12],[11,12],[5,11],[6,12],
  [5,6],[5,7],[6,8],[7,9],[8,10],
  [1,2],[0,1],[0,2],[1,3],[2,4],[3,5],[4,6],
]);
export const POSE_POINT_COLORS=Object.freeze([
  ...Array(5).fill('#00ff00'),...Array(6).fill('#0080ff'),...Array(6).fill('#ff9933'),
]);
export const POSE_LIMB_COLORS=Object.freeze([
  ...Array(4).fill('#ff9933'),...Array(3).fill('#ff33ff'),
  ...Array(5).fill('#0080ff'),...Array(7).fill('#00ff00'),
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
