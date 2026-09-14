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
  if(!s||!id(s.bootId)||!id(s.captureId)||!int(s.configVersion)||!int(s.appliedVersion)||!int(s.sequence)||!int(s.width)||!int(s.height)||s.width>8192||s.height>8192||!['active','unknown'].includes(s.state)||typeof s.detail!=='string'||s.detail.length>1000||!s.results||typeof s.results!=='object'||Array.isArray(s.results)||!Array.isArray(s.events)||s.events.length>200)throw Error('젯슨 응답 형식이 다릅니다.');
  const polygon=p=>Array.isArray(p)&&p.length===4&&p.every(v=>v&&['x','y'].every(k=>Number.isFinite(v[k])&&v[k]>=0&&v[k]<=1));
  if(Object.entries(s.results).some(([k,v])=>!(/^[1-6]$/.test(k))||!['normal','lying','unknown'].includes(v)))throw Error('젯슨 판정 형식이 다릅니다.');
  if(s.holdSeconds!==undefined&&(!s.holdSeconds||typeof s.holdSeconds!=='object'||Array.isArray(s.holdSeconds)||Object.entries(s.holdSeconds).some(([k,v])=>!(/^[1-6]$/.test(k))||!Number.isFinite(v)||v<0||v>3)))throw Error('젯슨 감지 시간 형식이 다릅니다.');
  if(s.modelFile!==undefined&&(typeof s.modelFile!=='string'||s.modelFile.length>160))throw Error('젯슨 모델 정보가 다릅니다.');
  if(s.detections!==undefined&&(!Array.isArray(s.detections)||s.detections.length>30||s.detections.some(d=>!d||!Array.isArray(d.box)||d.box.length!==4||d.box.some(v=>!Number.isFinite(v)||v<0||v>1)||!Number.isFinite(d.confidence)||d.confidence<0||d.confidence>1||typeof d.label!=='string'||d.label.length>80||(d.track!==null&&!int(d.track)))))throw Error('젯슨 사람 인식 정보가 다릅니다.');
  if(s.config!==null&&(!s.config||!/^\d{1,4}$/.test(s.config.roomId)||!Array.isArray(s.config.beds)||![1,2,4,6].includes(s.config.beds.length)||s.config.beds.some(b=>!b||!(/^[1-6]$/.test(b.id))||!polygon(b.points))||!polygon(s.config.floor)))throw Error('젯슨 구역 형식이 다릅니다.');
  if(s.config?.floorRegions!==undefined&&(!Array.isArray(s.config.floorRegions)||!s.config.floorRegions.length||s.config.floorRegions.length>4||s.config.floorRegions.some(p=>!polygon(p))||s.config.floorRegions[0].some((p,i)=>p.x!==s.config.floor[i].x||p.y!==s.config.floor[i].y)))throw Error('젯슨 바닥 구역 형식이 다릅니다.');
  if(s.config?.floorMode!==undefined&&!['auto','manual'].includes(s.config.floorMode))throw Error('젯슨 바닥 방식이 다릅니다.');
  if(s.autoFloor!==undefined&&(!s.autoFloor||typeof s.autoFloor.available!=='boolean'||!['loading','ready','uncertain','camera-moved','error'].includes(s.autoFloor.state)||!Number.isFinite(s.autoFloor.coverage)||s.autoFloor.coverage<0||s.autoFloor.coverage>1))throw Error('젯슨 자동 바닥 응답이 다릅니다.');
  for(const e of s.events)if(!e||!id(e.id)||!/^\d{1,4}$/.test(e.roomId)||!(/^[1-6]$/.test(e.regionId))||!Number.isFinite(e.at)||e.at<0||e.at>8640000000000000||typeof e.acknowledged!=='boolean'||!int(e.sequence)||!int(e.configVersion))throw Error('젯슨 사건 형식이 다릅니다.');
  return s;
}

export function decodeEdgeFrame(line){
  if(line.length>2800000)throw Error('영상 응답이 너무 큽니다.');
  const p=JSON.parse(line);
  if(p?.waiting===true)return null;
  if(typeof p?.captureId!=='string'||p.captureId.length>128||!p.captureId||typeof p?.jpeg!=='string'||p.jpeg.length<4||p.jpeg.length>2700000||!(/^[A-Za-z0-9+/]+={0,2}$/.test(p.jpeg))||!p.jpeg.startsWith('/9j/'))throw Error('JPEG 영상 형식이 다릅니다.');
  return p;
}
