'use client';
import {useEffect,useRef,useState,useId,type ReactNode} from 'react';
import {useJetsonSession,type Point,type Bed,type Status} from './JetsonSession';
import JetsonLiveVideo from './JetsonLiveVideo';
import JetsonCameraGrid from './JetsonCameraGrid';
import {validateEdgeStatus} from './edge-contract.mjs';

type OverlayDetection={box:number[];confidence:number;label:string;track:number|null;poseLabel?:string;keypoints?:[number,number,number][]};
const skeleton:[[number,number],...[number,number][]]=[[5,7],[7,9],[6,8],[8,10],[5,6],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16],[0,1],[0,2],[1,3],[2,4],[0,5],[0,6]];

export default function JetsonEdge({roomId,count,visible,onAlert,connectionControls}:{roomId:string;count:number;visible:boolean;onAlert:()=>void;connectionControls:ReactNode}){
  const session=useJetsonSession();
  const [editMessage,setEditMessage]=useState('');
  const [savedVersion,setSavedVersion]=useState<number|null>(null);
  const [floorMode,setFloorMode]=useState<'manual'|'disabled'>('disabled');
  const [tab,setTab]=useState('connection');const tabId=useId();
  const tabs=[['connection','연결'],['beds','침대'],['analysis','분석'],['records','기록']];
  const {connection,status,videoReady,fresh,message,sound,setMessage,request}=session;
  const [address,setAddress]=useState(connection?.origin||''),[key,setKey]=useState('');
  const [beds,setBeds]=useState<Bed[]>([]),[floor,setFloor]=useState<Point[]>([]),[extraFloors,setExtraFloors]=useState<Point[][]>([]),[target,setTarget]=useState('1'),[picking,setPicking]=useState(false),[points,setPoints]=useState<Point[]>([]),[saving,setSaving]=useState(false);
  // Synchronize this input with an authenticated, externally restored connection.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{if(connection)setAddress(connection.origin);else try{const saved=localStorage.getItem('careflow.jetson.address');if(saved)setAddress(saved);}catch{/* Storage unavailable. */}},[connection]);
  const draft=useRef<{bootId:string;captureId:string;version:number;roomId:string;cameraId:string}|null>(null);
  const activeConnection=useRef(connection);
  useEffect(()=>{activeConnection.current=connection;return()=>{activeConnection.current=null;};},[connection]);
  function resetDraft(s:Status){
    const config=s.config?.roomId===roomId?s.config:null;
    setFloorMode(config?.floorMode==='manual'?'manual':'disabled');setBeds(config?.beds||[]);setFloor(config?.floorMode==='manual'?config.floor:[]);setExtraFloors(config?.floorMode==='manual'?(config.floorRegions?.slice(1)||[]):[]);setPoints([]);setPicking(false);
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
  function replaceFloor(){
    if(!fresh||!videoReady||!visible||saving)return;
    setFloorMode('manual');setFloor([]);setExtraFloors([]);setTarget('floor');startDrawing();
    setEditMessage('기존 자동 바닥 대신 사용할 바닥의 네 모서리를 지정하세요. 저장하면 자동 인식이 중단되고 직접 지정한 구역이 적용됩니다.');
  }
  function removeFloors(){
    setFloorMode('disabled');setFloor([]);setExtraFloors([]);setTarget('1');setPoints([]);setPicking(false);setSavedVersion(null);setTab('beds');
    setEditMessage('바닥 구역 제거 준비 · 아래 저장 버튼을 누르면 자동 재생성도 중단됩니다. 바닥을 다시 지정하기 전에는 바닥 기반 낙상 판단을 할 수 없습니다.');
  }
  function removeSelectedFloor(){
    const remaining=[floor,...extraFloors].filter((_,i)=>i!==(target==='floor'?0:Number(target.slice(6))+1));
    if(!remaining.length){removeFloors();return;}
    setFloor(remaining[0]);setExtraFloors(remaining.slice(1));setTarget('floor');setPoints([]);setPicking(false);setSavedVersion(null);setEditMessage('선택한 바닥 구역 제거 준비 · 저장 버튼을 눌러 적용하세요.');
  }
  async function save(){
    if(!connection||!status||!fresh||!videoReady||!draft.current||saving||picking)return;
    if(beds.length!==count||Array.from({length:count},(_,i)=>String(i+1)).some(id=>!beds.some(b=>b.id===id&&b.points.length===4))||floorMode==='manual'&&(floor.length!==4||extraFloors.some(p=>p.length!==4))){setEditMessage('모든 침대와 바닥의 네 모서리를 지정하세요.');return;}
    const current=connection;const camera=status.captureId;const cameraId=status.cameraId||'';setSaving(true);setEditMessage('선택한 카메라에 구역 저장 중…');
    try{
      const s:Status=validateEdgeStatus(await(await request('/config',{bootId:draft.current.bootId,captureId:draft.current.captureId,configVersion:draft.current.version,roomId,beds,floorMode,floor:floorMode==='disabled'?[]:floor.length===4?floor:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}],floorRegions:floorMode==='disabled'?[]:floor.length===4?[floor,...extraFloors.filter(p=>p.length===4)]:[[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]],width:status.width,height:status.height},'PUT')).json());
      if(current!==activeConnection.current||draft.current?.captureId!==camera||draft.current?.cameraId!==cameraId||draft.current?.roomId!==roomId)return;
      if(s.captureId!==camera||(s.cameraId||'')!==cameraId||s.config?.roomId!==roomId||s.configVersion<=draft.current.version)throw Error('저장 응답의 카메라 또는 버전을 확인할 수 없습니다. 구역을 다시 불러오세요.');
      resetDraft(s);setSavedVersion(s.configVersion);setEditMessage('젯슨에 구역 저장됨 · 분석 적용 확인 중');
    }catch(e){if(current===activeConnection.current)setEditMessage(e instanceof Error?e.message:'저장 실패');}finally{if(current===activeConnection.current)setSaving(false);}
  }
  async function ack(id:string){
    if(!connection||!status)return;
    try{await request('/ack',{id,bootId:status.bootId});setMessage('사건 확인 상태를 젯슨에 전달했습니다.');}catch(e){setMessage(e instanceof Error?e.message:'확인 전달 실패');}
  }
  const all=[...beds.map(b=>({label:`침대 ${b.id}`,points:b.points})),{label:'바닥 1',points:floor},...extraFloors.map((points,i)=>({label:`바닥 ${i+2}`,points}))];
  const overlays=(status?.detections||[]) as OverlayDetection[];
  const activeModelSet=(status?.models as ({modelSet?:'n'|'m'|'legacy'}|undefined))?.modelSet;
  return <section className="phone-camera bed-analysis camera-workbench jetson-workbench" aria-label="젯슨에서 분석하는 웹캠 연결">
    <div className="camera-preview-pane">
      <JetsonCameraGrid visible={visible}/>
      {session.cameras.length>1&&<label>구역 설정할 카메라<select value={session.selectedCamera} disabled={saving} onChange={e=>session.selectCamera(e.target.value)}>{session.cameras.map(c=><option key={c.cameraId} value={c.cameraId}>{c.cameraLabel} · {c.config?.roomId?`${c.config.roomId}호`:"구역 미설정"}</option>)}</select></label>}
      <div className="camera-preview-heading"><strong>{roomId}호 · {count}개 구역</strong><span>Jetson Nano · {videoReady?'실시간 영상':'영상 연결 대기'}</span></div>
      {visible&&connection&&<div style={{position:'relative',width:'100%',aspectRatio:`${status?.width||640}/${status?.height||360}`,background:'#111'}}>
      <JetsonLiveVideo visible={visible} captureId={status?.captureId||''} onReady={session.setVideoReady}/>
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none',pointerEvents:picking?'auto':'none'}} role="img" aria-label="젯슨 침대와 바닥 구역" onPointerDown={e=>{
        if(!picking||!fresh||!videoReady||saving)return;const rect=e.currentTarget.getBoundingClientRect();const p={x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))};const next=[...points,p];setPoints(next);
        if(next.length===4){if(target==='floor')setFloor(next);else if(target.startsWith('floor:'))setExtraFloors(old=>old.map((p,i)=>i===Number(target.slice(6))?next:p));else setBeds(old=>[...old.filter(b=>b.id!==target),{id:target,points:next}]);setPicking(false);setPoints([]);setEditMessage('네 모서리 지정 완료 · 아래 저장 버튼을 눌러 젯슨에 적용하세요.');}
      }}>
        {all.filter(p=>p.points.length===4&&(!p.label.startsWith('바닥')||floorMode==='manual')).map(p=><polygon key={p.label} points={p.points.map(v=>`${v.x*1000},${v.y*1000}`).join(' ')} fill="none" stroke={p.label.startsWith('바닥')?'#ffcf4a':'#36ed9c'} strokeWidth="4"/>)}
        {overlays.map((person,index)=>{const [x1,y1,x2,y2]=person.box;const points=person.keypoints||[];const label=person.poseLabel||person.label||'person';return <g key={person.track??index} aria-label={`${label} 관절 인식`}>
          <rect x={x1*1000} y={y1*1000} width={Math.max(0,x2-x1)*1000} height={Math.max(0,y2-y1)*1000} fill="none" stroke="#ffcf4a" strokeWidth="4"/>
          <text x={x1*1000} y={Math.max(18,y1*1000-8)} fill="#ffcf4a" stroke="#111" strokeWidth="3" paintOrder="stroke" fontSize="28">{`${label} ${Math.round(person.confidence*100)}%`}</text>
          {skeleton.map(([a,b])=>{const left=points[a],right=points[b];return left&&right&&left[2]>=.35&&right[2]>=.35?<line key={`${a}-${b}`} x1={left[0]*1000} y1={left[1]*1000} x2={right[0]*1000} y2={right[1]*1000} stroke="#38bdf8" strokeWidth="4"/>:null;})}
          {points.map((point,i)=>point[2]>=.35?<circle key={i} cx={point[0]*1000} cy={point[1]*1000} r="7" fill="#f472b6"/>:null)}
        </g>;})}
        {points.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="8" fill="#ffcf4a"/>)}
      </svg></div>}

      {!connection&&<div className="jetson-video-placeholder">오른쪽 연결 탭에서 젯슨을 연결하세요.</div>}
      {!visible&&<p>화면만 숨김 · 젯슨 분석과 알림 수신은 계속됩니다.</p>}
      <div className="camera-region-toolbar"><button type="button" disabled={!fresh||!videoReady||!visible||saving} onClick={()=>{setTarget('1');startDrawing();}}>침대 구역 다시 설정</button><button type="button" onClick={()=>setTab('beds')}>침대·바닥 구역 보정</button><button type="button" disabled={!fresh||!videoReady||!visible||saving} onClick={replaceFloor}>바닥 구역 다시 그리기</button><button type="button" disabled={!fresh||saving||floorMode==='disabled'} onClick={removeFloors}>바닥 구역 모두 제거</button><span> 침대 {beds.length}/{count}개 · 바닥 {floorMode==='disabled'?'사용 안 함':floor.length===4?`${1+extraFloors.length}개`:'설정 필요'}</span></div>
      <p aria-live="polite"><strong>{fresh&&videoReady?(status?.detections?.length?`사람 ${status.detections.length}명 인식됨 · 노란 상자와 관절을 표시`:'현재 사람 인식 없음'):'사람 인식 상태 확인 대기'}</strong></p>
      {status?.config?.floorMode==='auto'&&<p role="status">젯슨에 이전 자동 바닥 설정이 남아 있습니다. 바닥을 직접 그린 뒤 저장하세요. 기존 노란 영상 표시는 저장 후 바뀝니다.</p>}
      <p className="camera-setup-status" role="status">{message}</p>
      <p>초록 선은 침대, 노란 영역은 바닥입니다. 자동 바닥이 잘못 잡혔다면 직접 다시 그리거나 제거한 뒤 저장하세요. 저장 전까지 영상에는 기존 구역이 표시될 수 있습니다.</p>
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
          <h3>침대·바닥 구역</h3><p>침대와 바닥을 직접 지정하세요. 카메라가 움직였으면 각 구역의 모서리를 다시 확인하세요.</p><label>바닥 설정<select disabled={saving} value={floorMode} onChange={e=>{setSavedVersion(null);setFloorMode(e.target.value as 'manual'|'disabled');setTarget('1');setPicking(false);setPoints([]);}}><option value="manual">직접 지정하기</option><option value="disabled">바닥 구역 사용 안 함</option></select></label>
      <label>수정할 구역<select disabled={saving} value={target} onChange={e=>{setTarget(e.target.value);setPicking(false);setPoints([]);}}>{Array.from({length:count},(_,i)=><option key={i} value={String(i+1)}>침대 {i+1}</option>)}{floorMode==='manual'&&<option value="floor">바닥 1</option>}{floorMode==='manual'&&extraFloors.map((_,i)=><option key={`floor:${i}`} value={`floor:${i}`}>바닥 {i+2}</option>)}</select></label>
      {floorMode==='disabled'&&<p role="status">바닥 구역 사용 안 함 · 저장하면 자동 인식도 중단됩니다. 바닥 기반 낙상 판단은 바닥을 다시 설정할 때까지 판단 불가입니다.</p>}
      <button type="button" hidden={floorMode!=='manual'||!target.startsWith('floor')} disabled={saving} onClick={removeSelectedFloor}>선택한 바닥 구역 제거</button>
      <button type="button" hidden={floorMode!=='manual'} disabled={saving||extraFloors.length>=3||!fresh||!videoReady||!visible} onClick={()=>{setSavedVersion(null);setExtraFloors(old=>[...old,[]]);setTarget(`floor:${extraFloors.length}`);setPoints([]);setPicking(true);}}>바닥 구역 추가</button>
      <button type="button" disabled={saving||!videoReady||!fresh||!visible} onClick={startDrawing}>선택 구역 다시 그리기</button>
      {picking&&<><button type="button" disabled={!points.length} onClick={()=>setPoints(old=>old.slice(0,-1))}>마지막 점 취소</button><button type="button" onClick={()=>{setPicking(false);setPoints([]);setEditMessage('그리기를 취소했습니다. 기존 구역이 유지됩니다.');}}>그리기 취소</button></>}
      <p>{picking?`${target.startsWith('floor')?'바닥':`침대 ${target}`} · 같은 방향으로 모서리를 누르세요 · ${points.length}/4`:`침대 ${beds.length}/${count}개 · 바닥 ${floorMode==='disabled'?'사용 안 함':floor.length===4?`${1+extraFloors.length}개 지정`:'미지정'}`}</p>
      <button type="button" disabled={saving||!fresh||!videoReady||picking} onClick={()=>void save()}>수정값을 젯슨에 저장</button>
      <button type="button" disabled={!status||saving} onClick={()=>{if(status){resetDraft(status);setFloor([]);setExtraFloors([]);setFloorMode('disabled');setTarget('1');}setSavedVersion(null);setEditMessage('젯슨의 침대 구역만 불러왔습니다. 바닥은 불러오지 않았습니다. 저장 전까지 젯슨 영상에는 기존 노란 바닥이 남을 수 있습니다. 바닥을 다시 그리거나 제거 상태로 저장하세요.');}}>젯슨의 침대 구역 다시 불러오기</button>
      <p role="status">{savedVersion!==null?(fresh&&status?.configVersion===savedVersion&&status?.appliedVersion===savedVersion&&(status?.state==='active'||status?.config?.floorMode==='disabled')?(status?.config?.floorMode==='disabled'?'젯슨 바닥 구역 제거 적용 확인됨 · 바닥 기반 낙상 판단 중단':'젯슨 분석기에 새 구역 적용 확인됨'):`구역 저장 완료 · 분석 적용 대기 (버전 ${savedVersion})`):editMessage}</p>
      {fresh&&status?.state!=='active'&&<p>영상이 보이면 구역을 다시 설정할 수 있습니다. 분석 오류가 해결되기 전에는 낙상 판단이 재개되지 않습니다.</p>}
      <p>저장 버전 {status?.configVersion??0} · 젯슨 적용 버전 {status?.appliedVersion??0}. 두 값이 같고 분석 응답이 있어야 적용된 상태입니다.</p>
      {fresh&&status?.config?.roomId===roomId&&<p>{Object.entries(status.results).map(([id,result])=>`${id}구역: ${{normal:'정상',lying:'침대 밖 눕기',unknown:'판단 불가'}[result]||'판단 불가'}`).join(' / ')}</p>}

        </div>
        <div role="tabpanel" id={`${tabId}-analysis-panel`} aria-labelledby={`${tabId}-analysis`} hidden={tab!=='analysis'}>
          <h3>젯슨 분석 상태</h3>
          <p>{status?.models?.fusion==='required'&&activeModelSet&&['n','m'].includes(activeModelSet)&&status.models.classifier==='pose_classifier_final2.engine'?`필수 모델 3개 적용됨 · ${activeModelSet.toUpperCase()} 전이학습 Pose + ${activeModelSet.toUpperCase()} 전이학습 Detect + 팀장 TensorRT 분류기`:'필수 모델 3개 연결 확인 중'}</p>
          <p><strong>{fresh&&status?.state==='active'?'젯슨 분석 응답 수신':'판단 불가 · 연결/설정 확인 필요'}</strong></p>
          <p>세 모델의 누운 자세 결과와 침대 밖 바닥 구역 판정이 모두 일치한 상태가 3초 이어질 때 낙상 의심 사건을 만듭니다.</p>
          <div aria-live="polite">{fresh&&status?.state==='active'&&status.config?.roomId===roomId?Object.entries(status.results).map(([id,result])=><p key={id}><strong>침대 {id}: {({normal:'정상 자세',lying:'침대 밖 눕기 감지',unknown:'판단 불가'} as Record<string,string>)[result]}</strong>{result==='lying'&&status.holdSeconds?.[id]!==undefined?` · ${status.holdSeconds[id].toFixed(1)} / 3초`:''}</p>):<p>분석 응답을 기다리고 있습니다.</p>}</div>
          <p>시험: 노란 바닥 구역에 몸 전체가 보이게 천천히 누워 5~10초 유지하세요. ‘판단 불가’라면 가림·바닥 구역·카메라 각도를 확인하세요.</p>
          <button type="button" onClick={session.enableSound}>{sound?'알림음 허용됨':'알림음 켜기'}</button>
          <p>경고창과 허용한 알림음은 이 웹사이트를 열어 젯슨에 연결한 기기의 브라우저에서 실행됩니다.</p>
          <p>실제 사람을 이용한 최종 알림 시험은 아직 필요합니다. 천장 시점·심한 가림은 검증하지 않았습니다.</p>
        </div>
        <div role="tabpanel" id={`${tabId}-records-panel`} aria-labelledby={`${tabId}-records`} hidden={tab!=='records'}>
          <h3>이 젯슨의 사건</h3><p>최근 200건을 젯슨 메모리에 보관하며 재시작하면 사라집니다. 침대 구역은 파일에 저장됩니다.</p>
      <ul>{status?.events.filter(e=>e.roomId===roomId).slice().reverse().map(e=><li key={e.id}>{e.regionId}구역 · 낙상 의심 · {e.evidence?'3개 모델+구역+3초 확인 · ':''}{new Date(e.at).toLocaleString('ko-KR')} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e.id)}>직접 확인한 사건 표시</button>}</li>)}</ul>
          {!status?.events.length&&<p>수신된 사건이 없습니다.</p>}
        </div>
      </div>
      <div className="camera-setup-footer"><span>{videoReady?'실시간 영상 수신 중':'영상 연결 대기'}</span><button onClick={()=>setTab('analysis')}>분석 상태 보기 →</button></div>
    </div>
  </section>;
}
