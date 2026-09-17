'use client';
import {useState} from 'react';
import {useJetsonSession,type Status} from './JetsonSession';
import JetsonLiveVideo from './JetsonLiveVideo';
function CameraTile({camera,visible,fresh}:{camera:Status;visible:boolean;fresh:boolean}){
  const {placeLabel}=useJetsonSession();
  const [ready,setReady]=useState(false);
  return <article style={{minWidth:0,border:'1px solid #8a9a94',borderRadius:8,padding:8}}>
    <strong>{camera.cameraLabel} · {camera.config?.roomId?camera.config.beds.map(b=>placeLabel(camera.cameraId||'',camera.config!.roomId,b.id)).join(' / '):'구역 미설정'}</strong>
    <div style={{position:'relative',aspectRatio:'16 / 9',marginTop:6}}><JetsonLiveVideo visible={visible} cameraId={camera.cameraId} captureId={camera.captureId} onReady={setReady}/></div>
    <p role="status">{ready?'영상 수신':'영상 대기'} · {fresh&&camera.state==='active'?'분석 응답 수신':fresh?camera.detail:'연결 끊김 · 상태 확인 필요'}</p>
  </article>;
}
export default function JetsonCameraGrid({visible}:{visible:boolean}){
  const {cameras,fresh,selectedCamera}=useJetsonSession();
  if(cameras.length<2)return null;
  return <section aria-label="모든 Jetson 카메라 영상"><h3>전체 카메라 · {cameras.length}대</h3><p>카메라별로 독립 분석합니다. 선택한 카메라는 큰 화면에 표시하고, 나머지는 아래에 표시합니다. 설정 대상을 바꿔도 모든 카메라의 알림은 계속 수신합니다.</p><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,240px),1fr))',gap:8}}>{cameras.filter(c=>c.cameraId!==selectedCamera).map(c=><CameraTile key={c.cameraId} camera={c} visible={visible} fresh={fresh}/>)}</div></section>;
}
