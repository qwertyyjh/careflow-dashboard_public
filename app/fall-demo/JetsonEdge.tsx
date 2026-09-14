'use client';
import {useEffect,useRef,useState,useId,type ReactNode} from 'react';
import {useJetsonSession,type Point,type Bed,type Status} from './JetsonSession';
import JetsonLiveVideo from './JetsonLiveVideo';
import {validateEdgeStatus} from './edge-contract.mjs';

export default function JetsonEdge({roomId,count,visible,onAlert,connectionControls}:{roomId:string;count:number;visible:boolean;onAlert:()=>void;connectionControls:ReactNode}){
  const session=useJetsonSession();
  const [tab,setTab]=useState('connection');const tabId=useId();
  const tabs=[['connection','연결'],['beds','침대'],['analysis','분석'],['records','기록']];
  const {connection,status,videoReady,fresh,message,sound,setMessage,request}=session;
  const [address,setAddress]=useState(connection?.origin||''),[key,setKey]=useState('');
  const [beds,setBeds]=useState<Bed[]>([]),[floor,setFloor]=useState<Point[]>([]),[target,setTarget]=useState('1'),[picking,setPicking]=useState(false),[points,setPoints]=useState<Point[]>([]),[saving,setSaving]=useState(false);
  // Synchronize this input with an authenticated, externally restored connection.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{if(connection)setAddress(connection.origin);else try{const saved=localStorage.getItem('careflow.jetson.address');if(saved)setAddress(saved);}catch{/* Storage unavailable. */}},[connection]);
  const draft=useRef<{bootId:string;captureId:string;version:number}|null>(null);
  const activeConnection=useRef(connection);
  useEffect(()=>{activeConnection.current=connection;return()=>{activeConnection.current=null;};},[connection]);
  function resetDraft(s:Status){
    const config=s.config?.roomId===roomId?s.config:null;
    setBeds(config?.beds||[]);setFloor(config?.floor||[]);setPoints([]);setPicking(false);
    draft.current={bootId:s.bootId,captureId:s.captureId,version:s.configVersion};
  }
  useEffect(()=>{session.setViewing(visible);return()=>session.setViewing(false);
    // The shared session continues receiving alerts when this view unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[visible]);
  useEffect(()=>{
    if(status&&(!draft.current||draft.current.bootId!==status.bootId||draft.current.captureId!==status.captureId))resetDraft(status);
    // Keep unsaved polygons until the camera identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[status?.bootId,status?.captureId,roomId]);
  useEffect(()=>{if(status?.events.some(e=>e.roomId===roomId&&!e.acknowledged))onAlert();},[status,roomId,onAlert]);
  function connect(){session.connect(address,key);setKey('');}
  async function save(){
    if(!connection||!status||!fresh||!videoReady||!draft.current)return;
    if(beds.length!==count||floor.length!==4){setMessage('모든 침대와 바닥의 네 모서리를 지정하세요.');return;}
    const current=connection;setSaving(true);
    try{
      const s:Status=validateEdgeStatus(await(await request('/config',{...draft.current,configVersion:draft.current.version,roomId,beds,floor,width:status.width,height:status.height},'PUT')).json());
      if(current!==activeConnection.current)return;resetDraft(s);setMessage('젯슨에 저장됨 · 분석기가 같은 버전을 적용하는지 확인 중');
    }catch(e){if(current===activeConnection.current)setMessage(e instanceof Error?e.message:'저장 실패');}finally{if(current===activeConnection.current)setSaving(false);}
  }
  async function ack(id:string){
    if(!connection||!status)return;
    try{await request('/ack',{id,bootId:status.bootId});setMessage('사건 확인 상태를 젯슨에 전달했습니다.');}catch(e){setMessage(e instanceof Error?e.message:'확인 전달 실패');}
  }
  const all=[...beds.map(b=>({label:`침대 ${b.id}`,points:b.points})),{label:'바닥',points:floor}];
  return <section className="phone-camera bed-analysis camera-workbench jetson-workbench" aria-label="젯슨에서 분석하는 웹캠 연결">
    <div className="camera-preview-pane">
      <div className="camera-preview-heading"><strong>{roomId}호 · {count}개 구역</strong><span>Jetson Nano · {videoReady?'실시간 영상':'영상 연결 대기'}</span></div>
      {visible&&connection&&<div style={{position:'relative',width:'100%',aspectRatio:`${status?.width||640}/${status?.height||360}`,background:'#111'}}>
      <JetsonLiveVideo visible={visible} captureId={status?.captureId||''} onReady={session.setVideoReady}/>
      <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{position:'absolute',inset:0,width:'100%',height:'100%',touchAction:'none',pointerEvents:picking?'auto':'none'}} role="img" aria-label="젯슨 침대와 바닥 구역" onPointerDown={e=>{
        if(!picking||!fresh)return;const rect=e.currentTarget.getBoundingClientRect();const p={x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))};const next=[...points,p];setPoints(next);
        if(next.length===4){if(target==='floor')setFloor(next);else setBeds(old=>[...old.filter(b=>b.id!==target),{id:target,points:next}]);setPicking(false);setPoints([]);}
      }}>
        {all.filter(p=>p.points.length===4).map(p=><polygon key={p.label} points={p.points.map(v=>`${v.x*1000},${v.y*1000}`).join(' ')} fill="none" stroke={p.label==='바닥'?'#ffcf4a':'#36ed9c'} strokeWidth="4"/>)}
        {points.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="8" fill="#ffcf4a"/>)}
      </svg></div>}

      {!connection&&<div className="jetson-video-placeholder">오른쪽 연결 탭에서 젯슨을 연결하세요.</div>}
      {!visible&&<p>화면만 숨김 · 젯슨 분석과 알림 수신은 계속됩니다.</p>}
      <div className="camera-region-toolbar"><button onClick={()=>setTab('beds')}>침대·바닥 구역 보정</button><span> 침대 {beds.length}/{count}개 · 바닥 {floor.length===4?'저장됨':'설정 필요'}</span></div>
      <p aria-live="polite"><strong>{fresh&&videoReady?(status?.detections?.length?`사람 ${status.detections.length}명 인식됨 · 영상의 노란 상자로 표시`:'현재 사람 인식 없음'):'사람 인식 상태 확인 대기'}</strong></p>
      <p className="camera-setup-status" role="status">{message}</p>
      <p>초록 선은 침대, 노란 선은 바닥입니다. 기본 구역은 젯슨에 저장되며 오른쪽 침대 탭에서 보정합니다.</p>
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
          <h3>침대 영역 설정</h3><p>젯슨에서 설정한 구역을 불러옵니다. 위치가 틀어졌을 때 네 모서리를 보정하세요.</p>
      <label>수정할 구역<select value={target} onChange={e=>{setTarget(e.target.value);setPicking(false);setPoints([]);}}>{Array.from({length:count},(_,i)=><option key={i} value={String(i+1)}>침대 {i+1}</option>)}<option value="floor">바닥</option></select></label>
      <button type="button" disabled={!videoReady||!fresh||!visible} onClick={()=>{setPoints([]);setPicking(true);}}>네 모서리 지정 시작</button>
      <p>{picking?`같은 방향으로 모서리를 누르세요 · ${points.length}/4`:`침대 ${beds.length}/${count}개 · 바닥 ${floor.length===4?'지정됨':'미지정'}`}</p>
      <button type="button" disabled={saving||!fresh||!videoReady||picking} onClick={()=>void save()}>수정값을 젯슨에 저장</button>
      <button type="button" disabled={!status} onClick={()=>{if(status)resetDraft(status);}}>젯슨의 구역 다시 불러오기</button>
      <p>저장 버전 {status?.configVersion??0} · 젯슨 적용 버전 {status?.appliedVersion??0}. 두 값이 같고 분석 응답이 있어야 적용된 상태입니다.</p>
      {fresh&&status?.config?.roomId===roomId&&<p>{Object.entries(status.results).map(([id,result])=>`${id}구역: ${{normal:'정상',lying:'침대 밖 눕기',unknown:'판단 불가'}[result]||'판단 불가'}`).join(' / ')}</p>}

        </div>
        <div role="tabpanel" id={`${tabId}-analysis-panel`} aria-labelledby={`${tabId}-analysis`} hidden={tab!=='analysis'}>
          <h3>젯슨 분석 상태</h3>
          <p>{status?.modelFile==='careflow_yolov8n-pose_best.pt'?'Colab 학습 모델 적용됨':status?.modelFile?'기본 Pose 모델 사용 중':'모델 연결 확인 중'}</p>
          <p><strong>{fresh&&status?.state==='active'?'젯슨 분석 응답 수신':'판단 불가 · 연결/설정 확인 필요'}</strong></p>
          <p>YOLOv8-Pose 분석은 젯슨에서 실행됩니다. 침대 밖 바닥에 누운 상태가 3초 이어지면 낙상 의심으로 알립니다.</p>
          <div aria-live="polite">{fresh&&status?.state==='active'&&status.config?.roomId===roomId?Object.entries(status.results).map(([id,result])=><p key={id}><strong>침대 {id}: {({normal:'정상 자세',lying:'침대 밖 눕기 감지',unknown:'판단 불가'} as Record<string,string>)[result]}</strong>{result==='lying'&&status.holdSeconds?.[id]!==undefined?` · ${status.holdSeconds[id].toFixed(1)} / 3초`:''}</p>):<p>분석 응답을 기다리고 있습니다.</p>}</div>
          <p>시험: 노란 바닥 구역에 몸 전체가 보이게 천천히 누워 5~10초 유지하세요. ‘판단 불가’라면 가림·바닥 구역·카메라 각도를 확인하세요.</p>
          <button type="button" onClick={session.enableSound}>{sound?'알림음 허용됨':'알림음 켜기'}</button>
          <p>실제 사람을 이용한 최종 알림 시험은 아직 필요합니다. 천장 시점·심한 가림은 검증하지 않았습니다.</p>
        </div>
        <div role="tabpanel" id={`${tabId}-records-panel`} aria-labelledby={`${tabId}-records`} hidden={tab!=='records'}>
          <h3>이 젯슨의 사건</h3><p>최근 200건을 젯슨 메모리에 보관하며 재시작하면 사라집니다. 침대 구역은 파일에 저장됩니다.</p>
      <ul>{status?.events.filter(e=>e.roomId===roomId).slice().reverse().map(e=><li key={e.id}>{e.regionId}구역 · 낙상 의심 · {new Date(e.at).toLocaleString('ko-KR')} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e.id)}>직접 확인한 사건 표시</button>}</li>)}</ul>
          {!status?.events.length&&<p>수신된 사건이 없습니다.</p>}
        </div>
      </div>
      <div className="camera-setup-footer"><span>{videoReady?'실시간 영상 수신 중':'영상 연결 대기'}</span><button onClick={()=>setTab('analysis')}>분석 상태 보기 →</button></div>
    </div>
  </section>;
}
