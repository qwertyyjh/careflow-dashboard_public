'use client';
import {useEffect,useRef,useState,type RefObject,type ReactNode} from 'react';
import {identityAuth} from '../identity-client';
import {advance,classifyPose,initialState,validRegion,RULE_VERSION} from './rules.mjs';
import ClipList from './ClipList';
import {LocalClipBuffer,type Clip} from './clips';
import {fallMediaRequest,fallRequest,getFallMedia} from './api';
import {estimateFullFrame} from './inference';
import {useViewGesture} from './useViewGesture';
import {announceFall} from './FallWarning';
import {areaFromSource} from './room-rules.mjs';
import type {PoseDetector,Keypoint} from '@tensorflow-models/pose-detection';

type Point={x:number;y:number};
type EventPayload={eventId:string;sourceId:string;startedAt:string;detectedAt:string;eventType:string;ruleVersion:string};
type Pending={payload:EventPayload;saved:boolean;error:string};
const labels:Record<string,string>={normal:'정상 자세',lying:'침대 밖 눕기',unknown:'판단 불가'};

export function FallEventList({refreshKey=0}:{refreshKey?:number}) {
  const [events,setEvents]=useState<Array<{event_id:string;source_id:string;detected_at:string;acknowledged_at:string|null;has_gif?:boolean;has_mp4?:boolean;has_skeleton_gif?:boolean;has_skeleton_mp4?:boolean}>>([]);
  const [error,setError]=useState('');
  const [refreshing,setRefreshing]=useState(false);
  const [pendingMedia,setPendingMedia]=useState('');
  const [pendingAck,setPendingAck]=useState('');
  const [media,setMedia]=useState<{kind:'gif'|'mp4';variant:'original'|'skeleton';url:string;id:string}|null>(null);
  useEffect(()=>()=>{if(media)URL.revokeObjectURL(media.url);},[media]);
  async function openMedia(id:string,kind:'gif'|'mp4',variant:'original'|'skeleton'='original'){setPendingMedia(`${id}:${kind}:${variant}`);setError('');try{const blob=await getFallMedia(id,kind,variant);setMedia({kind,id,variant,url:URL.createObjectURL(blob)});}catch(e){setError(e instanceof Error?e.message:'미디어 조회 실패');}finally{setPendingMedia('');}}
  async function load(){setRefreshing(true);try{const data=await fallRequest('/events');setEvents(data.events);setError('');}catch(e){setError(e instanceof Error?e.message:'조회 실패');}finally{setRefreshing(false);}}
  useEffect(()=>{let canceled=false;queueMicrotask(()=>{if(!canceled)void load();});return()=>{canceled=true;};},[refreshKey]); // No polling, SSE, or background requests.
  useEffect(()=>{const updated=()=>void load();window.addEventListener('careflow-fall-media-saved',updated);return()=>window.removeEventListener('careflow-fall-media-saved',updated);},[]);
  async function ack(id:string){setPendingAck(id);setError('');try{await fallRequest(`/events/${id}/acknowledge`,{});setEvents(items=>items.map(item=>item.event_id===id?{...item,acknowledged_at:new Date().toISOString()}:item));}catch(e){setError(e instanceof Error?e.message:'확인 실패');}finally{setPendingAck('');}}
  return <section className="panel bed-events" aria-label="PC 분석 알림 기록">
    <div className="panel-head"><h3>PC 분석 알림 기록</h3><button type="button" disabled={refreshing} onClick={()=>void load()}>{refreshing?'새로고침 중…':'새로고침'}</button></div>
    <p>Google Cloud에 저장된 낙상 의심 알림입니다. 원본과 스켈레톤 영상을 각각 보고 다운로드할 수 있습니다.</p>
    {error&&<p role="status">{error}</p>}{!error&&!events.length&&<p>저장된 알림이 없습니다.</p>}
    <ul>{events.map(e=><li key={e.event_id}>
      <strong>{areaFromSource(e.source_id)} 낙상 의심 · {e.acknowledged_at?'확인 완료':'확인 필요'}</strong>
      <span>{e.source_id.startsWith("virtual:")?"가상 AI 시연 · ":""}{new Date(e.detected_at).toLocaleString('ko-KR')}</span>
      {(['original','skeleton'] as const).map(variant=>(['gif','mp4'] as const).map(kind=>
        (variant==='original'?e[`has_${kind}`]:e[`has_skeleton_${kind}`])&&<button key={`${variant}:${kind}`} type="button" disabled={!!pendingMedia} onClick={()=>void openMedia(e.event_id,kind,variant)}>
          {variant==='original'?'원본':'스켈레톤'} {kind.toUpperCase()} {pendingMedia===`${e.event_id}:${kind}:${variant}`?'불러오는 중…':'보기'}
        </button>))}
      <button type="button" disabled={!!pendingAck||!!e.acknowledged_at} onClick={()=>void ack(e.event_id)}>{pendingAck===e.event_id?'확인 중…':e.acknowledged_at?'확인 완료':'확인'}</button>
      {media?.id===e.event_id&&<div>
        <p>{media.variant==='original'?'원본 영상':'스켈레톤 영상 · Mac에서 재분석하고 젯슨의 관절선·색상으로 표시했습니다. 당시 젯슨 좌표와 다를 수 있으며, 인식하지 못한 관절은 표시하지 않습니다.'}</p>
        {media.kind==='gif'?<img src={media.url} alt={`${media.variant==='original'?'원본':'스켈레톤'} 낙상 전후 GIF`}/>:<video key={media.url} src={media.url} controls playsInline aria-label={`${media.variant==='original'?'원본':'스켈레톤'} 낙상 전후 MP4`}/>}
        <a href={media.url} download={`careflow-fall-${media.id}-${media.variant}.${media.kind}`}>{media.variant==='original'?'원본':'스켈레톤'} {media.kind.toUpperCase()} 다운로드</a>
      </div>}
    </li>)}</ul>
  </section>;
}

export default function BedAnalysis({videoRef,sourceKey,visible=true,onAlert,simulation=false,simulationView="ceiling",onViewDrag,children}:{videoRef:RefObject<HTMLVideoElement|null>;sourceKey:string;visible?:boolean;onAlert?:()=>void;simulation?:boolean;simulationView?:"ceiling"|"side"|"side-reverse";onViewDrag?:(dx:number,dy:number)=>void;children?:ReactNode}) {
  const canvas=useRef<HTMLCanvasElement>(null), detector=useRef<PoseDetector|null>(null);
  const inferenceCanvas=useRef<HTMLCanvasElement|null>(null);
  const running=useRef(false),generation=useRef(0),temporal=useRef(initialState()),pointsRef=useRef<Point[]>([]);
  const keypoints=useRef<Keypoint[]>([]),lastMedia=useRef(-1),lastFrame=useRef(0),startWall=useRef(0),owner=useRef('');
  const unlock=useRef<(()=>void)|null>(null),mounted=useRef(true),lastFire=useRef(0);
  const [points,setPoints]=useState<Point[]>([]),[editing,setEditing]=useState(false),[active,setActive]=useState(false),[loading,setLoading]=useState(false);
  const [message,setMessage]=useState('영상을 연결한 뒤 침대 네 모서리를 순서대로 지정하세요.');
  const [pose,setPose]=useState('unknown'),[elapsed,setElapsed]=useState(0),[ready,setReady]=useState(false),[rulesAccepted,setRulesAccepted]=useState(false);
  const [pending,setPending]=useState<Pending[]>([]),[refreshKey,setRefreshKey]=useState(0),[sending,setSending]=useState(false);
  const [regionSaved,setRegionSaved]=useState(false);
  const sourceId=useRef('');
  const regionGesture=useViewGesture({enabled:visible&&ready,onDrag:simulation?onViewDrag:undefined,onTap:(x,y)=>{const c=canvas.current;if(!c)return;const r=c.getBoundingClientRect();addPoint((x-r.left)/r.width,(y-r.top)/r.height);}});
  const clipBuffer=useRef<LocalClipBuffer|null>(null);
  const eventWrites=useRef(new Map<string,Promise<boolean>>());
  const [clipStatus,setClipStatus]=useState(''),[clipRefresh,setClipRefresh]=useState(0);
  useEffect(()=>{const video=videoRef.current;if(!video)return;const b=new LocalClipBuffer(video);clipBuffer.current=b;return()=>{b.stop();clipBuffer.current=null;};},[sourceKey,videoRef]);
  const storageKey=()=>`careflow-bed:${identityAuth?.currentUser?.uid||'anonymous'}:${sourceKey}`;
  function stop(text='분석을 종료했습니다.'){
    running.current=false;generation.current++;temporal.current=initialState();unlock.current?.();unlock.current=null;
    setActive(false);setLoading(false);setElapsed(0);setMessage(text);
  }
  useEffect(()=>{const lifecycle=generation;mounted.current=true;return()=>{mounted.current=false;running.current=false;lifecycle.current++;unlock.current?.();};},[]);
  useEffect(()=>{
    stop(simulation?'침대 꼭짓점을 차례로 네 번 누르세요. 선이 자동으로 이어집니다.':'입력 변경: 침대 영역을 확인하고 다시 분석을 시작하세요.');setPoints([]);pointsRef.current=[];setRegionSaved(false);setRulesAccepted(false);setEditing(simulation);
    const v=videoRef.current;
    const onDiscontinuity=()=>stop('영상 변경 또는 중단: 침대 영역을 확인한 뒤 다시 시작하세요.');
    for(const type of ['emptied','ended','seeking','pause','error'])v?.addEventListener(type,onDiscontinuity);
    const visibility=()=>{if(document.hidden)stop('다른 탭으로 이동하여 분석을 중지했습니다. 화면으로 돌아와 다시 시작하세요.');};
    document.addEventListener('visibilitychange',visibility);
    return()=>{for(const type of ['emptied','ended','seeking','pause','error'])v?.removeEventListener(type,onDiscontinuity);document.removeEventListener('visibilitychange',visibility);};
  },[sourceKey,videoRef,simulation]);
  useEffect(()=>{
    let raf=0,previous=0;
    function draw(now:number){
      raf=requestAnimationFrame(draw);if(now-previous<160)return;previous=now;
      const v=videoRef.current,c=canvas.current;if(!v||!c)return;
      const usable=v.readyState>=2&&v.videoWidth>0&&!v.ended;setReady(usable);
      const ctx=c.getContext('2d');if(!ctx)return;
      if(usable){
        if(c.width!==v.videoWidth||c.height!==v.videoHeight){c.width=v.videoWidth;c.height=v.videoHeight;}
        try{ctx.drawImage(v,0,0,c.width,c.height);}catch{setReady(false);return;}
      }else{ctx.clearRect(0,0,c.width,c.height);return;}
      const pts=pointsRef.current;
      ctx.lineWidth=Math.max(2,c.width/250);ctx.strokeStyle='#37e0be';ctx.fillStyle='rgba(20,184,166,.18)';
      if(pts.length){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x*c.width,p.y*c.height):ctx.moveTo(p.x*c.width,p.y*c.height));if(pts.length===4){ctx.closePath();ctx.fill();}ctx.stroke();}
      pts.forEach((p,i)=>{ctx.fillStyle='#37e0be';ctx.beginPath();ctx.arc(p.x*c.width,p.y*c.height,6,0,Math.PI*2);ctx.fill();ctx.font=`bold ${Math.max(16,c.width/35)}px sans-serif`;ctx.fillText(String(i+1),p.x*c.width+9,p.y*c.height-9);});
      ctx.fillStyle='#fbbf24';keypoints.current.filter(p=>(p.score||0)>=.35).forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();});
    }
    raf=requestAnimationFrame(draw);return()=>cancelAnimationFrame(raf);
  },[videoRef]);
  function addPoint(x:number,y:number){if(!editing||points.length>=4)return;const next=[...points,{x,y}];setPoints(next);pointsRef.current=next;}
  function saveRegion(){
    const v=videoRef.current;if(!v||!validRegion(points)){setMessage('네 점을 침대 둘레 순서대로 지정하세요. 교차하거나 너무 작은 영역은 저장할 수 없습니다.');return;}
    try{localStorage.setItem(storageKey(),JSON.stringify({points,width:v.videoWidth,height:v.videoHeight}));setRegionSaved(true);setEditing(false);setMessage('이 PC에 영역을 저장했습니다. 카메라가 움직이면 다시 지정하세요.');}
    catch{setRegionSaved(false);setMessage('이 PC에 영역을 저장하지 못했습니다. 브라우저 저장 설정을 확인하세요.');}
  }
  function restoreRegion(){
    try{const r=JSON.parse(localStorage.getItem(storageKey())||'null'),v=videoRef.current;
      if(!r||!validRegion(r.points)||r.width!==v?.videoWidth||r.height!==v?.videoHeight)throw Error();
      setPoints(r.points);pointsRef.current=r.points;setRegionSaved(true);setEditing(false);setMessage('저장한 영역을 불러왔습니다. 현재 침대와 같은 위치인지 확인하세요.');
    }catch{setMessage('이 입력 크기에 맞는 저장 영역이 없습니다. 다시 지정하세요.');}
  }
  async function saveEvent(payload:EventPayload):Promise<boolean>{
    if((identityAuth?.currentUser?.uid||'')!==owner.current){setMessage('계정이 변경되어 전송을 중단했습니다.');return false;}
    setSending(true);
    try{await fallRequest('/events',payload);if(!mounted.current)return true;setPending(items=>items.map(e=>e.payload.eventId===payload.eventId?{...e,saved:true,error:''}:e));setRefreshKey(n=>n+1);return true;}
    catch(e){if(mounted.current)setPending(items=>items.map(x=>x.payload.eventId===payload.eventId?{...x,error:e instanceof Error?e.message:'저장 실패'}:x));return false;}
    finally{if(mounted.current)setSending(false);}
  }
  async function start(localOnly:boolean){
    const v=videoRef.current;if(!v||!ready||!regionSaved||!validRegion(points)||!rulesAccepted)return;
    if(pending.some(x=>!x.saved&&!x.error.startsWith('로컬 시험'))){setMessage('미저장 사건을 먼저 확인하세요.');return;}
    setLoading(true);const gen=++generation.current;owner.current=identityAuth?.currentUser?.uid||'';
    try{
      if(!localOnly)await fallRequest('/status');
      if(gen!==generation.current||!mounted.current)return;
      if(!navigator.locks)throw new Error('이 브라우저는 분석 중복 방지 기능을 지원하지 않습니다. 최신 PC 브라우저를 사용하세요.');
      const acquired=await new Promise<boolean>(resolve=>{void navigator.locks.request('careflow-pc-analysis',{ifAvailable:true},async lock=>{if(!lock){resolve(false);return;}await new Promise<void>(release=>{unlock.current=release;resolve(true);});});});
      if(gen!==generation.current||!mounted.current){unlock.current?.();unlock.current=null;return;}
      if(!acquired)throw new Error('이 브라우저의 다른 창에서 이미 분석 중입니다.');
      if(!detector.current){
        setMessage('자세 분석 모델을 불러오는 중입니다. 영상은 전송하지 않습니다.');
        const tf=await import('@tensorflow/tfjs-core');await import('@tensorflow/tfjs-backend-webgl');await tf.setBackend('webgl');await tf.ready();
        // Import only MoveNet: avoid bundling MediaPipe's unrelated browser runtime.
        const pd=await import('@tensorflow-models/pose-detection/dist/movenet/detector');
        detector.current=await pd.load({modelType:'SinglePose.Lightning',enableSmoothing:false});
      }
      if(gen!==generation.current||!mounted.current){unlock.current?.();unlock.current=null;return;}
      running.current=true;temporal.current=initialState();lastMedia.current=-1;lastFrame.current=performance.now();sourceId.current=`${simulation?"virtual":"pc"}:${crypto.randomUUID()}`;
      setActive(true);setLoading(false);setMessage(simulation?'가상 장면을 실제 AI로 분석 중 · 알림은 이 화면에만 표시':localOnly?'로컬 분석 시험 중 · 서버 저장 안 함':'이 PC에서 분석 중 · 알림 정보만 서버에 전송');
      const width=v.videoWidth,height=v.videoHeight;
      async function step(){
        if(!running.current||gen!==generation.current)return;
        try{
          if(!v||document.hidden||v.paused||v.ended||v.playbackRate!==1||v.videoWidth!==width||v.videoHeight!==height||(identityAuth?.currentUser?.uid||'')!==owner.current){stop('영상 또는 계정 상태가 바뀌어 분석을 중지했습니다.');return;}
          const now=performance.now();
          if(v.currentTime===lastMedia.current||v.readyState<2){
            if(now-lastFrame.current>750){temporal.current=advance(temporal.current,'unknown',now).state;setPose('unknown');setElapsed(0);}
            if(now-lastFrame.current>3000){stop('새 영상이 들어오지 않아 분석을 중지했습니다.');return;}
          }else{
            lastMedia.current=v.currentTime;lastFrame.current=now;
            inferenceCanvas.current??=document.createElement('canvas');
            const poses=await estimateFullFrame(detector.current!,v,width,height,inferenceCanvas.current);
            if(!running.current||gen!==generation.current)return;
            keypoints.current=poses[0]?.keypoints||[];
            const observation=classifyPose(keypoints.current,pointsRef.current,width,height);
            
            const result=advance(temporal.current,observation,performance.now());temporal.current=result.state;if(observation==='lying')startWall.current=Date.now()-Math.floor(result.elapsed);setPose(observation);setElapsed(result.elapsed);
            if(result.fire){
              onAlert?.();
              if(Date.now()-lastFire.current<6000){stop('연속 사건이 너무 빠르게 발생하여 분석을 중지했습니다.');return;}
              lastFire.current=Date.now();
              const payload={eventId:crypto.randomUUID(),sourceId:sourceId.current,startedAt:new Date(startWall.current).toISOString(),detectedAt:new Date().toISOString(),eventType:'fall_suspected',ruleVersion:RULE_VERSION};
              announceFall({id:payload.eventId,area:'1구역',simulation,at:payload.detectedAt});
              setPending(items=>[{payload,saved:false,error:localOnly?'로컬 시험 · 서버에 저장하지 않음':''},...items].slice(0,20));
              clipBuffer.current?.capture(payload.eventId,owner.current,payload.detectedAt,performance.now(),(text,clip)=>{if(mounted.current){setClipStatus(text);setClipRefresh(n=>n+1);}if(clip&&!localOnly&&!simulation)void (async()=>{if(!await eventWrites.current.get(payload.eventId))throw new Error('낙상 알림 DB 저장이 완료되지 않아 미디어를 연결하지 못했습니다.');await Promise.all([fallMediaRequest(clip.id,'gif',clip.gif!),fallMediaRequest(clip.id,'mp4',clip.blob)]);if(mounted.current)setClipStatus('Cloud SQL 저장 완료 · 다른 PC·Mac에서 GIF·MP4 확인 가능');})().catch(e=>{if(mounted.current)setClipStatus(e instanceof Error?e.message:'미디어 DB 저장 실패');});},simulation?"가상 AI 시연":"실제 영상 입력");
              setMessage(simulation?'가상 AI 시연 · 낙상 의심 판정 · 알림 발생':'낙상 의심 · 사람이 확인해 주세요.');
              if(!localOnly){stop('낙상 의심 알림을 전송합니다. 상황 확인 후 분석을 다시 시작하세요.');eventWrites.current.set(payload.eventId,saveEvent(payload));}
            }
          }
        }catch{stop('영상 분석에 실패했습니다. 입력과 브라우저 상태를 확인하세요.');return;}
        if(running.current&&gen===generation.current)window.setTimeout(()=>void step(),180);
      }
      void step();
    }catch(e){if(gen===generation.current&&mounted.current)stop(e instanceof Error?e.message:'분석을 시작하지 못했습니다.');}
  }
  return <section className="bed-analysis" aria-label="침대 영역 설정 및 PC 분석">
    <h3>침대 영역 설정</h3><p>침대와 그 위 환자가 차지하는 구역을 네 점으로 둘러 지정하세요. 앉았을 때 상체가 올라오는 공간도 포함하세요. 영상과 자세 분석은 이 PC에서만 처리합니다.</p>
    <canvas ref={canvas} width={640} height={360} style={{visibility:visible?'visible':'hidden'}} className={`bed-canvas${editing?' editing':''}${simulation&&onViewDrag?' view-draggable':''}`} aria-label="침대 영역 미리보기" {...regionGesture}/>
    {simulation&&onViewDrag&&<p className="view-drag-hint">짧게 누르기: 꼭짓점 지정 · 좌우 드래그: 시점 순환 · 위로: 천장 · 아래로: 측면. 시점 변경 시 분석이 중지되므로 영역을 확인하고 다시 시작하세요.</p>}
    {!ready&&<p role="status">카메라 또는 시험 영상을 먼저 연결하세요.</p>}
    <div className="bed-buttons">{simulation&&<button type="button" disabled={!ready||loading} onClick={()=>{stop();const region=simulationView==="ceiling"?[{x:.12,y:.23},{x:.68,y:.23},{x:.68,y:.66},{x:.12,y:.66}]:[{x:.08,y:.28},{x:.92,y:.28},{x:.92,y:.60},{x:.08,y:.60}];setPoints(region);pointsRef.current=region;setEditing(true);setRegionSaved(false);setMessage("가상 장면의 침대 구역 예시입니다. 화면과 비교한 뒤 영역 저장을 누르세요. 직접 지정하려면 영역 다시 지정을 누르세요.");}}>가상 침대 구역 예시</button>}<button type="button" disabled={!ready||loading} onClick={()=>{stop();setEditing(true);setRegionSaved(false);setPoints([]);pointsRef.current=[];}}>영역 다시 지정</button><button type="button" disabled={!ready||active||loading} onClick={restoreRegion}>저장 영역 불러오기</button><button type="button" disabled={points.length!==4||!editing} onClick={saveRegion}>영역 저장</button></div>
    {editing&&<><p>선택한 점: {points.length}/4 · 마우스 또는 터치로 지정하세요.</p><details><summary>키보드로 좌표 입력</summary>{[0,1,2,3].map(i=><div key={i}>점 {i+1}{(['x','y'] as const).map(axis=><label key={axis}>{axis}<input type="number" min="0" max="100" step="1" value={Math.round((points[i]?.[axis]||0)*100)} onChange={e=>{const n=Number(e.target.value);if(!Number.isFinite(n)||n<0||n>100)return;const next=Array.from({length:4},(_,j)=>({...points[j]||{x:0,y:0}}));next[i][axis]=n/100;setPoints(next);pointsRef.current=next;}}/></label>)}</div>)}</details></>}
    {children}
    <label className="bed-agreement"><input type="checkbox" checked={rulesAccepted} disabled={active} onChange={e=>setRulesAccepted(e.target.checked)}/>시연 규칙 확인: 연속 3초, 정상 회복 3초, 가림·경계는 판단 불가. 카메라 구도에서 자세별 시험이 필요합니다.</label>
    <div className="bed-buttons"><button type="button" className="primary-button" disabled={!regionSaved||!ready||!rulesAccepted||active||loading||sending} onClick={()=>void start(simulation)}>{loading?'준비 중…':simulation?'가상 AI 분석 시작':'분석 시작 · 알림 저장'}</button>{!simulation&&<button type="button" disabled={!regionSaved||!ready||!rulesAccepted||active||loading||sending} onClick={()=>void start(true)}>로컬 분석 시험</button>}<button type="button" disabled={!active&&!loading} onClick={()=>stop()}>분석 종료</button></div>
    <p role="status" aria-live="polite">{message}</p>{active&&<p>{labels[pose]} · 연속 관측 {(elapsed/1000).toFixed(1)} / 3.0초</p>}
    <p className="camera-note">창을 닫거나 다른 탭으로 이동하면 분석을 중지합니다. 한 카메라는 한 PC에서만 분석하세요. 카메라 정면 방향으로 누운 자세는 판단 불가일 수 있습니다.</p>
    {pending.length>0&&<ul className="bed-pending">{pending.map(e=><li key={e.payload.eventId}><strong>{e.payload.sourceId.startsWith("virtual:")?"가상 AI 시연 · ":""}낙상 의심 · {new Date(e.payload.detectedAt).toLocaleTimeString('ko-KR')}</strong><span>{e.saved?'서버 저장 완료':e.error||'서버 저장 중'}</span>{!e.saved&&!e.error.startsWith('로컬 시험')&&<button disabled={sending} type="button" onClick={()=>void saveEvent(e.payload)}>같은 사건 다시 저장</button>}</li>)}</ul>}
    {clipStatus&&<p role="status">{clipStatus}</p>}
    <ClipList refreshKey={clipRefresh}/>
    {!simulation&&<FallEventList refreshKey={refreshKey}/>}
  </section>;
}
