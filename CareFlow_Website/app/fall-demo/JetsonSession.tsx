'use client';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {onAuthStateChanged} from 'firebase/auth';
import {identityAuth} from '../identity-client';
import {automaticJetsonAddress} from './jetson-autoconnect.mjs';
import {announceFall} from './FallWarning';
import samplePatients from '../existing-sample-patients.json';
import {patientPlace,placeKey} from './patient-place.mjs';
import {dismissedFalls} from './dismissed-falls.mjs';
import {fallRequest} from './api';
import {SaveRetryGate,FallRequestError,failureText} from './request-policy.mjs';
import {jetsonEventPayload} from './jetson-event.mjs';
import {validateEdgeStatus,validateCameraStatuses,edgeConnection} from './edge-contract.mjs';

export type Point={x:number;y:number};
export type Bed={id:string;points:Point[]};
export type SafeZone={id:string;kind:'chair'|'caregiver_bed';points:Point[]};
export type Config={safeZones?:SafeZone[];roomId:string;beds:Bed[];floor:Point[];floorRegions?:Point[][];floorMode?:'auto'|'manual'|'disabled'|'outside_beds';width:number;height:number;configVersion:number;captureId:string};
export type ModelEvidence={poseClass:string;detectClass:string;teamClass:string;teamConfidence:number;inSafeZone:boolean;decision:'three-model-zone-duration'};
export type EdgeEvent={detectionPolicy?:'bed-exterior-posture-immediate';jetson?:{deviceId:string;cameraId:string;roomId:string;regionId:string;at:number;configVersion:number;signature:string};cameraId?:string;cameraLabel?:string;id:string;sequence:number;roomId:string;regionId:string;at:number;acknowledged:boolean;configVersion:number;evidence?:ModelEvidence};
export type Status={cameraId?:string;cameraLabel?:string;bootId:string;captureId:string;width:number;height:number;config:Config|null;configVersion:number;appliedVersion:number;state:string;detail:string;results:Record<string,string>;holdSeconds?:Record<string,number>;rearm?:Record<string,{ready:boolean;recoverySeconds:number}>;modelFile?:string;models?:{pose?:string;detect?:string;classifier?:string;fusion?:string};autoFloor?:{available:boolean;state:string;coverage:number};detections?:{box:number[];confidence:number;label:string;track:number|null;poseLabel?:string;poseConfidence?:number;detectLabel?:string|null;detectConfidence?:number|null;teamLabel?:string;teamConfidence?:number;inSafeZone?:boolean}[];events:EdgeEvent[];sequence:number;frameAgeMs:number|null};
type Connection={origin:string;key:string};
export type PlacePatient={data_origin?:string;id:string;display_name:string;room:string;bed:string;hospital_name?:string;ward?:string;deleted_at?:string|null};
type Session={patients:PlacePatient[];setPatients:(p:PlacePatient[])=>void;assignPatient:(camera:string,room:string,region:string,id:string)=>void;patientFor:(camera:string,room:string,region:string)=>string;placeLabel:(camera:string,room:string,region:string)=>string;cameras:Status[];selectedCamera:string;selectCamera:(id:string)=>void;cameraRequest:(id:string,path:string,body?:unknown,method?:string)=>Promise<Response>;connection:Connection|null;status:Status|null;image:string;videoReady:boolean;setVideoReady:(v:boolean)=>void;fresh:boolean;message:string;sound:boolean;setMessage:(s:string)=>void;connect:(a:string,k:string)=>void;disconnect:()=>void;enableSound:()=>void;setViewing:(v:boolean)=>void;request:(path:string,body?:unknown,method?:string)=>Promise<Response>};
const Context=createContext<Session|null>(null);
export function useJetsonSession(){const s=useContext(Context);if(!s)throw Error('Jetson session provider missing');return s;}
export default function JetsonSessionProvider({children}:{children:ReactNode}){
  const [connection,setConnection]=useState<Connection|null>(null),[status,setStatus]=useState<Status|null>(null),[image,setImage]=useState(''),[fresh,setFresh]=useState(false),[message,setMessage]=useState('젯슨과 이 컴퓨터에서 Tailscale을 연결하세요.'),[sound,setSound]=useState(false);
  const [videoReady,setVideoReady]=useState(false),[collapsed,setCollapsed]=useState(false);
  const [cameras,setCameras]=useState<Status[]>([]),[selectedCamera,setSelectedCamera]=useState('');
  const [patients,setPatients]=useState<PlacePatient[]>([]);
  const [assignments,setAssignments]=useState<Record<string,string>>({});
  const placeRef=useRef({patients,assignments});placeRef.current={patients,assignments};
  const placeCamera=(camera:string)=>(active.current?.origin||'')+'|'+camera;
  const defaultPatient=(camera:string,room:string,region:string)=>active.current?.origin==='https://yahboom.taile55d12.ts.net'&&camera==='camera-1'&&cameraStates.current.length===1&&(cameraStates.current[0].cameraId||'')===camera&&room==='101'&&region==='1'?samplePatients[0]:null;
  const placeLabel=(camera:string,room:string,region:string)=>{
    const d=defaultPatient(camera,room,region),key=placeKey(placeCamera(camera),room,region),a=placeRef.current.assignments;
    const roster=placeRef.current.patients;
    return patientPlace(d&&!roster.some(p=>p.id===d.id)?[...roster,d]:roster,{...(d?{[key]:d.id}:{}),...a},placeCamera(camera),room,region);
  };
  const patientFor=(camera:string,room:string,region:string)=>assignments[placeKey(placeCamera(camera),room,region)]??defaultPatient(camera,room,region)?.id??'';
  const assignPatient=(camera:string,room:string,region:string,id:string)=>{
    if(id&&!patients.some(p=>p.id===id))return;
    const next={...assignments,[placeKey(placeCamera(camera),room,region)]:id};setAssignments(next);
    try{localStorage.setItem('careflow.patient-places.'+(identityAuth?.currentUser?.uid||''),JSON.stringify(next));}catch{}
  };
  useEffect(()=>identityAuth?onAuthStateChanged(identityAuth,u=>{
    setPatients([]);setAssignments({});
    if(u)try{const v=JSON.parse(localStorage.getItem('careflow.patient-places.'+u.uid)||'{}');
      if(v&&typeof v==='object'&&!Array.isArray(v))setAssignments(Object.fromEntries(Object.entries(v).filter(([k,v])=>k.length<300&&typeof v==='string'&&v.length<200)) as Record<string,string>);
    }catch{}
  }):undefined,[]);
  const saveGate=useRef(new SaveRetryGate());
  const [saveProblem,setSaveProblem]=useState('');
  const [saveFeedback,setSaveFeedback]=useState('');
  const retrySave=()=>{saveGate.current.reset();setSaveProblem('저장 재시도를 요청했습니다. 젯슨 연결 후 같은 사건으로 확인합니다.');};
  const selected=useRef(''),multi=useRef(false),cameraStates=useRef<Status[]>([]);
  const selectCamera=(id:string)=>{const s=cameraStates.current.find(c=>c.cameraId===id);if(!s)return;selected.current=id;setSelectedCamera(id);setStatus(s);setVideoReady(false);};
  const capture=useRef('');
  const abort=useRef<AbortController|null>(null);
  const audio=useRef<AudioContext|null>(null),viewing=useRef(false),generation=useRef(0),blob=useRef(''),seen=useRef(new Set<string>()),saved=useRef(new Set<string>()),saving=useRef(new Set<string>()),active=useRef<Connection|null>(null);
  const clearImage=()=>{if(blob.current)URL.revokeObjectURL(blob.current);blob.current='';setImage('');};
  const disconnect=()=>{abort.current?.abort();abort.current=null;generation.current++;saveGate.current=new SaveRetryGate();setSaveProblem('');setSaveFeedback('');saving.current.clear();active.current=null;setConnection(null);setStatus(null);setCameras([]);cameraStates.current=[];selected.current="";multi.current=false;setSelectedCamera("");setFresh(false);setVideoReady(false);clearImage();seen.current.clear();setMessage('연결 종료 · 젯슨 분석은 계속됩니다.');void audio.current?.close();audio.current=null;setSound(false);};
  const connect=(address:string,key:string)=>{try{const c=edgeConnection(address,key);disconnect();abort.current=new AbortController();active.current=c;setConnection(c);try{localStorage.setItem('careflow.jetson.address',c.origin);}catch{/* Browser storage can be disabled. */}setMessage('연결 중…');}catch(e){setMessage(e instanceof Error?e.message:'주소를 확인하세요.');}};
  useEffect(()=>{let previous='';return identityAuth?onAuthStateChanged(identityAuth,u=>{
    if(!u||previous&&previous!==u.uid){saved.current.clear();disconnect();}
    if(u&&previous!==u.uid){try{let saved='';try{saved=localStorage.getItem('careflow.jetson.address')||'';}catch{/* Address storage optional. */}const address=automaticJetsonAddress(saved,navigator.userAgent,location.search);if(address)connect(address,'');}catch{/* Browser storage can be disabled. */}}
    previous=u?.uid||'';
    // Only the non-secret address is remembered; website authentication gates reconnection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }):undefined;},[]);
  async function rawRequest(path:string,body?:unknown,method='POST'){
    const c=active.current,gen=generation.current;if(!c)throw Error('젯슨을 먼저 연결하세요.');
    const response=await fetch(c.origin+path,{method:body===undefined?'GET':method,credentials:'omit',redirect:'error',cache:'no-store',headers:{...(c.key?{Authorization:`Bearer ${c.key}`}:{}) ,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.any([AbortSignal.timeout(path.endsWith('/frame')?8000:path==='/stream'?60000:20000),...(abort.current?[abort.current.signal]:[])])});
    if(gen!==generation.current)throw Error('연결이 변경되었습니다.');
    if(!response.ok){const result=await response.json().catch(()=>({}));throw Object.assign(Error(result.error||`젯슨 응답 ${response.status} · 주소·연결 키를 확인하세요.`),{status:response.status});}return response;
  }
  function cameraRequest(id:string,path:string,body?:unknown,method='POST'){
    if(id&&!/^[A-Za-z0-9_-]{1,16}$/.test(id))throw Error('카메라 ID를 확인하세요.');
    return rawRequest(id?`/cameras/${id}${path}`:path,body,method);
  }
  function request(path:string,body?:unknown,method='POST'){return cameraRequest(multi.current?selected.current:'',path,body,method);}
  useEffect(()=>{
    if(!connection)return;
    let canceled=false,timer:ReturnType<typeof setTimeout>;const gen=generation.current;
    const current=()=>!canceled&&gen===generation.current;
    // Store only an explicit close intent. IDs survive a refresh; device
    // payloads stay in memory and are recovered from the authenticated device.
    let storage:Storage|null=null;try{storage=sessionStorage;}catch{}
    const closed=dismissedFalls(storage,identityAuth?.currentUser?.uid||'');
    const pending=new Map<string,EdgeEvent>();
    function saveClosedEvent(e:EdgeEvent){
      if(!current())return;
      const eventKey=`${e.cameraId||'legacy'}:${e.id}`;
          if(saved.current.has(eventKey)||saving.current.has(eventKey))return;
          if(saveGate.current.blocked.has(eventKey)||saveGate.current.busy||saveGate.current.stopped||Date.now()<saveGate.current.nextAt)return;
          saving.current.add(eventKey);setSaveFeedback('닫은 낙상 사건 저장 요청 중');
          void saveGate.current.run(()=>{if(!e.jetson)throw new FallRequestError('젯슨의 사건 서명 설정이 필요합니다.',400,'SIGNATURE_MISSING');return fallRequest('/events',jetsonEventPayload(e));},Date.now(),eventKey).then(result=>{
            if(!current())return;
            if(result.kind==='failure'){setSaveFeedback('경고는 닫혔지만 사건 저장이 완료되지 않았습니다.');setSaveProblem(failureText(result.error,'낙상 사건 저장',result.delay));return;}
            if(result.kind!=='success')return;
            if(!saveGate.current.blocked.size)setSaveProblem('');saved.current.add(eventKey);pending.delete(e.id);setSaveFeedback('닫은 낙상 사건 저장 완료');

          }).finally(()=>{if(current())saving.current.delete(eventKey);});
    }
    const onDismiss=(event:Event)=>{
      const id=(event as CustomEvent<{id:string}>).detail?.id;
      if(typeof id!=='string')return;
      const e=pending.get(id);if(!e)return;
      closed.add(id);
      setSaveFeedback('경고를 닫았습니다 · 사건 저장 요청 중');
      saveClosedEvent(e);
    };
    window.addEventListener('careflow-fall-dismissed',onDismiss);
    const saveTimer=setInterval(()=>{for(const e of pending.values())if(closed.has(e.id))saveClosedEvent(e);},1000);
    async function poll(){
      try{const started=performance.now();let all:Status[];
        try{all=validateCameraStatuses(await(await rawRequest('/cameras')).json()) as Status[];if(!current())return;multi.current=true;}
        catch(error){if((error as {status?:number}).status!==404)throw error;all=[validateEdgeStatus(await(await rawRequest('/status')).json()) as Status];if(!current())return;multi.current=false;}
        cameraStates.current=all;setCameras(all);
        const s=all.find(c=>c.cameraId===selected.current)||all[0];selected.current=s.cameraId||'';setSelectedCamera(selected.current);

        capture.current=s.captureId;setStatus(s);setFresh(true);setMessage((s.state==='active'?'젯슨 분석 응답 수신 중':s.detail||'분석 상태 확인 필요')+(performance.now()-started>3000?' · 네트워크 지연 '+Math.round((performance.now()-started)/1000)+'초':''));
        for(const e of all.flatMap(camera=>camera.events)){if(e.acknowledged)continue;pending.set(e.id,e);const eventKey=`${e.cameraId||'legacy'}:${e.id}`;
          // Device-authenticated live alerts must not wait for database storage.
          if(!seen.current.has(eventKey)){
            seen.current.add(eventKey);
            if(seen.current.size>1000)seen.current.delete(seen.current.values().next().value!);
            announceFall({id:e.id,area:placeLabel(e.cameraId||'',e.roomId,e.regionId),at:new Date(e.at).toISOString(),simulation:false});
            if(audio.current?.state==='running'){const o=audio.current.createOscillator(),g=audio.current.createGain();o.connect(g);g.connect(audio.current.destination);o.frequency.value=660;g.gain.value=.12;o.start();o.stop(audio.current.currentTime+.4);}
          }
          if(closed.has(e.id))saveClosedEvent(e);
        }
      }catch(e){if(current()){setFresh(false);clearImage();setMessage(e instanceof Error&& !['AbortError','TimeoutError'].includes(e.name)?e.message:'젯슨 응답 지연 · 자동으로 다시 연결합니다.');}}
      if(current())timer=setTimeout(()=>void poll(),1000);
    }
    void poll();return()=>{canceled=true;clearInterval(saveTimer);window.removeEventListener('careflow-fall-dismissed',onDismiss);clearTimeout(timer);clearImage();};
    // Session lifetime is independent of dashboard navigation and camera selection.
  },[connection]);
  useEffect(()=>()=>{abort.current?.abort();generation.current++;active.current=null;void audio.current?.close();if(blob.current)URL.revokeObjectURL(blob.current);},[]);

  const enableSound=()=>{if(!audio.current)audio.current=new AudioContext();void audio.current.resume().then(()=>setSound(true)).catch(()=>setMessage('브라우저에서 소리를 허용하세요.'));};
  return <Context.Provider value={{patients,setPatients,assignPatient,patientFor,placeLabel,cameras,selectedCamera,selectCamera,cameraRequest,connection,status,image,videoReady,setVideoReady,fresh,message,sound,setMessage,connect,disconnect,enableSound,setViewing:v=>{viewing.current=v;},request}}>{children}{connection&&(collapsed?<button className={`jetson-session-bubble${fresh&&!saveProblem?'':' needs-attention'}`} type="button" onClick={()=>setCollapsed(false)} aria-label={`젯슨 연결 상태 펼치기: ${saveProblem|| (fresh?'알림 수신 중':message)}`} title={(saveProblem||(fresh?'젯슨 알림 수신 중':message))+' · 눌러서 펼치기'}>{fresh&&!saveProblem?'J':'!'}</button>:<aside className="jetson-session-status" role="status"><div className="jetson-status-heading"><strong>젯슨 알림 {fresh?'수신 중':'연결 확인 필요'}</strong><button type="button" onClick={()=>setCollapsed(true)} aria-label="젯슨 상태창을 작은 원으로 접기" title="작은 원으로 접기">−</button></div><span>{cameras.length>1?`${cameras.length}대 · 분석 응답 ${fresh?cameras.filter(c=>c.state==='active').length:0}대 · `:''}{status?.config?.roomId?`${status.config.roomId}호 · `:''}{fresh?(status?.state==='active'?'분석 응답 수신':'분석·구역 확인 필요'):message}</span>{saveFeedback&&<p role="status">{saveFeedback}</p>}{saveProblem&&<div role="alert"><p>{saveProblem}</p><button type="button" onClick={retrySave}>원인 해결 후 저장 다시 시도</button></div>}<button type="button" onClick={disconnect}>젯슨 연결 종료</button></aside>)}</Context.Provider>;
}
