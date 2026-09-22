'use client';

import {displayText} from '../display-text.mjs';
import {useEffect,useRef,useState} from 'react';
import {onAuthStateChanged} from 'firebase/auth';
import {identityAuth} from '../identity-client';
import {fallRequest} from './api';
import {retryDelay,failureText} from './request-policy.mjs';
import {dismissedFalls} from './dismissed-falls.mjs';
import {areaFromSource} from './room-rules.mjs';
import {koreanEventTime} from './jetson-event.mjs';
export type FallNotice={id:string;area:string;simulation:boolean;at:string};
export function announceFall(notice:FallNotice){window.dispatchEvent(new CustomEvent('careflow-fall',{detail:notice}));}
export function receiveFalls(){window.dispatchEvent(new Event('careflow-receive'));}
export default function FallWarning(){
  const [queue,setQueue]=useState<FallNotice[]>([]),[receiving,setReceiving]=useState(false),[status,setStatus]=useState(''),[uid,setUid]=useState('');
  const [retryVersion,setRetryVersion]=useState(0),[failed,setFailed]=useState(false);
  const closed=useRef(dismissedFalls(null,''));
  const dismiss=()=>{const notice=queue[0];if(!notice)return;closed.current.add(notice.id);window.dispatchEvent(new CustomEvent('careflow-fall-dismissed',{detail:{id:notice.id}}));setQueue(q=>q.slice(1));};
  const seen=useRef(new Set<string>()),dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const accept=(e:Event)=>{const n=(e as CustomEvent<FallNotice>).detail;if(!n||typeof n.id!=='string'||typeof n.area!=='string'||seen.current.has(n.id)||closed.current.has(n.id))return;seen.current.add(n.id);setQueue(q=>[...q,n]);};
    const receive=()=>setReceiving(true);
    window.addEventListener('careflow-fall',accept);window.addEventListener('careflow-receive',receive);
    const off=identityAuth?onAuthStateChanged(identityAuth,u=>{let storage:Storage|null=null;try{storage=sessionStorage;}catch{/* Session storage may be disabled. */}closed.current=dismissedFalls(storage,u?.uid||'');setUid(u?.uid||'');setQueue([]);seen.current.clear();if(!u)setReceiving(false);else if(new URLSearchParams(location.search).get('edge')==='receive')setReceiving(true);}):()=>{};
    return()=>{off();window.removeEventListener('careflow-fall',accept);window.removeEventListener('careflow-receive',receive);};
  },[]);
  useEffect(()=>{if(queue.length&&!dialog.current?.open)dialog.current?.showModal();if(!queue.length)dialog.current?.close();},[queue.length]);
  useEffect(()=>{
    if(!receiving||!uid)return;
    let canceled=false,timer:ReturnType<typeof setTimeout>,failures=0;
    async function poll(){
      let delay:number|null=5000;
      try{const data=await fallRequest('/events');if(canceled)return;failures=0;setFailed(false);
        for(const e of [...data.events].reverse())if(!e.acknowledged_at&&/^(room|jetson):/.test(e.source_id))announceFall({id:e.event_id,area:areaFromSource(e.source_id),simulation:false,at:e.detected_at});
        setStatus(`서버 확인 ${new Date().toLocaleTimeString('ko-KR')} · 미확인 알림 수신 중`);
      }catch(e){if(canceled)return;delay=retryDelay(e,++failures);setFailed(true);setStatus(failureText(e,'알림 기록 조회',delay));}
      if(!canceled&&delay!==null)timer=setTimeout(()=>void poll(),delay);
    }
    void poll();return()=>{canceled=true;clearTimeout(timer);};
  },[receiving,uid,retryVersion]);
  const current=queue[0];
  return <>{receiving&&<aside className="fall-receiver-status" role="status">{status||'서버 연결 중'}{failed&&<button onClick={()=>setRetryVersion(v=>v+1)}>원인 해결 후 조회 다시 시도</button>}<button onClick={()=>setReceiving(false)}>수신 중지</button></aside>}
    <dialog ref={dialog} className="fall-warning-dialog" aria-labelledby="fall-warning-title" onCancel={e=>{e.preventDefault();dismiss();}}>
      {current&&<div className="fall-warning-card"><span className="fall-warning-symbol" aria-hidden="true">!</span><p>{current.simulation?'가상 환경':'실제 입력'} · 낙상 의심—확인 필요</p><h2 id="fall-warning-title">{displayText(current.area)} 낙상 알림</h2><p>{displayText(koreanEventTime(current.at))}</p><p>환자의 상태를 직접 확인하세요. 확정 진단이 아닙니다.</p><button onClick={dismiss}>경고 닫기{displayText(queue.length>1?` · 다음 ${queue.length-1}건`:'')}</button><small>경고가 표시되는 즉시 DB 저장도 요청합니다. 저장 실패는 별도로 안내하며, 닫아도 조치 완료로 바뀌지 않습니다.</small></div>}
    </dialog></>;
}
