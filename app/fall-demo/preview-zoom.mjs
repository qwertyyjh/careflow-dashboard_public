export const MIN_ZOOM=1,MAX_ZOOM=5;
export const initialView=()=>({scale:1,x:0,y:0});
export function constrainView(view,width,height){const scale=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,view.scale));return {scale,x:Math.max(width*(1-scale),Math.min(0,view.x)),y:Math.max(height*(1-scale),Math.min(0,view.y))};}
export function zoomAt(view,scale,anchor,destination,width,height){
  scale=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,scale));
  return constrainView({scale,x:destination.x-(anchor.x-view.x)*scale/view.scale,y:destination.y-(anchor.y-view.y)*scale/view.scale},width,height);
}
export function imagePoint(point,view,width,height){return {x:(point.x-view.x)/(width*view.scale),y:(point.y-view.y)/(height*view.scale)};}
export function canPlaceCorner(distance,multi,canceled=false){return !multi&&!canceled&&distance<8;}
export function wheelScale(scale,deltaY,deltaMode=0,pageHeight=600){
  const pixels=deltaY*(deltaMode===1?16:deltaMode===2?pageHeight:1);
  return Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,scale*Math.exp(-Math.max(-1000,Math.min(1000,pixels))*.0015)));
}
