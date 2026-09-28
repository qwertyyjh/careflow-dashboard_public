'use client';

import {displayText} from '../display-text.mjs';
import {useEffect,useRef,useState,useId,type RefObject,type ReactNode} from 'react';
import type {PoseDetector,Keypoint} from '@tensorflow-models/pose-detection';
import {identityAuth} from '../identity-client';
import {roomLayout,validRoom,observeRoom,advanceRoom,globalBed,ROOM_RULE_VERSION} from './room-rules.mjs';
import {wardRegions} from './ward-scene.mjs';
import PinchPreview from './PinchPreview';
import {announceFall} from './FallWarning';
import {fallMediaRequest,fallRequest} from './api';
import {LocalClipBuffer} from './clips';
import ClipList from './ClipList';
import {FallEventList} from './BedAnalysis';
type Region={id:string;zone:{x:number;y:number;w:number;h:number};bed:{x:number;y:number}[]};
type Payload={eventId:string;sourceId:string;startedAt:string;detectedAt:string;eventType:string;ruleVersion:string};
type Pending={payload:Payload;owner:string;error:string;saved:boolean};
const labels:Record<string,string>={normal:'정상',lying:'침대 밖 눕기',unknown:'판단 불가'};
const defaultRegions=(count:number,view:string,simulation:boolean)=>simulation&&count>1?wardRegions(count):roomLayout(count,view).map(r=>({...r,bed:globalBed(r),zone:{x:0,y:0,w:1,h:1}}));
export default function RoomAnalysis({videoRef,sourceKey,count,roomId,simulation,jetson=false,view='ceiling',visible=true,children,connectionControls,onAlert,virtualScenes=[]}:{videoRef:RefObject<HTMLVideoElement|null>;sourceKey:string;count:number;roomId:string;simulation:boolean;jetson?:boolean;view?:string;visible?:boolean;children?:ReactNode;connectionControls?:ReactNode;onAlert?:()=>void;virtualScenes?:number[]}){
  const [regions,setRegions]=useState<Region[]>(()=>defaultRegions(count,view,simulation)),[selected,setSelected]=useState(0),[saved,setSaved]=useState(false),[accepted,setAccepted]=useState(false);
  const [picking,setPicking]=useState(false),[picked,setPicked]=useState<Array<{x:number;y:number}>>([]);
  const [modelSize,setModelSize]=useState(256),[metrics,setMetrics]=useState({ms:0,people:0});
  const [simulationMode,setSimulationMode]=useState<'rules'|'pixels'>('rules');
  const scenesRef=useRef(virtualScenes);useEffect(()=>{scenesRef.current=virtualScenes;},[virtualScenes]);
  const ruleSimulation=simulation&&count>1&&simulationMode==='rules';
  const [active,setActive]=useState(false),[loading,setLoading]=useState(false),[message,setMessage]=useState('구역마다 침대와 주변 바닥을 확인하고 저장하세요.');
  const [results,setResults]=useState<Array<{id:string;observation:string;elapsed:number}>>([]),[pending,setPending]=useState<Pending[]>([]),[clipStatus,setClipStatus]=useState(''),[refresh,setRefresh]=useState(0);
  const canvas=useRef<HTMLCanvasElement>(null),detector=useRef<PoseDetector|null>(null),config=useRef(regions),generation=useRef(0),unlock=useRef<(()=>void)|null>(null),states=useRef({}),points=useRef<Keypoint[]>([]),buffer=useRef<LocalClipBuffer|null>(null),live=useRef(true),eventWrites=useRef(new Map<string,Promise<boolean>>());
  const selectedRegion=regions[Math.min(selected,regions.length-1)];
  const editingPoints=useRef<{x:number;y:number}[]>([]);useEffect(()=>{editingPoints.current=picking?picked.map(p=>({x:selectedRegion.zone.x+p.x*selectedRegion.zone.w,y:selectedRegion.zone.y+p.y*selectedRegion.zone.h})):[];},[picked,picking,selectedRegion]);
  useEffect(()=>{const report=()=>window.dispatchEvent(new CustomEvent('careflow-analysis',{detail:{roomId,active,status:message}}));report();const timer=setInterval(report,2000);return()=>{clearInterval(timer);window.dispatchEvent(new CustomEvent('careflow-analysis',{detail:{roomId,active:false,status:'분석 화면 종료'}}));};},[roomId,active,message]);
  function stop(text='분석 중지') {generation.current++;unlock.current?.();unlock.current=null;setActive(false);setLoading(false);setMessage(text);}
  useEffect(()=>{config.current=regions;},[regions]);
  useEffect(()=>{const lifecycle=generation;live.current=true;return()=>{live.current=false;lifecycle.current++;unlock.current?.();detector.current?.dispose();detector.current=null;};},[]);
  useEffect(()=>{
    const lifecycle=generation;
    stop('입력이 바뀌었습니다. 침대 구역을 다시 확인하세요.');setRegions(defaultRegions(count,view,simulation));setSelected(0);setSaved(false);setAccepted(false);setResults([]);points.current=[];
    const v=videoRef.current;if(!v)return;
    const b=new LocalClipBuffer(v);buffer.current=b;
    const interrupt=()=>stop('영상이 중단되었습니다. 다시 연결하고 시작하세요.');
    const hidden=()=>{if(document.hidden)interrupt();};
    for(const event of ['pause','ended','emptied','seeking','error'])v.addEventListener(event,interrupt);
    document.addEventListener('visibilitychange',hidden);
    return()=>{b.stop();buffer.current=null;lifecycle.current++;unlock.current?.();unlock.current=null;for(const event of ['pause','ended','emptied','seeking','error'])v.removeEventListener(event,interrupt);document.removeEventListener('visibilitychange',hidden);};
  },[sourceKey,count,view,videoRef,simulation]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    function draw(){const c=canvas.current,v=videoRef.current,ctx=c?.getContext('2d');if(c&&ctx&&v&&v.readyState>=2){
      if(c.width!==v.videoWidth||c.height!==v.videoHeight){c.width=v.videoWidth;c.height=v.videoHeight;}ctx.clearRect(0,0,c.width,c.height);ctx.lineWidth=Math.max(2,c.width/400);
      config.current.forEach(r=>{const z=r.zone;const first=r.bed[0];ctx.fillStyle='#062a38';ctx.font='bold 16px sans-serif';ctx.fillText(`${r.id}구역`,(z.x+first.x*z.w)*c.width,(z.y+first.y*z.h)*c.height-8);ctx.strokeStyle='#34d399';ctx.beginPath();r.bed.forEach((p,i)=>{const x=(z.x+p.x*z.w)*c.width,y=(z.y+p.y*z.h)*c.height;if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.closePath();ctx.stroke();});
      ctx.fillStyle='#fbbf24';points.current.filter(k=>(k.score||0)>=.35).forEach(k=>{ctx.beginPath();ctx.arc(k.x,k.y,3,0,7);ctx.fill();});
      editingPoints.current.forEach((p,i)=>{ctx.fillStyle='#fb923c';ctx.beginPath();ctx.arc(p.x*c.width,p.y*c.height,Math.max(5,c.width/150),0,7);ctx.fill();ctx.fillStyle='#111827';ctx.font=`bold ${Math.max(16,c.width/55)}px sans-serif`;ctx.fillText(String(i+1),p.x*c.width+10,p.y*c.height-10);});
    }timer=setTimeout(draw,200);}draw();return()=>clearTimeout(timer);
  },[videoRef]);
  function edit(region:Region){stop('구역 변경: 저장 후 다시 시작하세요.');setSaved(false);setRegions(rs=>rs.map((r,i)=>i===selected?region:r));}
  const storageKey=`careflow-room-v1:${identityAuth?.currentUser?.uid||'local'}:${roomId}:${sourceKey.split(':').slice(0,2).join(':')}:${view}:${count}`;
  function save(){if(!validRoom(regions)){setMessage('바닥 구역이 겹치거나 침대 네 점이 올바르지 않습니다.');return;}const v=videoRef.current;if(!v?.videoWidth){setMessage('영상을 먼저 연결하세요.');return;}try{localStorage.setItem(storageKey,JSON.stringify({regions,width:v.videoWidth,height:v.videoHeight}));setSaved(true);setMessage('이 촬영 기기에 구역 저장 완료');}catch{setMessage('구역 저장 실패');}}
  async function send(payload:Payload,uid:string):Promise<boolean>{try{if(identityAuth?.currentUser?.uid!==uid)throw Error('계정이 달라 전송 중지');await fallRequest('/events',payload);if(live.current){setPending(ps=>ps.map(p=>p.payload.eventId===payload.eventId?{...p,saved:true,error:''}:p));setRefresh(n=>n+1);}return true;}catch(e){if(live.current)setPending(ps=>ps.map(p=>p.payload.eventId===payload.eventId?{...p,error:e instanceof Error?e.message:'저장 실패'}:p));return false;}}
  async function start(local:boolean){
    const v=videoRef.current;if(!v||v.readyState<2||v.paused){setMessage('재생 중인 카메라가 필요합니다.');return;}if(!saved||!accepted||!validRoom(regions))return;
    const gen=++generation.current,uid=identityAuth?.currentUser?.uid||'',width=v.videoWidth,height=v.videoHeight,snapshot=config.current,session=crypto.randomUUID();
    setLoading(true);states.current={};
    try{
      if(!local)await fallRequest('/status');if(gen!==generation.current)return;
      if(!navigator.locks)throw Error('이 브라우저는 분석 중복 방지를 지원하지 않습니다.');
      const locked=await new Promise<boolean>(resolve=>{void navigator.locks.request('careflow-pc-analysis',{ifAvailable:true},async lock=>{if(!lock){resolve(false);return;}await new Promise<void>(release=>{unlock.current=release;resolve(true);});});});
      if(gen!==generation.current){unlock.current?.();unlock.current=null;return;}if(!locked)throw Error('다른 창에서 이미 감지 중입니다.');
      if(!ruleSimulation&&!detector.current){setMessage('다인용 MoveNet 모델 준비 중');const tf=await import('@tensorflow/tfjs-core');await import('@tensorflow/tfjs-backend-webgl');await tf.setBackend('webgl');await tf.ready();const pd=await import('@tensorflow-models/pose-detection/dist/movenet/detector');const loaded=await pd.load({modelType:'MultiPose.Lightning',enableTracking:true,enableSmoothing:false,multiPoseMaxDimension:modelSize});if(!live.current){loaded.dispose();return;}detector.current=loaded;}
      if(gen!==generation.current)return;
      setActive(true);setLoading(false);setMessage(ruleSimulation?'규칙 시뮬레이션 중 · 선택한 자세로 3초·중복 방지 규칙을 시험합니다. AI 인식 시험이 아닙니다.':local?'이 기기에서만 감지 중 · 서버 전송 안 함':'감지 중 · 새 알림을 서버로 전송');
      let media=-1,lastFrame=performance.now();
      async function step(){
        if(gen!==generation.current)return;
        try{
          if(!v||v.paused||v.ended||document.hidden||v.playbackRate!==1||v.videoWidth!==width||v.videoHeight!==height||(identityAuth?.currentUser?.uid||'')!==uid){stop('영상·계정 상태가 바뀌어 분석 중지');return;}
          const now=performance.now();
          if(media===v.currentTime||v.readyState<2){if(now-lastFrame>750){states.current=advanceRoom(states.current,snapshot.map(r=>({id:r.id,observation:'unknown',track:null})),now).state;setResults(snapshot.map(r=>({id:r.id,observation:'unknown',elapsed:0})));}if(now-lastFrame>3000){stop('카메라 영상이 끊겼습니다.');return;}}
          else {
            media=v.currentTime;lastFrame=now;
            const poses=ruleSimulation?[]:await detector.current!.estimatePoses(v,{flipHorizontal:false},now);
            if(gen!==generation.current)return;
            setMetrics({ms:Math.round(performance.now()-now),people:poses.length});
            points.current=poses.flatMap(p=>p.keypoints);
            const observations=ruleSimulation?snapshot.map((r,i)=>({id:r.id,observation:scenesRef.current.length===count?(scenesRef.current[i]>=5?'lying':'normal'):'unknown',track:i+1})):performance.now()-now>750?snapshot.map(r=>({id:r.id,observation:'unknown',track:null})):observeRoom(poses,snapshot,width,height);
            const outcome=advanceRoom(states.current,observations,performance.now());states.current=outcome.state;setResults(outcome.results);
            if(!ruleSimulation)setMessage(performance.now()-now>750?'처리가 느려 판단을 보류했습니다. 감지 간격 0.75초 이내 실물 검증이 필요합니다.':local?'AI 분석 중 · 서버 전송 안 함':'AI 분석 중 · 새 알림 서버 전송');
            const fires=outcome.results.filter(r=>r.fire);
            const eventTime=Date.now();
            fires.forEach((r,i)=>{const payload={eventId:crypto.randomUUID(),sourceId:`${simulation?'virtualroom':jetson?'jetson':'room'}:${roomId}:${r.id}:${session}`,startedAt:new Date(eventTime-3000).toISOString(),detectedAt:new Date(eventTime).toISOString(),eventType:'fall_suspected',ruleVersion:ROOM_RULE_VERSION};
              announceFall({id:payload.eventId,area:`${roomId}호 ${r.id}구역`,simulation,at:payload.detectedAt});onAlert?.();
              setPending(ps=>[{payload,owner:uid,saved:false,error:local?'로컬 시험 · 서버 저장 안 함':''},...ps].slice(0,200));
              if(i===0)buffer.current?.capture(payload.eventId,uid,payload.detectedAt,performance.now(),(text,clip)=>{if(live.current){setClipStatus(text);setRefresh(n=>n+1);}if(clip&&!local)void (async()=>{if(!await eventWrites.current.get(payload.eventId))throw new Error('낙상 알림 DB 저장이 완료되지 않아 미디어를 연결하지 못했습니다.');await Promise.all([fallMediaRequest(clip.id,'gif',clip.gif!),fallMediaRequest(clip.id,'mp4',clip.blob)]);if(live.current)setClipStatus('Cloud SQL 저장 완료 · 다른 PC·Mac에서 GIF·MP4 확인 가능');})().catch(e=>{if(live.current)setClipStatus(e instanceof Error?e.message:'미디어 DB 저장 실패');});},`${roomId}호 · ${fires.map(f=>f.id).join(', ')}구역 (한 카메라 공동 영상)`);
              if(!local)eventWrites.current.set(payload.eventId,send(payload,uid));
            });
          }
        }catch(e){stop(e instanceof Error?e.message:'다인 분석 실패');return;}
        if(gen===generation.current)setTimeout(()=>void step(),120);
      }void step();
    }catch(e){if(gen===generation.current)stop(e instanceof Error?e.message:'분석 시작 실패');}
  }
  const [setupTab,setSetupTab]=useState('connection');
  const tabId=useId();
  const tabs=[['connection','연결'],['region','침대'],['simulation','시연'],['analysis','분석'],['records','기록']];
  return <section className="bed-analysis camera-workbench" aria-label="다인실 구역 분석">
    <div className="camera-preview-pane">
      <div className="camera-preview-heading"><strong>{roomId}호 · {count}개 구역</strong><span>{displayText(simulation?'SAMPLE 영상':'카메라 입력')} · {saved?'구역 저장됨':'구역 저장 필요'}</span></div>
    <PinchPreview resetKey={sourceKey+count} onTap={(x,y)=>{if(!picking)return;const z=selectedRegion.zone,p={x:(x-z.x)/z.w,y:(y-z.y)/z.h};const next=[...picked,p];setPicked(next);if(next.length===4){edit({...selectedRegion,bed:next});setPicking(false);setMessage('침대 네 점을 지정했습니다. 다른 구역도 확인한 뒤 저장하세요.');}}}><video ref={videoRef} muted playsInline className="camera-analysis-video" style={{visibility:visible?'visible':'hidden'}} aria-label="브라우저 카메라 화면"/><canvas ref={canvas} width={640} height={360} className={`bed-canvas${picking?' editing':''}`} style={{visibility:visible?'visible':'hidden'}} aria-label="다인실 침대 및 바닥 영역"/></PinchPreview>

      {!visible&&<p className="camera-muted-notice">화면만 숨김 · 영상 연결과 감지 처리는 유지됩니다.</p>}
      <div className="camera-region-toolbar">
    <div className="bed-buttons">{regions.map((r,i)=><button key={r.id} aria-pressed={selected===i} onClick={()=>{setSelected(i);setPicking(false);setPicked([]);}}>{r.id}구역</button>)}<button disabled={active||loading} onClick={()=>{stop('선택한 구역 안에서 침대 네 모서리를 둘레 순서로 누르세요.');setPicking(true);setPicked([]);setSaved(false);}}>선택 구역 침대 직접 지정</button>{picking&&<span>침대 점 {picked.length}/4</span>}</div>
    <div className="bed-buttons"><button disabled={active||loading} onClick={save}>구역 확인·저장</button><button disabled={active||loading} onClick={()=>{try{const data=JSON.parse(localStorage.getItem(storageKey)||'null');if(!validRoom(data.regions)||data.regions.length!==count||data.width!==videoRef.current?.videoWidth||data.height!==videoRef.current?.videoHeight)throw Error();setRegions(data.regions);setSaved(true);setMessage('저장 영역 불러옴 · 실제 침대 위치 확인 필요');}catch{setMessage('현재 입력과 맞는 저장 영역이 없습니다.');}}}>저장 영역 불러오기</button></div>

      </div>
      <p className="camera-setup-status" role="status">{displayText(message)}</p>
      <p className="camera-preview-help">① 침대 네 모서리 지정 → ② 구역 저장 → ③ 분석 탭에서 시작</p>
    </div>
    <div className="camera-settings-pane">
      <div className="camera-setup-tabs" role="tablist" aria-label="카메라 설정">
        {tabs.map(([id,label],i)=><button key={id} id={`${tabId}-${id}`} type="button" role="tab" aria-selected={setupTab===id} aria-controls={`${tabId}-${id}-panel`} tabIndex={setupTab===id?0:-1} onClick={()=>setSetupTab(id)} onKeyDown={e=>{let next=i;if(e.key==='ArrowRight')next=(i+1)%tabs.length;else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;e.preventDefault();setSetupTab(tabs[next][0]);(e.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();}}>{displayText(label)}</button>)}
      </div>
      <div className="camera-tab-body">
        <div role="tabpanel" id={`${tabId}-connection-panel`} aria-labelledby={`${tabId}-connection`} hidden={setupTab!=='connection'} tabIndex={0}>
          <h3>영상 연결</h3><p>영상 종류와 촬영 방향을 선택하세요.</p>{displayText(connectionControls)}
        </div>
        <div role="tabpanel" id={`${tabId}-region-panel`} aria-labelledby={`${tabId}-region`} hidden={setupTab!=='region'} tabIndex={0}>
          <h3>침대 영역 설정</h3><p>미리보기에서 구역을 선택하고 침대의 네 모서리를 차례로 누르세요. 초록 선을 확인한 뒤 저장하세요.</p>
    <details><summary>좌표로 세밀하게 조절</summary><div className="bed-buttons">{regions.map((r,i)=><button key={r.id} aria-pressed={selected===i} onClick={()=>setSelected(i)}>{r.id}구역</button>)}</div>
      <p>침대 네 점을 둘레 순서로 입력합니다. 0은 화면 왼쪽/위, 1은 오른쪽/아래입니다. 화면에서 네 번 눌러 지정할 수도 있습니다.</p><div className="room-coordinates">{selectedRegion.bed.map((p,i)=>(['x','y'] as const).map(k=><label key={`${i}${k}`}>침대 점 {displayText(i+1)} {displayText(k)}<input type="number" min="0" max="1" step="0.01" value={p[k]} onChange={e=>edit({...selectedRegion,bed:selectedRegion.bed.map((q,j)=>j===i?{...q,[k]:Number(e.target.value)}:q)})}/></label>))}</div>
    </details>

          <p>침대 밖 사람은 가장 가까운 구역에 연결합니다. 두 침대 사이 또는 한 구역에 여러 사람이 있으면 판단을 보류합니다. 환자 신원을 알아내는 기능은 아닙니다.</p>
        </div>
        <div role="tabpanel" id={`${tabId}-simulation-panel`} aria-labelledby={`${tabId}-simulation`} hidden={setupTab!=='simulation'} tabIndex={0}>
          {displayText(children)}{!simulation&&<p>영상을 선택하면 가상 자세와 발표 순서를 시험할 수 있습니다.</p>}
        </div>
        <div role="tabpanel" id={`${tabId}-analysis-panel`} aria-labelledby={`${tabId}-analysis`} hidden={setupTab!=='analysis'} tabIndex={0}>
          <h3>분석 시작·결과</h3>
    {simulation&&count>1&&<label>가상 시험 방식<select value={simulationMode} disabled={active||loading} onChange={e=>setSimulationMode(e.target.value as 'rules'|'pixels')}><option value="rules">규칙 시뮬레이션 · AI 인식 아님</option><option value="pixels">모형 영상 AI 분석 · 실험</option></select><p>규칙 시뮬레이션은 선택한 자세를 정답으로 사용합니다. 침대 좌표·사람 인식 정확도는 시험하지 않습니다. 실제 카메라는 항상 MoveNet으로 분석합니다.</p></label>}
    <label>분석 크기<select value={modelSize} disabled={active||loading} onChange={e=>{detector.current?.dispose();detector.current=null;setModelSize(Number(e.target.value));}}><option value={256}>256 · 속도 우선</option><option value={384}>384 · 중간</option><option value={512}>512 · 작은 사람 보기, 더 느림</option></select></label>
    {simulation&&<button onClick={()=>announceFall({id:crypto.randomUUID(),area:`${roomId}호 ${selectedRegion.id}구역`,simulation:true,at:new Date().toISOString()})}>경고 표시만 시험 · AI 판정 아님</button>}
    <label className="bed-agreement"><input type="checkbox" checked={accepted} disabled={active||loading} onChange={e=>setAccepted(e.target.checked)}/>침대 위 눕기·앉기와 밖에서 서기는 정상, 밖에서 누운 모습 3초는 낙상 의심입니다. 자세·가림에 따른 실제 시험이 필요합니다.</label>
    <div className="bed-buttons"><button className="primary-button" disabled={!saved||!accepted||active||loading} onClick={()=>void start(simulation)}>{displayText(loading?'준비 중…':ruleSimulation?'다인실 규칙 시뮬레이션 시작':simulation?'다인실 가상 AI 분석 시작':'감지·서버 알림 시작')}</button>{!simulation&&<button disabled={!saved||!accepted||active||loading} onClick={()=>void start(true)}>로컬 시험</button>}<button disabled={!active&&!loading} onClick={()=>stop()}>분석 종료</button></div>
    {!ruleSimulation&&<p>이번 화면에서 찾은 사람: {displayText(metrics.people)}명 · 분석 소요: {displayText(metrics.ms)}ms</p>}<div className="room-result-grid">{regions.map(r=>{const result=results.find(x=>x.id===r.id);return <div key={r.id}><strong>{r.id}구역</strong><span>{displayText(labels[result?.observation||'unknown'])} · {displayText(((result?.elapsed||0)/1000).toFixed(1))}초</span></div>;})}</div>

          <details><summary>분석 중 주의사항</summary><p>이 기기의 Chromium 창을 열어 두세요. 화면 잠금·절전·다른 브라우저 탭 이동·영상 끊김 때 분석이 멈춥니다. 이 설정 탭을 바꾸거나 화면만 숨겨도 분석은 유지됩니다.</p></details>
        </div>
        <div role="tabpanel" id={`${tabId}-records-panel`} aria-labelledby={`${tabId}-records`} hidden={setupTab!=='records'} tabIndex={0}>
    {pending.length>0&&<ul>{pending.map(p=><li key={p.payload.eventId}>{displayText(p.payload.sourceId.split(':')[2])}구역 · {displayText(p.saved?'서버 저장 완료':p.error||'전송 중')}{!p.saved&&!p.error.startsWith('로컬')&&<button onClick={()=>void send(p.payload,p.owner)}>재전송</button>}</li>)}</ul>}
    {clipStatus&&<p role="status">{displayText(clipStatus)} · 같은 순간의 여러 알림은 영상 하나를 공유합니다.</p>}<ClipList refreshKey={refresh}/>{!simulation&&<FallEventList refreshKey={refresh}/>}
        </div>
      </div>
      <div className="camera-setup-footer"><span className={active?'is-active':''}>{displayText(active?'● 분석 중':loading?'준비 중…':'분석 대기')}</span><button type="button" onClick={()=>setSetupTab('analysis')}>분석 설정 보기 →</button></div>
    </div>
  </section>;
}
