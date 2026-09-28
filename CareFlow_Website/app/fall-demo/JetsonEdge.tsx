'use client';
import {useEffect,useRef,useState,useId,type ReactNode} from 'react';
import {useJetsonSession,type Point,type Bed,type SafeZone,type Status} from './JetsonSession';
import JetsonLiveVideo from './JetsonLiveVideo';
import JetsonCameraGrid from './JetsonCameraGrid';
import {validateEdgeStatus} from './edge-contract.mjs';
import {POSE_EDGES,POSE_POINT_COLORS,POSE_LIMB_COLORS,poseEdgeVisible,posePointVisible} from './pose-overlay.mjs';

type OverlayDetection={box:[number,number,number,number];label:string;confidence:number;keypoints?:[number,number,number][]};

function decisionText(result:string,status:Status,detail=false){
  if(result==='lying')return detail?'침대 밖 눕기 감지':'침대 밖 눕기';
  if(result==='normal')return detail?'정상 자세':'정상';
  return status.detections?.length?'판단 불가(자세·관절·침대 경계 근거 부족)':'판단 불가(사람 인식 안됨)';
}

export default function JetsonEdge({roomId,count,visible,onAlert,connectionControls}:{roomId:string;count:number;visible:boolean;onAlert:()=>void;connectionControls:ReactNode}){
  const session=useJetsonSession();
  const [editMessage,setEditMessage]=useState('');
  const [savedVersion,setSavedVersion]=useState<number|null>(null);
  const [safeZones,setSafeZones]=useState<SafeZone[]>([]);
  const [tab,setTab]=useState('connection');const tabId=useId();
  const tabs=[['connection','연결'],['beds','침대'],['analysis','분석'],['records','기록']];
  const {connection,status,videoReady,fresh,message,sound,setMessage,request}=session;
  const [address,setAddress]=useState(connection?.origin||''),[key,setKey]=useState('');
  const [beds,setBeds]=useState<Bed[]>([]),[target,setTarget]=useState('1'),[picking,setPicking]=useState(false),[points,setPoints]=useState<Point[]>([]),[saving,setSaving]=useState(false);
  // Synchronize this input with an authenticated, externally restored connection.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{if(connection)setAddress(connection.origin);else try{const saved=localStorage.getItem('careflow.jetson.address');if(saved)setAddress(saved);}catch{/* Storage unavailable. */}},[connection]);
  const draft=useRef<{bootId:string;captureId:string;version:number;roomId:string;cameraId:string}|null>(null);
  const activeConnection=useRef(connection);
  useEffect(()=>{activeConnection.current=connection;return()=>{activeConnection.current=null;};},[connection]);
  function resetDraft(s:Status){
    const config=s.config?.roomId===roomId?s.config:null;
    setTarget('1');setBeds(config?.beds||[]);setSafeZones(config?.safeZones||[]);setPoints([]);setPicking(false);
    draft.current={bootId:s.bootId,captureId:s.captureId,version:s.configVersion,roomId,cameraId:s.cameraId||''};
  }
  useEffect(()=>{session.setViewing(visible);return()=>session.setViewing(false);
    // The shared session continues receiving alerts when this view unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[visible]);
  useEffect(()=>{
    if(status&&(!draft.current||draft.current.bootId!==status.bootId||draft.current.captureId!==status.captureId||draft.current.roomId!==roomId||draft.current.cameraId!==(status.cameraId||''))){resetDraft(status);setSavedVersion(null);setEditMessage('');}
    // Keep unsaved polygons until the camera identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[status?.bootId,status?.captureId,status?.cameraId,roomId]);
  useEffect(()=>{if(status?.events.some(e=>e.roomId===roomId&&!e.acknowledged))onAlert();},[status,roomId,onAlert]);
  function connect(){session.connect(address,key);setKey('');}
  function startDrawing(){
    if(!fresh||!videoReady||!visible||saving)return;
    setTab('beds');setPoints([]);setPicking(true);setSavedVersion(null);setEditMessage('영상에서 선택한 구역의 네 모서리를 차례대로 누르세요. 저장 전에는 젯슨의 기존 구역이 유지됩니다.');
  }
  function addSafeZone(kind:SafeZone['kind']){
    if(saving||!fresh||!videoReady||!visible||safeZones.length>=12)return;
    const id=crypto.randomUUID().replaceAll('-','');
    setSafeZones(old=>[...old,{id,kind,points:[]}]);setTarget(`safe:${id}`);startDrawing();
  }
  function removeSafeZone(){
    setSafeZones(old=>old.filter(z=>`safe:${z.id}`!==target));setTarget('1');setPicking(false);setPoints([]);setSavedVersion(null);setEditMessage('제외 구역 삭제 준비 · 저장하면 적용됩니다.');
  }
  async function save(){
    if(!connection||!status||!fresh||!videoReady||!draft.current||saving||picking)return;
    if(safeZones.some(z=>z.points.length!==4)||beds.length!==count||Array.from({length:count},(_,i)=>String(i+1)).some(id=>!beds.some(b=>b.id===id&&b.points.length===4))){setEditMessage('모든 침대와 추가한 제외 구역의 네 모서리를 지정하세요.');return;}
    const current=connection;const camera=status.captureId;const cameraId=status.cameraId||'';const draftSnapshot=draft.current;setSaving(true);setEditMessage('최신 젯슨 상태 확인 후 구역 저장 중…');
    try{
      const live:Status=validateEdgeStatus(await(await request('/status')).json());
      if(live.bootId!==draftSnapshot.bootId||live.captureId!==draftSnapshot.captureId||(live.cameraId||'')!==cameraId)throw Error('영상 연결이 갱신되었습니다. 최신 구역을 다시 불러온 뒤 저장하세요.');
      if(live.configVersion!==draftSnapshot.version)throw Error('다른 화면에서 구역 설정이 변경되었습니다. 젯슨의 침대 구역을 다시 불러온 뒤 저장하세요.');
      const s:Status=validateEdgeStatus(await(await request('/config',{bootId:live.bootId,captureId:live.captureId,configVersion:live.configVersion,roomId,beds,safeZones,floorMode:'outside_beds',floor:[],floorRegions:[],width:live.width,height:live.height},'PUT')).json());
      if(current!==activeConnection.current||draft.current?.captureId!==camera||draft.current?.cameraId!==cameraId||draft.current?.roomId!==roomId)return;
      if(s.captureId!==camera||(s.cameraId||'')!==cameraId||s.config?.roomId!==roomId||s.configVersion<=draft.current.version)throw Error('저장 응답의 카메라 또는 버전을 확인할 수 없습니다. 구역을 다시 불러오세요.');
      resetDraft(s);setSavedVersion(s.configVersion);setEditMessage('젯슨에 구역 저장됨 · 분석 적용 확인 중');
    }catch(e){if(current===activeConnection.current)setEditMessage(e instanceof Error?e.message:'저장 실패');}finally{if(current===activeConnection.current)setSaving(false);}
  }
  async function ack(id:string){
    if(!connection||!status)return;
    try{await request('/ack',{id,bootId:status.bootId});setMessage('사건 확인 상태를 젯슨에 전달했습니다.');}catch(e){setMessage(e instanceof Error?e.message:'확인 전달 실패');}
  }
  const all=[...beds.map(b=>({id:b.id,label:`침대 ${b.id}`,points:b.points,color:'#36ed9c'})),...safeZones.map((z,i)=>({id:`safe:${z.id}`,label:`${z.kind==='chair'?'의자':'보호자·간병인 침대'} ${i+1}`,points:z.points,color:'#65b5ff'}))];
  // New devices compose pose into the video itself; never paint it twice.
  const overlays=(fresh&&videoReady&&status?.poseOverlayMode!=='frame-aligned-v1'?status?.detections||[]:[]) as OverlayDetection[];
  const overlayWidth=status?.width||640,overlayHeight=status?.height||360;
  const activeModelSet=status?.models?.modelSet;
  return <section className="phone-camera bed-analysis camera-workbench jetson-workbench" aria-label="젯슨에서 분석하는 웹캠 연결">
    <div className="camera-preview-pane">
      <JetsonCameraGrid visible={visible}/>
      {session.cameras.length>1&&<label>구역 설정할 카메라<select value={session.selectedCamera} disabled={saving} onChange={e=>session.selectCamera(e.target.value)}>{session.cameras.map(c=><option key={c.cameraId} value={c.cameraId}>{c.cameraLabel} · {c.config?.roomId?`${c.config.roomId}호`:"구역 미설정"}</option>)}</select></label>}
      <div className="camera-preview-heading"><strong>{Array.from({length:count},(_,i)=>session.placeLabel(status?.cameraId||'',roomId,String(i+1))).join(' / ')}</strong><span>Jetson Orin Nano (Super) · {videoReady?'실시간 영상':'영상 연결 대기'}</span></div>
      {visible&&connection&&<div style={{position:'relative',width:'100%',aspectRatio:`${status?.width||640}/${status?.height||360}`,background:'#111'}}>
      <JetsonLiveVideo visible={visible} captureId={status?.captureId||''} onReady={session.setVideoReady}/>
      <svg viewBox={`0 0 ${overlayWidth} ${overlayHeight}`} preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none',pointerEvents:picking?'auto':'none'}} role="img" aria-label="젯슨 침대와 알림 제외 구역" onPointerDown={e=>{
        if(!picking||!fresh||!videoReady||saving)return;const rect=e.currentTarget.getBoundingClientRect();const p={x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))};const next=[...points,p];setPoints(next);
        if(next.length===4){if(target.startsWith('safe:'))setSafeZones(old=>old.map(z=>`safe:${z.id}`===target?{...z,points:next}:z));else setBeds(old=>[...old.filter(b=>b.id!==target),{id:target,points:next}]);setPicking(false);setPoints([]);setEditMessage('네 모서리 지정 완료 · 아래 저장 버튼을 눌러 젯슨에 적용하세요.');}
      }}>
        {all.filter(p=>p.points.length===4).map(p=><polygon key={p.id} points={p.points.map(v=>`${v.x*overlayWidth},${v.y*overlayHeight}`).join(' ')} fill="none" stroke={p.color} strokeWidth="4"/>)}
        {overlays.map((d,i)=>{const points=d.keypoints||[];return <g key={`${d.label}-${i}`} aria-label="사람 관절 표시">
          {points.map((p,index)=>index<17&&posePointVisible(p,d.box,.45)?<circle key={index} cx={p[0]*overlayWidth} cy={p[1]*overlayHeight} r="5" fill={POSE_POINT_COLORS[index]}/>:null)}
          {POSE_EDGES.map(([a,b],index)=>{const p=points[a],q=points[b];return poseEdgeVisible(points,d.box,a,b,.45)?<line key={`${a}-${b}`} x1={p[0]*overlayWidth} y1={p[1]*overlayHeight} x2={q[0]*overlayWidth} y2={q[1]*overlayHeight} stroke={POSE_LIMB_COLORS[index]} strokeWidth="2" strokeLinecap="round"/>:null;})}
        </g>;})}
        {points.map((p,i)=><circle key={i} cx={p.x*overlayWidth} cy={p.y*overlayHeight} r={Math.max(3,overlayWidth/160)} fill="#ffcf4a"/>)}
      </svg></div>}

      {!connection&&<div className="jetson-video-placeholder">오른쪽 연결 탭에서 젯슨을 연결하세요.</div>}
      {!visible&&<p>화면만 숨김 · 젯슨 분석과 알림 수신은 계속됩니다.</p>}
      <div className="camera-region-toolbar"><button type="button" disabled={!fresh||!videoReady||!visible||saving} onClick={()=>{setTarget('1');startDrawing();}}>침대 구역 다시 설정</button><button type="button" onClick={()=>setTab('beds')}>침대 구역 보정</button><span> 침대 {beds.length}/{count}개 · 제외 구역 {safeZones.length}개</span></div>
      {fresh&&status?.state==='active'&&status.rearm&&<div role="status">{Object.entries(status.rearm).map(([id,r])=><p key={id}><strong>{session.placeLabel(status?.cameraId||'',roomId,id)} · {r.ready?'다음 낙상 감지 대기':'다음 감지 준비 중'}</strong>{!r.ready&&` · 회복 자세 또는 사람 미검출 확인 ${r.recoverySeconds.toFixed(1)} / 3초`}</p>)}</div>}
      <p aria-live="polite"><strong>{fresh&&videoReady?(status?.detections?.length?`사람 ${status.detections.length}명 인식됨 · ${activeModelSet==='s'?'YOLO11s-Pose':'포즈 모델'} 분석 중`:'현재 사람 인식 없음'):'사람 인식 상태 확인 대기'}</strong></p>
      {status?.config&&status.config.floorMode!=='outside_beds'&&<p role="status">기존 감지 설정이 적용 중입니다. 침대 탭에서 저장하면 바닥 지정 없이 침대 밖 눕기를 확인합니다.</p>}
      {fresh&&status?.fallHoldSeconds!==3&&<p role="status">젯슨의 3초 연속 감지 설정이 아직 확인되지 않았습니다. 현재 기기 설정으로 분석 중입니다.</p>}
      <p className="camera-setup-status" role="status">{message}</p>
      <p>젯슨이 영상에서 사람 상자와 관절을 실시간 분석해 전송합니다. 초록 선은 환자 침대, 파란 선은 의자·보호자 침대 제외 구역입니다. 이 구역 밖에서 누워 있거나 엎드린 자세가 3초 연속 확인되면 젯슨이 낙상 의심 알림을 보냅니다. 바닥 구역은 설정하지 않습니다. 저장 전까지 기존 설정이 유지됩니다.</p>
    </div>
    <div className="camera-settings-pane">
      <div className="camera-setup-tabs" role="tablist" aria-label="젯슨 카메라 설정" style={{gridTemplateColumns:'repeat(4,minmax(0,1fr))'}}>
        {tabs.map(([id,label],i)=><button type="button" key={id} role="tab" id={`${tabId}-${id}`} aria-controls={`${tabId}-${id}-panel`} aria-selected={tab===id} tabIndex={tab===id?0:-1} onClick={()=>setTab(id)} onKeyDown={e=>{let n=i;if(e.key==='ArrowRight')n=(i+1)%tabs.length;else if(e.key==='ArrowLeft')n=(i+tabs.length-1)%tabs.length;else return;e.preventDefault();setTab(tabs[n][0]);(e.currentTarget.parentElement?.children[n] as HTMLElement)?.focus();}}>{label}</button>)}
      </div>
      <div className="camera-tab-body">
        <div role="tabpanel" id={`${tabId}-connection-panel`} aria-labelledby={`${tabId}-connection`} hidden={tab!=='connection'}>
          <h3>영상 연결</h3>{connectionControls}
    <label>젯슨 연결 주소<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="https://장치이름.네트워크.ts.net" autoComplete="off"/></label>
    <details className="phone-connection-details"><summary>연결 키로 연결하기 · 계정 연결이 안 될 때</summary><label>장치 연결 키<input type="password" value={key} onChange={e=>setKey(e.target.value)} autoComplete="off"/></label></details>
    <details className="phone-connection-details">
      <summary>처음 연결하는 방법</summary>
      <ol style={{paddingLeft:20,fontSize:'.85rem',lineHeight:1.7,overflowWrap:'anywhere'}}>
        <li>젯슨과 영상을 볼 기기(윈도우·맥 등)에서 Tailscale을 켜세요. 젯슨의 영상·분석 프로그램은 부팅 후 자동으로 시작합니다.</li>
        <li>등록된 두 Tailscale 계정 중 하나로 연결한 뒤 이 웹사이트에 로그인하세요. 기본 젯슨 주소로 자동 연결되며, 8자리 코드는 필요 없습니다.</li>
        <li>이 브라우저는 주소만 기억합니다. 다음 로그인 때 자동으로 다시 연결하며, 젯슨이 켜질 때까지 기다립니다.</li>
      </ol>
      <p>주소는 젯슨 터미널의 <code>tailscale serve status</code>에서 확인합니다. 계정 연결이 안 되면 ‘연결 키로 연결하기’를 펼쳐 <code>cat ~/careflow-edge-20260914/device.key</code>로 확인한 키를 넣으세요. 키는 채팅으로 보내지 마세요.</p>
    </details>

          <button type="button" onClick={connect}>젯슨 연결</button>
          <button type="button" onClick={()=>{session.disconnect();setKey('');setSaving(false);}}>연결 종료</button>
          <button type="button" onClick={()=>{try{localStorage.removeItem('careflow.jetson.address');}catch{/* Storage unavailable. */}session.disconnect();setAddress('');setKey('');}}>저장 주소 지우기</button>
          <p>로그인하면 기본 젯슨에 자동 연결합니다. 다른 주소를 입력하면 그 주소만 기억하며, 연결 키는 저장하지 않습니다.</p>
        </div>
        <div role="tabpanel" id={`${tabId}-beds-panel`} aria-labelledby={`${tabId}-beds`} hidden={tab!=='beds'}>
          <h3>침대 구역</h3><p>침대의 네 모서리만 지정하세요. 저장하면 침대와 제외 구역 밖에서 누운 자세·엎드린 자세를 감지합니다. 의자·보호자 침대는 필요한 경우 추가하세요. 제외 구역은 가구에 꼭 맞게 지정하세요. 넓게 그리면 실제 낙상도 제외될 수 있습니다. 카메라가 움직였으면 침대 모서리를 다시 확인하세요.</p>
      <label>수정할 구역<select disabled={saving} value={target} onChange={e=>{setTarget(e.target.value);setPicking(false);setPoints([]);}}>{Array.from({length:count},(_,i)=><option key={i} value={String(i+1)}>침대 {i+1}</option>)}{safeZones.map((z,i)=><option key={z.id} value={`safe:${z.id}`}>{z.kind==='chair'?'의자':'보호자·간병인 침대'} {i+1}</option>)}</select></label>
      <button type="button" disabled={saving||!fresh||!videoReady||!visible||picking||safeZones.length>=12} onClick={()=>addSafeZone('chair')}>의자 제외 구역 추가</button>
      <button type="button" disabled={saving||!fresh||!videoReady||!visible||picking||safeZones.length>=12} onClick={()=>addSafeZone('caregiver_bed')}>보호자·간병인 침대 추가</button>
      <button type="button" hidden={!target.startsWith('safe:')} disabled={saving} onClick={removeSafeZone}>선택한 제외 구역 삭제</button>
      <button type="button" disabled={saving||!videoReady||!fresh||!visible} onClick={startDrawing}>선택 구역 다시 그리기</button>
      {picking&&<><button type="button" disabled={!points.length} onClick={()=>setPoints(old=>old.slice(0,-1))}>마지막 점 취소</button><button type="button" onClick={()=>{setPicking(false);setPoints([]);setEditMessage('그리기를 취소했습니다. 기존 구역이 유지됩니다.');}}>그리기 취소</button></>}
      <p>{picking?`${all.find(z=>z.id===target)?.label||`침대 ${target}`} · 같은 방향으로 모서리를 누르세요 · ${points.length}/4`:`침대 ${beds.length}/${count}개 · 바닥 설정 불필요`}</p>
      <button type="button" disabled={saving||!fresh||!videoReady||picking} onClick={()=>void save()}>수정값을 젯슨에 저장</button>
      <button type="button" disabled={!status||saving} onClick={()=>{if(status){resetDraft(status);setTarget('1');}setSavedVersion(null);setEditMessage('젯슨의 침대 구역을 불러왔습니다. 저장하면 침대 밖 눕기 확인로 적용됩니다.');}}>젯슨의 침대 구역 다시 불러오기</button>
      <p role="status">{savedVersion!==null?(fresh&&status?.configVersion===savedVersion&&status?.appliedVersion===savedVersion&&status?.state==='active'&&status.config?.floorMode==='outside_beds'&&status.fallHoldSeconds===3?'침대 밖 눕기 3초 확인 적용됨':`구역 저장 완료 · 분석 적용 대기 (버전 ${savedVersion})`):editMessage}</p>
      {fresh&&status?.state!=='active'&&<p>영상이 보이면 구역을 다시 설정할 수 있습니다. 분석 오류가 해결되기 전에는 낙상 판단이 재개되지 않습니다.</p>}
      <p>저장 버전 {status?.configVersion??0} · 젯슨 적용 버전 {status?.appliedVersion??0}. 두 값이 같고 분석 응답이 있어야 적용된 상태입니다.</p>
      {fresh&&status?.config?.roomId===roomId&&<p>{Object.entries(status.results).map(([id,result])=>`${id}구역: ${decisionText(result,status)}`).join(' / ')}</p>}

        </div>
        <div role="tabpanel" id={`${tabId}-analysis-panel`} aria-labelledby={`${tabId}-analysis`} hidden={tab!=='analysis'}>
          <h3>젯슨 분석 상태</h3>
          <p>{status?.poseOverlayMode==='frame-aligned-v1'?'영상 프레임에 맞춘 관절 표시 적용됨':'웹 관절 표시 · 젯슨 동기화 업데이트 대기'}</p>
          {status?.poseOverlayStatus==='unavailable'&&<p role="status">관절 표시를 복구하는 중입니다. 원본 영상과 낙상 분석은 계속됩니다.</p>}
          <p>웹캠 {status?.captureFps==null?'측정 중':`${status.captureFps} fps`} · 포즈·추적 {status?.posePipelineMs==null?'측정 중':`${status.posePipelineMs} ms`} · 관절 표시 {status?.overlayRenderMs==null?'측정 중':`${status.overlayRenderMs} ms`} · 낙상 모델 포함 {status?.inferenceMs==null?'측정 중':`${status.inferenceMs} ms`} · 관절 관측 경과 {status?.poseAgeMs==null?'확인 중':`${status.poseAgeMs} ms`}</p>
          <p>흐리거나 가려진 관절과 오래된 관절은 표시하지 않습니다. 화면 보정은 낙상 판정에 사용하지 않습니다.</p>
          <p>{fresh&&activeModelSet==='s'&&status?.models?.pose==='careflow_yolo11s_pose_best.engine'?'YOLO11s-Pose 엔진 단독 적용됨 · 낙상 감지와 관절 표시':status?.models?.fusion==='required'&&(activeModelSet==='n'||activeModelSet==='m')&&status.models.classifier==='pose_classifier_final2.engine'?`검증된 ${activeModelSet.toUpperCase()} 모델 쌍 적용됨 · Pose 관절 + Detect 교차 검증 + TensorRT 분류기`:'모델 연결 확인 중'}</p>
          <p><strong>{fresh&&status?.state==='active'?'젯슨 분석 응답 수신':'판단 불가 · 연결/설정 확인 필요'}</strong></p>
          <p>{status?.config?.floorMode==='outside_beds'?'환자 침대와 제외 구역 밖에서 누운 자세·엎드린 자세가 3초 연속 확인되면 젯슨이 낙상 의심 사건을 만들고 웹사이트에 전송합니다. 같은 사건은 중복 알림하지 않습니다.':'기존 감지 방식이 적용 중입니다. 침대 탭에서 저장해 침대 밖 눕기 확인을 적용하세요.'}</p>
          <div aria-live="polite">{fresh&&status?.state==='active'&&status.config?.roomId===roomId?Object.entries(status.results).map(([id,result])=><p key={id}><strong>침대 {id}: {decisionText(result,status,true)}</strong>{result==='lying'&&status.holdSeconds?.[id]!==undefined?` · ${status.holdSeconds[id].toFixed(1)} / ${status.fallHoldSeconds??3}초`:''}</p>):<p>분석 응답을 기다리고 있습니다.</p>}</div>
          <p>확인 항목: 침대 밖 누운 자세·엎드린 자세, 침대 위 자세, 서 있는 자세를 구분하는지 확인하세요. 몸이 가려지거나 침대 경계와 겹치면 판단 불가일 수 있습니다.</p>
          <button type="button" onClick={session.enableSound}>{sound?'알림음 허용됨':'알림음 켜기'}</button>
          <p>경고창과 허용한 알림음은 이 웹사이트를 열어 젯슨에 연결한 기기의 브라우저에서 실행됩니다.</p>
          <p>실제 사람을 이용한 최종 알림 시험은 아직 필요합니다. 천장 시점·심한 가림은 검증하지 않았습니다.</p>
        </div>
        <div role="tabpanel" id={`${tabId}-records-panel`} aria-labelledby={`${tabId}-records`} hidden={tab!=='records'}>
          <h3>이 젯슨의 사건</h3><p>최근 200건을 젯슨 메모리에 보관하며 재시작하면 사라집니다. 침대 구역은 파일에 저장됩니다.</p>
      <ul>{status?.events.filter(e=>e.roomId===roomId).slice().reverse().map(e=><li key={e.id}>{session.placeLabel(e.cameraId||status?.cameraId||'',e.roomId,e.regionId)} · 낙상 의심 · {e.detectionPolicy==='floor-posture-held'?'침대 밖 누움 3초 확인 · ':e.detectionPolicy==='bed-exterior-posture-immediate'?'침대 밖 자세 즉시 감지 · ':e.evidence?'모델·구역 확인 · ':''}{new Date(e.at).toLocaleString('ko-KR')} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e.id)}>직접 확인한 사건 표시</button>}</li>)}</ul>
          {!status?.events.length&&<p>수신된 사건이 없습니다.</p>}
        </div>
      </div>
      <div className="camera-setup-footer"><span>{videoReady?'실시간 영상 수신 중':'영상 연결 대기'}</span><button onClick={()=>setTab('analysis')}>분석 상태 보기 →</button></div>
    </div>
  </section>;
}
