'use client';
import {useEffect,useRef,useState} from 'react';
import {useJetsonSession,type Point,type Bed,type Status} from './JetsonSession';
import {validateEdgeStatus} from './edge-contract.mjs';

export default function JetsonEdge({roomId,count,visible,onAlert}:{roomId:string;count:number;visible:boolean;onAlert:()=>void}){
  const session=useJetsonSession();
  const {connection,status,image,fresh,message,sound,setMessage,request}=session;
  const [address,setAddress]=useState(connection?.origin||''),[key,setKey]=useState('');
  const [beds,setBeds]=useState<Bed[]>([]),[floor,setFloor]=useState<Point[]>([]),[target,setTarget]=useState('1'),[picking,setPicking]=useState(false),[points,setPoints]=useState<Point[]>([]),[saving,setSaving]=useState(false);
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
    if(!connection||!status||!fresh||!image||!draft.current)return;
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
  return <section className="phone-camera" aria-label="젯슨에서 분석하는 웹캠 연결">
    <h3>Jetson 영상·낙상 의심 연결</h3>
    <p>웹캠 → 젯슨의 YOLOv8-Pose 분석 → 이 화면의 영상·알림. 기본 침대 구역은 젯슨에 저장하고, 위치가 틀어졌을 때 이 화면에서 보정합니다.</p>
    <label>젯슨 연결 주소<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="https://장치이름.네트워크.ts.net" autoComplete="off"/></label>
    <label>장치 연결 키<input type="password" value={key} onChange={e=>setKey(e.target.value)} autoComplete="off"/></label>
    <details className="phone-connection-details">
      <summary>처음 연결하는 방법</summary>
      <ol style={{paddingLeft:20,fontSize:".85rem",lineHeight:1.7,overflowWrap:"anywhere"}}>
        <li>젯슨과 영상을 볼 컴퓨터에서 <strong>Tailscale</strong>을 켜세요.</li>
        <li>CareFlow 프로그램이 설치된 젯슨 터미널에서 <code>sudo tailscale serve --bg http://127.0.0.1:8765</code>를 실행하세요. 표시되는 <strong>https://…ts.net</strong> 주소를 위 주소 칸에 넣으세요. 이미 설정했다면 <code>tailscale serve status</code>로 확인할 수 있습니다.</li>
        <li>연결 키는 <strong>젯슨 프로그램을 처음 실행할 때 자동 생성</strong>됩니다. DB는 필요 없습니다. 젯슨 터미널에서 <code>cat ~/careflow-edge-20260914/device.key</code>를 실행해 나온 값을 위 키 칸에 붙여 넣으세요.</li>
        <li><strong>젯슨 연결</strong>을 누르면 연결된 웹캠 영상이 표시됩니다. 키는 채팅으로 보내지 말고, 붙여 넣은 뒤 다른 일반 글자를 복사해 클립보드를 비우세요.</li>
      </ol>
      <p>Tailscale에서 HTTPS 활성화를 요청하면 젯슨이 속한 네트워크의 관리자가 승인해야 합니다. 새로고침·로그아웃 후에는 다시 연결하세요.</p>
    </details>
    <button type="button" onClick={connect}>젯슨 연결</button>
    <button type="button" onClick={()=>{session.disconnect();setKey('');setSaving(false);}}>연결 종료</button>
    <button type="button" onClick={session.enableSound}>{sound?'알림음 허용됨':'알림음 켜기'}</button>
    <p role="status">{message}</p>
    {connection&&<>
      <p><strong>{fresh&&status?.state==='active'?'젯슨 분석 응답 수신':'판단 불가 · 연결/설정 확인 필요'}</strong> · 영상 {image?'수신 중':'없음'}</p>
      {visible&&image&&status&&<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{width:'100%',aspectRatio:`${status.width||640}/${status.height||360}`,touchAction:'none',background:'#111'}} role="img" aria-label="젯슨 웹캠과 침대 구역. 지정 시작 후 모서리 네 곳을 누르세요." onPointerDown={e=>{
        if(!picking||!fresh)return;const rect=e.currentTarget.getBoundingClientRect();const p={x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))};const next=[...points,p];setPoints(next);
        if(next.length===4){if(target==='floor')setFloor(next);else setBeds(old=>[...old.filter(b=>b.id!==target),{id:target,points:next}]);setPicking(false);setPoints([]);}
      }}>
        <image href={image} width="1000" height="1000" preserveAspectRatio="none"/>
        {all.filter(p=>p.points.length===4).map(p=><polygon key={p.label} points={p.points.map(v=>`${v.x*1000},${v.y*1000}`).join(' ')} fill="none" stroke={p.label==='바닥'?'#ffcf4a':'#36ed9c'} strokeWidth="4"/>)}
        {points.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="8" fill="#ffcf4a"/>)}
      </svg>}
      <p>측면 촬영에서 사용하세요. 천장 시점과 심한 가림은 이 규칙으로 검증하지 않았습니다. 영상 갱신과 알림 도착은 원격망 상태에 따라 늦어질 수 있습니다. 감지는 젯슨에서 독립적으로 계속합니다.</p>
      <p>젯슨 기본 구역: 침대 {beds.length}/{count}개 · 바닥 {floor.length===4?'저장됨':'설정 필요'}</p>
      <details className="phone-connection-details"><summary>침대·바닥 구역 보정</summary>
      <label>수정할 구역<select value={target} onChange={e=>{setTarget(e.target.value);setPicking(false);setPoints([]);}}>{Array.from({length:count},(_,i)=><option key={i} value={String(i+1)}>침대 {i+1}</option>)}<option value="floor">바닥</option></select></label>
      <button type="button" disabled={!image||!fresh||!visible} onClick={()=>{setPoints([]);setPicking(true);}}>네 모서리 지정 시작</button>
      <p>{picking?`같은 방향으로 모서리를 누르세요 · ${points.length}/4`:`침대 ${beds.length}/${count}개 · 바닥 ${floor.length===4?'지정됨':'미지정'}`}</p>
      <button type="button" disabled={saving||!fresh||!image||picking} onClick={()=>void save()}>수정값을 젯슨에 저장</button>
      <button type="button" disabled={!status} onClick={()=>{if(status)resetDraft(status);}}>젯슨의 구역 다시 불러오기</button>
      <p>저장 버전 {status?.configVersion??0} · 젯슨 적용 버전 {status?.appliedVersion??0}. 두 값이 같고 분석 응답이 있어야 적용된 상태입니다.</p>
      {fresh&&status?.config?.roomId===roomId&&<p>{Object.entries(status.results).map(([id,result])=>`${id}구역: ${{normal:'정상',lying:'침대 밖 눕기',unknown:'판단 불가'}[result]||'판단 불가'}`).join(' / ')}</p>}
      </details>
      <h4>이 젯슨의 사건</h4>
      <p>최근 200건을 실행 중인 젯슨 메모리에 보관합니다. 침대 구역은 젯슨 파일에 저장되고, 사건 기록은 재시작하면 사라집니다. PostgreSQL 영구 저장은 연결하지 않았습니다.</p>
      <ul>{status?.events.filter(e=>e.roomId===roomId).slice().reverse().map(e=><li key={e.id}>{e.regionId}구역 · 낙상 의심 · {new Date(e.at).toLocaleString('ko-KR')} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e.id)}>직접 확인한 사건 표시</button>}</li>)}</ul>
    </>}
    <p>연결 키는 이 화면 메모리에서만 사용합니다. 다른 사용자에게 공유하면 그 사용자도 영상 보기와 구역 변경이 가능합니다. 다른 메뉴로 이동해도 알림을 받습니다. 로그아웃·새로고침·웹사이트 종료 시 연결 키와 수신 상태가 지워집니다. 절전·백그라운드에서는 브라우저가 수신을 늦출 수 있습니다.</p>
  </section>;
}
