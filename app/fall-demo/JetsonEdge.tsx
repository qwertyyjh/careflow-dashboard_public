'use client';
import {useEffect,useRef,useState} from 'react';
import {announceFall} from './FallWarning';

type Point={x:number;y:number};
type Bed={id:string;points:Point[]};
type Config={roomId:string;beds:Bed[];floor:Point[];width:number;height:number;configVersion:number;captureId:string};
type EdgeEvent={id:string;sequence:number;roomId:string;regionId:string;at:number;acknowledged:boolean;configVersion:number};
type Status={bootId:string;captureId:string;width:number;height:number;config:Config|null;configVersion:number;appliedVersion:number;state:string;detail:string;results:Record<string,string>;events:EdgeEvent[];sequence:number;frameAgeMs:number|null};
type Connection={origin:string;key:string};

export default function JetsonEdge({roomId,count,visible,onAlert}:{roomId:string;count:number;visible:boolean;onAlert:()=>void}){
  const [address,setAddress]=useState(''),[key,setKey]=useState(''),[connection,setConnection]=useState<Connection|null>(null);
  const [status,setStatus]=useState<Status|null>(null),[message,setMessage]=useState('젯슨과 이 컴퓨터에서 Tailscale을 연결하세요.');
  const [image,setImage]=useState(''),[beds,setBeds]=useState<Bed[]>([]),[floor,setFloor]=useState<Point[]>([]),[target,setTarget]=useState('1'),[picking,setPicking]=useState(false),[points,setPoints]=useState<Point[]>([]),[saving,setSaving]=useState(false);
  const [sound,setSound]=useState(false),[fresh,setFresh]=useState(false);
  const audio=useRef<AudioContext|null>(null),seen=useRef(new Set<string>()),blob=useRef(''),generation=useRef(0),currentStatus=useRef<Status|null>(null);
  const draft=useRef<{bootId:string;captureId:string;version:number}|null>(null),callback=useRef(onAlert);
  useEffect(()=>{callback.current=onAlert;},[onAlert]);
  async function request(c:Connection,path:string,body?:unknown,method='POST'){
    const response=await fetch(c.origin+path,{method:body===undefined?'GET':method,credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:`Bearer ${c.key}`,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
    if(!response.ok){const result=await response.json().catch(()=>({error:'젯슨 응답 오류'}));throw Error(result.error||'젯슨 연결 실패');}
    return response;
  }
  function resetDraft(s:Status){
    const config=s.config?.roomId===roomId?s.config:null;
    setBeds(config?.beds||[]);setFloor(config?.floor||[]);setPoints([]);setPicking(false);
    draft.current={bootId:s.bootId,captureId:s.captureId,version:s.configVersion};
  }
  useEffect(()=>{
    if(!connection)return;
    let canceled=false,timer:ReturnType<typeof setTimeout>,frameTimer:ReturnType<typeof setTimeout>;
    const c=connection,lifecycle=generation;
    const clearImage=()=>{if(blob.current)URL.revokeObjectURL(blob.current);blob.current='';setImage('');};
    async function poll(){
      try{
        const s:Status=await(await request(c,'/status')).json();if(canceled)return;
        if(!Array.isArray(s.events)||!s.bootId||!Number.isInteger(s.configVersion))throw Error('젯슨 응답 형식이 다릅니다');
        const old=currentStatus.current;
        if(!old||old.bootId!==s.bootId||old.captureId!==s.captureId){resetDraft(s);seen.current.clear();clearImage();}
        currentStatus.current=s;setStatus(s);setFresh(true);
        setMessage(s.state==='active'?'젯슨 분석 응답 수신 중':s.detail||'분석 상태 확인 필요');
        for(const e of s.events){
          if(e.roomId!==roomId||e.acknowledged||seen.current.has(e.id))continue;
          seen.current.add(e.id);callback.current();
          announceFall({id:e.id,area:`${e.roomId}호 ${e.regionId}구역`,at:new Date(e.at).toISOString(),simulation:false});
          if(audio.current?.state==='running'){
            const o=audio.current.createOscillator(),g=audio.current.createGain();o.connect(g);g.connect(audio.current.destination);o.frequency.value=660;g.gain.value=.12;o.start();o.stop(audio.current.currentTime+.4);
          }
        }
      }catch(e){if(!canceled){setFresh(false);clearImage();setMessage(e instanceof Error?e.message:'연결 끊김');}}
      if(!canceled)timer=setTimeout(()=>void poll(),1000);
    }
    async function frame(){
      try{
        const response=await request(c,'/frame');const data=await response.blob();if(canceled)return;
        if(!data.type.startsWith('image/jpeg')||data.size>2000000)throw Error('영상 응답 오류');
        const next=URL.createObjectURL(data);if(blob.current)URL.revokeObjectURL(blob.current);blob.current=next;setImage(next);
      }catch{if(!canceled)clearImage();}
      if(!canceled)frameTimer=setTimeout(()=>void frame(),300);
    }
    void poll();void frame();
    return()=>{canceled=true;clearTimeout(timer);clearTimeout(frameTimer);lifecycle.current++;if(blob.current)URL.revokeObjectURL(blob.current);blob.current='';currentStatus.current=null;};
    // The connection and room form the lifetime of a device session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[connection,roomId]);
  useEffect(()=>()=>{void audio.current?.close();},[]);
  function connect(){
    try{
      const url=new URL(address.trim());
      if(url.protocol!=='https:'||!url.hostname.endsWith('.ts.net')||url.username||url.password||url.search||url.hash||url.port||url.pathname!=='/')throw Error('Tailscale Serve의 https://장치이름.…ts.net 주소를 입력하세요.');
      if(!/^[A-Za-z0-9_-]{43,128}$/.test(key))throw Error('젯슨의 장치 연결 키를 입력하세요.');
      generation.current++;currentStatus.current=null;setStatus(null);setImage('');setFresh(false);setConnection({origin:url.origin,key});setKey('');setMessage('연결 중…');
    }catch(e){setMessage(e instanceof Error?e.message:'주소 확인 필요');}
  }
  async function save(){
    if(!connection||!status||!fresh||!image||!draft.current)return;
    if(beds.length!==count||floor.length!==4){setMessage('모든 침대와 바닥의 네 모서리를 지정하세요.');return;}
    const gen=generation.current;setSaving(true);
    try{
      const s:Status=await(await request(connection,'/config',{...draft.current,configVersion:draft.current.version,roomId,beds,floor,width:status.width,height:status.height},'PUT')).json();
      if(gen!==generation.current)return;resetDraft(s);setStatus(s);setMessage('젯슨에 저장됨 · 분석기가 같은 버전을 적용하는지 확인 중');
    }catch(e){if(gen===generation.current)setMessage(e instanceof Error?e.message:'저장 실패');}finally{if(gen===generation.current)setSaving(false);}
  }
  async function ack(id:string){
    if(!connection||!status)return;
    try{await request(connection,'/ack',{id,bootId:status.bootId});setMessage('사건 확인 상태를 젯슨에 전달했습니다.');}catch(e){setMessage(e instanceof Error?e.message:'확인 전달 실패');}
  }
  const all=[...beds.map(b=>({label:`침대 ${b.id}`,points:b.points})),{label:'바닥',points:floor}];
  return <section className="phone-camera" aria-label="젯슨에서 분석하는 웹캠 연결">
    <h3>Jetson 영상·낙상 의심 연결</h3>
    <p>웹캠 → 젯슨의 YOLOv8-Pose 분석 → 이 화면의 영상·알림. 다른 와이파이에서도 Tailscale로 연결합니다.</p>
    <label>젯슨 연결 주소<input value={address} onChange={e=>setAddress(e.target.value)} placeholder="https://장치이름.네트워크.ts.net" autoComplete="off"/></label>
    <label>장치 연결 키<input type="password" value={key} onChange={e=>setKey(e.target.value)} autoComplete="off"/></label>
    <button type="button" onClick={connect}>젯슨 연결</button>
    <button type="button" onClick={()=>{generation.current++;setConnection(null);setStatus(null);setImage('');setFresh(false);setSaving(false);setKey('');setMessage('이 화면의 연결 종료 · 젯슨 분석은 계속됩니다.');}}>연결 종료</button>
    <button type="button" onClick={()=>{if(!audio.current)audio.current=new AudioContext();void audio.current.resume().then(()=>setSound(true)).catch(()=>setMessage('브라우저에서 소리를 허용하세요.'));}}>{sound?'알림음 허용됨':'알림음 켜기'}</button>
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
      <p>측면 촬영에서 사용하세요. 천장 시점과 심한 가림은 이 규칙으로 검증하지 않았습니다. 영상은 약 1~3장/초로 갱신하며 원격망 속도에 따라 느려질 수 있습니다.</p>
      <label>지정할 구역<select value={target} onChange={e=>{setTarget(e.target.value);setPicking(false);setPoints([]);}}>{Array.from({length:count},(_,i)=><option key={i} value={String(i+1)}>침대 {i+1}</option>)}<option value="floor">바닥</option></select></label>
      <button type="button" disabled={!image||!fresh||!visible} onClick={()=>{setPoints([]);setPicking(true);}}>네 모서리 지정 시작</button>
      <p>{picking?`같은 방향으로 모서리를 누르세요 · ${points.length}/4`:`침대 ${beds.length}/${count}개 · 바닥 ${floor.length===4?'지정됨':'미지정'}`}</p>
      <button type="button" disabled={saving||!fresh||!image||picking} onClick={()=>void save()}>구역을 젯슨에 저장</button>
      <button type="button" disabled={!status} onClick={()=>{if(status)resetDraft(status);}}>젯슨의 구역 다시 불러오기</button>
      <p>저장 버전 {status?.configVersion??0} · 젯슨 적용 버전 {status?.appliedVersion??0}. 두 값이 같고 분석 응답이 있어야 적용된 상태입니다.</p>
      {fresh&&status?.config?.roomId===roomId&&<p>{Object.entries(status.results).map(([id,result])=>`${id}구역: ${{normal:'정상',lying:'침대 밖 눕기',unknown:'판단 불가'}[result]||'판단 불가'}`).join(' / ')}</p>}
      <h4>이 젯슨의 사건</h4>
      <p>최근 200건을 실행 중인 젯슨 메모리에 보관합니다. 재시작하면 구역과 기록이 사라집니다. PostgreSQL 영구 저장은 연결하지 않았습니다.</p>
      <ul>{status?.events.filter(e=>e.roomId===roomId).slice().reverse().map(e=><li key={e.id}>{e.regionId}구역 · 낙상 의심 · {new Date(e.at).toLocaleString('ko-KR')} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e.id)}>직접 확인한 사건 표시</button>}</li>)}</ul>
    </>}
    <p>연결 키는 이 화면 메모리에서만 사용합니다. 다른 사용자에게 공유하면 그 사용자도 영상 보기와 구역 변경이 가능합니다. 웹사이트를 닫으면 이 화면의 알림 수신은 멈춥니다.</p>
  </section>;
}
