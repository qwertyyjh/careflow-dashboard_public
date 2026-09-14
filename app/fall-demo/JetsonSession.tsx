'use client';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {onAuthStateChanged} from 'firebase/auth';
import {identityAuth} from '../identity-client';
import {announceFall} from './FallWarning';
import {validateEdgeStatus,edgeConnection,decodeEdgeFrame} from './edge-contract.mjs';

export type Point={x:number;y:number};
export type Bed={id:string;points:Point[]};
export type Config={roomId:string;beds:Bed[];floor:Point[];width:number;height:number;configVersion:number;captureId:string};
export type EdgeEvent={id:string;sequence:number;roomId:string;regionId:string;at:number;acknowledged:boolean;configVersion:number};
export type Status={bootId:string;captureId:string;width:number;height:number;config:Config|null;configVersion:number;appliedVersion:number;state:string;detail:string;results:Record<string,string>;events:EdgeEvent[];sequence:number;frameAgeMs:number|null};
type Connection={origin:string;key:string};
type Session={connection:Connection|null;status:Status|null;image:string;fresh:boolean;message:string;sound:boolean;setMessage:(s:string)=>void;connect:(a:string,k:string)=>void;disconnect:()=>void;enableSound:()=>void;setViewing:(v:boolean)=>void;request:(path:string,body?:unknown,method?:string)=>Promise<Response>};
const Context=createContext<Session|null>(null);
export function useJetsonSession(){const s=useContext(Context);if(!s)throw Error('Jetson session provider missing');return s;}
export default function JetsonSessionProvider({children}:{children:ReactNode}){
  const [connection,setConnection]=useState<Connection|null>(null),[status,setStatus]=useState<Status|null>(null),[image,setImage]=useState(''),[fresh,setFresh]=useState(false),[message,setMessage]=useState('젯슨과 이 컴퓨터에서 Tailscale을 연결하세요.'),[sound,setSound]=useState(false);
  const capture=useRef('');
  const abort=useRef<AbortController|null>(null);
  const audio=useRef<AudioContext|null>(null),viewing=useRef(false),generation=useRef(0),blob=useRef(''),seen=useRef(new Set<string>()),active=useRef<Connection|null>(null);
  const clearImage=()=>{if(blob.current)URL.revokeObjectURL(blob.current);blob.current='';setImage('');};
  const disconnect=()=>{abort.current?.abort();abort.current=null;generation.current++;active.current=null;setConnection(null);setStatus(null);setFresh(false);clearImage();seen.current.clear();setMessage('연결 종료 · 젯슨 분석은 계속됩니다.');void audio.current?.close();audio.current=null;setSound(false);};
  useEffect(()=>{let previous='';return identityAuth?onAuthStateChanged(identityAuth,u=>{if(!u||previous&&previous!==u.uid)disconnect();previous=u?.uid||'';}):undefined;
    // Authentication changes revoke this in-memory session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  async function request(path:string,body?:unknown,method='POST'){
    const c=active.current,gen=generation.current;if(!c)throw Error('젯슨을 먼저 연결하세요.');
    const response=await fetch(c.origin+path,{method:body===undefined?'GET':method,credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:`Bearer ${c.key}`,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.any([AbortSignal.timeout(path==='/stream'?60000:20000),...(abort.current?[abort.current.signal]:[])])});
    if(gen!==generation.current)throw Error('연결이 변경되었습니다.');
    if(!response.ok){const result=await response.json().catch(()=>({}));throw Error(result.error||`젯슨 응답 ${response.status} · 주소·연결 키를 확인하세요.`);}return response;
  }
  useEffect(()=>{
    if(!connection)return;
    let canceled=false,timer:ReturnType<typeof setTimeout>,frameTimer:ReturnType<typeof setTimeout>;const gen=generation.current;
    const current=()=>!canceled&&gen===generation.current;
    async function poll(){
      try{const started=performance.now();const s=validateEdgeStatus(await(await request('/status')).json()) as Status;if(!current())return;
        capture.current=s.captureId;setStatus(s);setFresh(true);setMessage((s.state==='active'?'젯슨 분석 응답 수신 중':s.detail||'분석 상태 확인 필요')+(performance.now()-started>3000?' · 네트워크 지연 '+Math.round((performance.now()-started)/1000)+'초':''));
        for(const e of s.events){if(e.acknowledged||seen.current.has(e.id))continue;seen.current.add(e.id);
          if(seen.current.size>1000)seen.current.delete(seen.current.values().next().value!);
          announceFall({id:e.id,area:`${e.roomId}호 ${e.regionId}구역`,at:new Date(e.at).toISOString(),simulation:false});
          if(audio.current?.state==='running'){const o=audio.current.createOscillator(),g=audio.current.createGain();o.connect(g);g.connect(audio.current.destination);o.frequency.value=660;g.gain.value=.12;o.start();o.stop(audio.current.currentTime+.4);}
        }
      }catch(e){if(current()){setFresh(false);clearImage();setMessage(e instanceof Error&& !['AbortError','TimeoutError'].includes(e.name)?e.message:'젯슨 응답 지연 · 자동으로 다시 연결합니다.');}}
      if(current())timer=setTimeout(()=>void poll(),1000);
    }
    async function frame(){
      let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
      try{if(viewing.current){
        const response=await request('/stream');if(!current())return;
        if(!response.headers.get('content-type')?.startsWith('application/x-ndjson')||!response.body)throw Error('영상 응답 오류');
        reader=response.body.getReader();const decoder=new TextDecoder();let pending='';
        while(current()&&viewing.current){
          const part=await reader.read();if(part.done)break;if(!current()||!viewing.current)break;
          pending+=decoder.decode(part.value,{stream:true});if(pending.length>3000000)throw Error('영상 응답이 너무 큽니다.');
          const lines=pending.split('\n');pending=lines.pop()||'';
          // Render the latest complete frame, avoiding an old-frame backlog.
          if(lines.length){const packet=decodeEdgeFrame(lines[lines.length-1]);
            if(packet&&packet.captureId===capture.current){const bytes=Uint8Array.from(atob(packet.jpeg),(c)=>c.charCodeAt(0));const previous=blob.current;blob.current=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));setImage(blob.current);if(previous)URL.revokeObjectURL(previous);}
            else clearImage();
          }
        }
      }else clearImage();}catch{if(current())clearImage();}
      finally{await reader?.cancel().catch(()=>{});}
      if(current())frameTimer=setTimeout(()=>void frame(),500);
    }
    void poll();void frame();return()=>{canceled=true;clearTimeout(timer);clearTimeout(frameTimer);clearImage();};
    // Session lifetime is independent of dashboard navigation and camera selection.
  },[connection]);
  useEffect(()=>()=>{abort.current?.abort();generation.current++;active.current=null;void audio.current?.close();if(blob.current)URL.revokeObjectURL(blob.current);},[]);
  const connect=(address:string,key:string)=>{try{const c=edgeConnection(address,key);disconnect();abort.current=new AbortController();active.current=c;setConnection(c);setMessage('연결 중…');}catch(e){setMessage(e instanceof Error?e.message:'주소를 확인하세요.');}};
  const enableSound=()=>{if(!audio.current)audio.current=new AudioContext();void audio.current.resume().then(()=>setSound(true)).catch(()=>setMessage('브라우저에서 소리를 허용하세요.'));};
  return <Context.Provider value={{connection,status,image,fresh,message,sound,setMessage,connect,disconnect,enableSound,setViewing:v=>{viewing.current=v;},request}}>{children}{connection&&<aside className="jetson-session-status" role="status"><strong>젯슨 알림 {fresh?'수신 중':'연결 확인 필요'}</strong><span>{status?.config?.roomId?`${status.config.roomId}호 · `:''}{fresh?(status?.state==='active'?'분석 응답 수신':'분석·구역 확인 필요'):message}</span><button type="button" onClick={disconnect}>젯슨 연결 종료</button></aside>}</Context.Provider>;
}
