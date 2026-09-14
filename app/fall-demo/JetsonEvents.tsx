'use client';
import {useJetsonSession} from './JetsonSession';
export default function JetsonEvents(){
  const {connection,status,fresh,request,setMessage}=useJetsonSession();
  if(!connection)return null;
  async function ack(id:string){try{await request('/ack',{id,bootId:status?.bootId});setMessage('직접 확인한 사건으로 표시했습니다.');}catch(e){setMessage(e instanceof Error?e.message:'확인 전달 실패');}}
  return <section className="panel"><h2>젯슨 낙상 의심 기록</h2><p>{fresh?'젯슨에서 수신 중':'연결 끊김 · 마지막 수신 기록'} · 최근 최대 200건 · 재시작 시 삭제</p><ul>{status?.events.slice().reverse().map(e=><li key={e.id}>{e.roomId}호 {e.regionId}구역 · 낙상 의심 · {new Date(e.at).toLocaleString('ko-KR')} · {e.acknowledged?'확인됨':<button type="button" disabled={!fresh} onClick={()=>void ack(e.id)}>직접 확인한 사건 표시</button>}</li>)}</ul>{!status?.events.length&&<p>수신한 사건이 없습니다. 정상 판정이라는 뜻은 아닙니다.</p>}</section>;
}
