export function framePlacement(width,height,size=640){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new Error('Invalid video dimensions');
  const scale=Math.min(size/width,size/height);
  return {scale,x:(size-width*scale)/2,y:(size-height*scale)/2,width:width*scale,height:height*scale,size};
}
export function sourcePoint(point,placement){return {...point,x:(point.x-placement.x)/placement.scale,y:(point.y-placement.y)/placement.scale};}
