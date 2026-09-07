import type {PoseDetector} from '@tensorflow-models/pose-detection';
import {framePlacement,sourcePoint} from './frame-transform.mjs';

// MoveNet's initial center-square crop can miss a person at a wide frame's
// edge. Letterbox the COMPLETE frame before inference and map results back.
// The same pixel-only path is used for physical cameras and virtual scenes.
export async function estimateFullFrame(detector:PoseDetector,input:HTMLVideoElement|HTMLCanvasElement,width:number,height:number,canvas:HTMLCanvasElement){
  const placement=framePlacement(width,height);
  if(canvas.width!==640||canvas.height!==640){canvas.width=640;canvas.height=640;}
  const context=canvas.getContext('2d');if(!context)throw new Error('영상 분석용 캔버스를 만들지 못했습니다.');
  context.fillStyle='#000';context.fillRect(0,0,640,640);
  context.drawImage(input,placement.x,placement.y,placement.width,placement.height);
  const poses=await detector.estimatePoses(canvas,{flipHorizontal:false});
  return poses.map(pose=>({...pose,keypoints:pose.keypoints.map(point=>sourcePoint(point,placement))}));
}
