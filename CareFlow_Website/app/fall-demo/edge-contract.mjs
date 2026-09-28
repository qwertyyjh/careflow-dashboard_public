// Validate the untrusted device boundary before displaying events or sending a key.
export function edgeConnection(address,key){
  let url;try{url=new URL(address.trim());}catch{throw Error('Tailscale Serve HTTPS 주소를 입력하세요.');}
  if(url.protocol!=='https:'||!url.hostname.endsWith('.ts.net')||url.username||url.password||url.search||url.hash||url.port||url.pathname!=='/')throw Error('Tailscale Serve의 https://장치이름.…ts.net 주소를 입력하세요.');
  if(key!==''&&!/^[A-Za-z0-9_-]{43,128}$/.test(key))throw Error('젯슨의 장치 연결 키를 입력하세요.');
  return {origin:url.origin,key};
}
export function validateEdgeStatus(s){
  const int=n=>Number.isSafeInteger(n)&&n>=0;
  const id=x=>typeof x==='string'&&x.length>0&&x.length<=128;
  const score=x=>Number.isFinite(x)&&x>=0&&x<=1;
  const colab=new Set(['supine_in_bed','sitting_in_bed','right_side_in_bed','left_side_in_bed','standing_out_of_bed']);
  const team=new Set(['lying_in_bed','lying_left_in_bed','lying_left_out_of_bed','lying_out_of_bed','lying_right_in_bed','lying_right_out_of_bed','sitting_in_bed','standing_out_of_bed']);
  if(!s||!id(s.bootId)||!id(s.captureId)||!int(s.configVersion)||!int(s.appliedVersion)||!int(s.sequence)||!int(s.width)||!int(s.height)||s.width>8192||s.height>8192||!['active','unknown'].includes(s.state)||typeof s.detail!=='string'||s.detail.length>1000||!s.results||typeof s.results!=='object'||Array.isArray(s.results)||!Array.isArray(s.events)||s.events.length>200)throw Error('젯슨 응답 형식이 다릅니다.');
  if(s.inferenceMs!==undefined&&s.inferenceMs!==null&&(!Number.isSafeInteger(s.inferenceMs)||s.inferenceMs<0||s.inferenceMs>600000)||s.analysisFrameAgeMs!==undefined&&s.analysisFrameAgeMs!==null&&(!Number.isSafeInteger(s.analysisFrameAgeMs)||s.analysisFrameAgeMs<0||s.analysisFrameAgeMs>600000)||s.detectionReason!==undefined&&(s.detectionReason!==null&&(typeof s.detectionReason!=='string'||s.detectionReason.length>200)))throw Error('젯슨 분석 진단 형식이 다릅니다.');
  if(s.fallHoldSeconds!==undefined&&(!Number.isFinite(s.fallHoldSeconds)||s.fallHoldSeconds<2||s.fallHoldSeconds>3))throw Error('젯슨 낙상 유지 시간 형식이 다릅니다.');
  if(s.poseOverlayMode!==undefined&&s.poseOverlayMode!=='frame-aligned-v1'||s.poseOverlayStatus!==undefined&&!['ready','unavailable'].includes(s.poseOverlayStatus)||['poseAgeMs','overlayRenderMs','posePipelineMs','posePredictMs','detectPredictMs','fallbackPredictMs','classifierMs','captureFps'].some(k=>s[k]!==undefined&&s[k]!==null&&(!Number.isFinite(s[k])||s[k]<0||s[k]>600000)))throw Error('젯슨 관절 동기화 정보가 다릅니다.');
  const polygon=p=>Array.isArray(p)&&p.length===4&&p.every(v=>v&&['x','y'].every(k=>Number.isFinite(v[k])&&v[k]>=0&&v[k]<=1));
  if(Object.entries(s.results).some(([k,v])=>!(/^[1-6]$/.test(k))||!['normal','lying','unknown'].includes(v)))throw Error('젯슨 판정 형식이 다릅니다.');
  if(s.holdSeconds!==undefined&&(!s.holdSeconds||typeof s.holdSeconds!=='object'||Array.isArray(s.holdSeconds)||Object.entries(s.holdSeconds).some(([k,v])=>!(/^[1-6]$/.test(k))||!Number.isFinite(v)||v<0||v>3)))throw Error('젯슨 감지 시간 형식이 다릅니다.');
  if(s.rearm!==undefined&&(!s.rearm||typeof s.rearm!=='object'||Array.isArray(s.rearm)||Object.entries(s.rearm).some(([k,v])=>!(/^[1-6]$/.test(k))||!v||typeof v.ready!=='boolean'||!Number.isFinite(v.recoverySeconds)||v.recoverySeconds<0||v.recoverySeconds>3)))throw Error('젯슨 다음 감지 상태 형식이 다릅니다.');
  if(s.modelFile!==undefined&&(typeof s.modelFile!=='string'||s.modelFile.length>160))throw Error('젯슨 모델 정보가 다릅니다.');
  if(s.models!==undefined&&(!s.models||typeof s.models!=='object'||Array.isArray(s.models)||Object.keys(s.models).some(k=>!['pose','detect','classifier','fusion','personFallback','modelSet'].includes(k))||Object.entries(s.models).some(([k,v])=>!(k==='personFallback'&&v===null)&&(typeof v!=='string'||v.length>160))||s.models.fusion!==undefined&&s.models.fusion!=='required'||s.models.modelSet!==undefined&&!['n','m','s','legacy'].includes(s.models.modelSet)||s.models.modelSet==='s'&&(s.models.pose!=='careflow_yolo11s_pose_best.engine'||Object.keys(s.models).some(k=>!['pose','modelSet'].includes(k)))))throw Error('젯슨 결합 모델 정보가 다릅니다.');
  const keypoints=points=>Array.isArray(points)&&points.length===17&&points.every(point=>Array.isArray(point)&&point.length===3&&point.every(score));
  if(s.detections!==undefined&&(!Array.isArray(s.detections)||s.detections.length>30||s.detections.some(d=>!d||!Array.isArray(d.box)||d.box.length!==4||d.box.some(v=>!score(v))||!score(d.confidence)||typeof d.label!=='string'||d.label.length>80||(d.track!==null&&!int(d.track))||(d.poseLabel!==undefined&&!colab.has(d.poseLabel)&&d.poseLabel!=='person')||(d.poseConfidence!==undefined&&!score(d.poseConfidence))||(d.detectLabel!==undefined&&d.detectLabel!==null&&!colab.has(d.detectLabel))||(d.detectConfidence!==undefined&&d.detectConfidence!==null&&!score(d.detectConfidence))||(d.keypoints!==undefined&&!keypoints(d.keypoints))||(d.teamLabel!==undefined&&!team.has(d.teamLabel))||(d.teamConfidence!==undefined&&!score(d.teamConfidence))||(d.inSafeZone!==undefined&&typeof d.inSafeZone!=='boolean'))))throw Error('젯슨 사람 인식 정보가 다릅니다.');
  if(s.config!==null&&(!s.config||!/^\d{1,4}$/.test(s.config.roomId)||!Array.isArray(s.config.beds)||![1,2,4,6].includes(s.config.beds.length)||s.config.beds.some(b=>!b||!(/^[1-6]$/.test(b.id))||!polygon(b.points))||(['disabled','outside_beds'].includes(s.config.floorMode)?(!Array.isArray(s.config.floor)||s.config.floor.length!==0):!polygon(s.config.floor))))throw Error('젯슨 구역 형식이 다릅니다.');
  if(s.config?.floorRegions!==undefined&&(!Array.isArray(s.config.floorRegions)||(['disabled','outside_beds'].includes(s.config.floorMode)?s.config.floorRegions.length!==0:!s.config.floorRegions.length)||s.config.floorRegions.length>4||s.config.floorRegions.some(p=>!polygon(p))||s.config.floorRegions[0]?.some((p,i)=>p.x!==s.config.floor[i].x||p.y!==s.config.floor[i].y)))throw Error('젯슨 바닥 구역 형식이 다릅니다.');
  if(s.config?.safeZones!==undefined&&(!Array.isArray(s.config.safeZones)||s.config.safeZones.length>12||s.config.safeZones.some(z=>!z||typeof z.id!=='string'||!/^[A-Za-z0-9_-]{1,32}$/.test(z.id)||!['chair','caregiver_bed'].includes(z.kind)||!polygon(z.points))||new Set(s.config.safeZones.map(z=>z.id)).size!==s.config.safeZones.length))throw Error('젯슨 알림 제외 구역 형식이 다릅니다.');
  if(s.config?.floorMode!==undefined&&!['auto','manual','disabled','outside_beds'].includes(s.config.floorMode))throw Error('젯슨 바닥 방식이 다릅니다.');
  if(s.autoFloor!==undefined&&(!s.autoFloor||typeof s.autoFloor.available!=='boolean'||!['loading','ready','uncertain','camera-moved','error'].includes(s.autoFloor.state)||!Number.isFinite(s.autoFloor.coverage)||s.autoFloor.coverage<0||s.autoFloor.coverage>1))throw Error('젯슨 자동 바닥 응답이 다릅니다.');
  for(const e of s.events){
    if(!e||!id(e.id)||!/^\d{1,4}$/.test(e.roomId)||!(/^[1-6]$/.test(e.regionId))||!Number.isFinite(e.at)||e.at<0||e.at>8640000000000000||typeof e.acknowledged!=='boolean'||!int(e.sequence)||!int(e.configVersion))throw Error('젯슨 사건 형식이 다릅니다.');
    if(e.detectionPolicy!==undefined&&!['bed-exterior-posture-immediate','floor-posture-held'].includes(e.detectionPolicy))throw Error('젯슨 감지 정책 형식이 다릅니다.');
    const v=e.evidence;
    if(v!==undefined&&(!v||Object.keys(v).length!==6||!(colab.has(v.poseClass)&&colab.has(v.detectClass)||v.poseClass==='person'&&v.detectClass===null&&['three-model-zone-duration','person-pose-classifier-zone-duration'].includes(v.decision))||!team.has(v.teamClass)||!score(v.teamConfidence)||typeof v.inSafeZone!=='boolean'||!['three-model-zone-duration','person-pose-classifier-zone-duration'].includes(v.decision)))throw Error('젯슨 사건 근거 형식이 다릅니다.');
  }
  return s;
}

export function decodeEdgeFrame(line){
  if(line.length>2800000)throw Error('영상 응답이 너무 큽니다.');
  const p=JSON.parse(line);
  if(p?.waiting===true)return null;
  if(typeof p?.captureId!=='string'||p.captureId.length>128||!p.captureId||typeof p?.jpeg!=='string'||p.jpeg.length<4||p.jpeg.length>2700000||!(/^[A-Za-z0-9+/]+={0,2}$/.test(p.jpeg))||!p.jpeg.startsWith('/9j/'))throw Error('JPEG 영상 형식이 다릅니다.');
  return p;
}

export function validateCameraStatuses(body){
  if(!body||!Array.isArray(body.cameras)||body.cameras.length<1||body.cameras.length>3)throw Error('카메라 목록 형식이 다릅니다.');
  const ids=new Set();
  return body.cameras.map(camera=>{
    if(typeof camera?.cameraId!=='string'||!/^[A-Za-z0-9_-]{1,16}$/.test(camera.cameraId)||ids.has(camera.cameraId)||typeof camera.cameraLabel!=='string'||!camera.cameraLabel.trim()||camera.cameraLabel.length>60)throw Error('카메라 식별 정보가 다릅니다.');
    ids.add(camera.cameraId);
    const status=validateEdgeStatus(camera);
    if(status.events.some(e=>e.cameraId!==camera.cameraId||e.cameraLabel!==camera.cameraLabel))throw Error('다른 카메라 사건이 섞여 있습니다.');
    return status;
  });
}
