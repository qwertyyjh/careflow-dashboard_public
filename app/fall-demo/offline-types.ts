export type Keypoint={x:number;y:number;score?:number;name?:string};
export type PoseDetector={estimatePoses:(...args:any[])=>Promise<Array<{keypoints:Keypoint[]}>>;dispose:()=>void};
