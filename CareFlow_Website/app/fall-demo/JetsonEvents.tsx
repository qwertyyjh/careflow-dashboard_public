'use client';

import {displayText} from '../display-text.mjs';
import {useJetsonSession} from './JetsonSession';
export default function JetsonEvents(){
  const {connection,cameras,fresh,cameraRequest,setMessage}=useJetsonSession();
  if(!connection)return null;
  const events=cameras.flatMap(c=>c.events.map(e=>({...e,bootId:c.bootId,cameraId:c.cameraId}))).sort((a,b)=>b.at-a.at);
  async function ack(e:typeof events[number]){try{await cameraRequest(e.cameraId||'','/ack',{id:e.id,bootId:e.bootId});setMessage('직접 확인한 사건으로 표시했습니다.');}catch(error){setMessage(error instanceof Error?error.message:'확인 전달 실패');}}
  return <section className="panel"><h2>젯슨 낙상 의심 기록</h2><p>{fresh?'젯슨에서 수신 중':'연결 끊김 · 마지막 수신 기록'} · 카메라별 최근 최대 200건 · 재시작 시 삭제</p><ul>{events.map(e=><li key={`${e.cameraId}:${e.id}`}>{displayText(e.cameraLabel?`${e.cameraLabel} · `:'')}{displayText(e.roomId)}호 {displayText(e.regionId)}구역 · 낙상 의심 · {displayText(new Date(e.at).toLocaleString('ko-KR'))} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e)}>직접 확인한 사건 표시</button>}</li>)}</ul>{!events.length&&<p>수신한 사건이 없습니다. 정상 판정이라는 뜻은 아닙니다.</p>}</section>;
}
