'use client';
import {useEffect,useRef,useState,type RefObject} from 'react';
import {identityAuth} from '../identity-client';
import {onAuthStateChanged} from 'firebase/auth';
import {exchange,iceReady} from './PhoneCamera';
import {jetsonLink,parseJetsonLink} from './jetson-links.mjs';
import {announceFall,receiveFalls,type FallNotice} from './FallWarning';
export default function JetsonLink({videoRef,capture,roomId,count,onConnected,onBeforeReceive}:{videoRef:RefObject<HTMLVideoElement|null>;capture:boolean;roomId:string;count:number;onConnected:()=>void;onBeforeReceive:()=>void}){
  const [url,setUrl]=useState(''),[out,setOut]=useState(''),[origin,setOrigin]=useState(''),[message,setMessage]=useState('같은 계정으로 두 기기에 로그인하세요.'),[busy,setBusy]=useState(false);
  const [analysis,setAnalysis]=useState('감지 실행 여부 미확인');
  const lastHealth=useRef(0);
  const peer=useRef<RTCPeerConnection|null>(null),generation=useRef(0),owned=useRef<MediaStream|null>(null),channel=useRef<RTCDataChannel|null>(null),auto=useRef('');
  const callbacks=useRef({onConnected,onBeforeReceive});useEffect(()=>{callbacks.current={onConnected,onBeforeReceive};},[onConnected,onBeforeReceive]);
  function end(){generation.current++;peer.current?.close();peer.current=null;channel.current=null;owned.current?.getTracks().forEach(t=>t.stop());owned.current=null;lastHealth.current=0;setAnalysis('감지 실행 여부 미확인');setBusy(false);setOut('');}
  useEffect(()=>{
    const lifecycle=generation;
    let canceled=false;queueMicrotask(()=>{if(canceled)return;setOrigin(location.origin);if(parseJetsonLink(location.href,location.origin))setUrl(location.href);});
    let owner=identityAuth?.currentUser?.uid||'';
    const off=identityAuth?onAuthStateChanged(identityAuth,u=>{if(owner&&u?.uid!==owner){end();setUrl('');setMessage('계정 변경으로 연결 종료');}owner=u?.uid||'';}):()=>{};
    const send=(e:Event)=>{const n=(e as CustomEvent<FallNotice>).detail;if(capture&&channel.current?.readyState==='open'&&!n.simulation)channel.current.send(JSON.stringify(n));};
    const health=(e:Event)=>{if(capture&&channel.current?.readyState==='open')channel.current.send(JSON.stringify({kind:'analysis',...(e as CustomEvent).detail}));};
    window.addEventListener('careflow-fall',send);
    window.addEventListener('careflow-analysis',health);const watchdog=setInterval(()=>{if(!capture&&Date.now()-lastHealth.current>6500)setAnalysis('감지 상태 수신 없음 · 촬영 기기를 확인하세요.');},3000);
    return()=>{canceled=true;off();clearInterval(watchdog);lifecycle.current++;peer.current?.close();owned.current?.getTracks().forEach(t=>t.stop());window.removeEventListener('careflow-fall',send);window.removeEventListener('careflow-analysis',health);};
  },[capture]);
  function makePeer(){const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});peer.current=p;p.onconnectionstatechange=()=>{if(peer.current!==p)return;if(p.connectionState==='connected'){setBusy(false);setMessage('Jetson ↔ 수신 기기 영상 연결됨');}if(['failed','disconnected','closed'].includes(p.connectionState)){setBusy(false);setMessage('직접 영상 연결 끊김 · 감지 기기와 네트워크를 확인하세요.');}};return p;}
  async function publish(){end();setBusy(true);const gen=generation.current;
    try{const v=videoRef.current;if(!v||v.readyState<2||v.paused)throw Error('Jetson에서 웹캠 또는 Aqara 영상을 먼저 연결하세요.');
      let stream:MediaStream;
      if(v.srcObject instanceof MediaStream)stream=new MediaStream(v.srcObject.getVideoTracks().map(t=>t.clone()));
      else{const video=v as HTMLVideoElement&{captureStream?:()=>MediaStream};if(!video.captureStream)throw Error('이 Chromium은 재생 영상 전송을 지원하지 않습니다. USB 웹캠을 사용하세요.');stream=video.captureStream();}
      owned.current=stream;const p=makePeer();stream.getTracks().forEach(t=>p.addTrack(t,stream));channel.current=p.createDataChannel('careflow-alerts');await p.setLocalDescription(await p.createOffer());await iceReady(p);if(gen!==generation.current)return;
      const data=await exchange('',{type:'offer',sdp:p.localDescription!.sdp});if(gen!==generation.current)return;
      setOut(jetsonLink(location.origin,'receive',roomId,count,data.id));setMessage('수신용 URL을 90초 안에 맥·윈도우의 Jetson Nano 연결칸에 입력하세요.');
      for(let i=0;i<45&&gen===generation.current;i++){await new Promise(r=>setTimeout(r,2000));if(gen!==generation.current)return;const reply=await exchange(`/${data.id}`);if(gen!==generation.current)return;if(reply.answer){await p.setRemoteDescription({type:'answer',sdp:reply.answer});setMessage('영상 직접 연결 중');return;}}
      if(gen===generation.current){end();setMessage('대기 시간 만료 · 수신 URL을 다시 만드세요.');}
    }catch(e){if(gen===generation.current){end();setMessage(e instanceof Error?e.message:'연결 실패');}}
  }
  async function receive(value=url){const parsed=parseJetsonLink(value,location.origin);if(!parsed){setMessage('이 사이트에서 만든 유효한 Jetson 수신 URL을 입력하세요.');return;}end();setBusy(true);const gen=generation.current;
    try{const data=await exchange(`/${parsed.id}`);if(gen!==generation.current)return;callbacks.current.onBeforeReceive();const p=makePeer();
      p.ondatachannel=e=>{channel.current=e.channel;e.channel.onmessage=message=>{try{if(gen!==generation.current||typeof message.data!=='string'||message.data.length>1024)return;const n=JSON.parse(message.data);if(n.kind==='analysis'&&n.roomId===parsed.room&&typeof n.active==='boolean'){lastHealth.current=Date.now();setAnalysis(n.active?'Jetson 감지 실행 중':'Jetson 감지 중지 · 촬영 기기에서 시작하세요.');return;}if(typeof n.id==='string'&&typeof n.area==='string'&&n.area.startsWith(`${parsed.room}호 `)&&n.simulation===false&&Number.isFinite(Date.parse(n.at)))announceFall(n);}catch{/* Invalid peer message is not a fall. */}};};
      p.ontrack=e=>{if(gen!==generation.current||!videoRef.current)return;owned.current=e.streams[0];videoRef.current.srcObject=e.streams[0];void videoRef.current.play().then(()=>{if(gen!==generation.current)return;callbacks.current.onConnected();receiveFalls();}).catch(()=>setMessage('영상 재생 권한을 확인하고 다시 연결하세요.'));};
      await p.setRemoteDescription({type:'offer',sdp:data.offer});await p.setLocalDescription(await p.createAnswer());await iceReady(p);if(gen!==generation.current)return;await exchange(`/${parsed.id}/answer`,{type:'answer',sdp:p.localDescription!.sdp});setMessage('Jetson 영상 연결 중 · 낙상 판정은 Jetson에서 수행');
      setTimeout(()=>{if(peer.current===p&&p.connectionState!=='connected'){end();setMessage('직접 연결 실패 · 같은 유선망/Wi-Fi 또는 관리자가 허용한 네트워크가 필요합니다.');}},15000);
    }catch(e){if(gen===generation.current){end();setMessage(e instanceof Error?e.message:'수신 실패');}}
  }
  const receiveRef=useRef(receive);useEffect(()=>{receiveRef.current=receive;});
  useEffect(()=>{if(capture||auto.current===url||!parseJetsonLink(url,location.origin)||!identityAuth?.currentUser)return;auto.current=url;void receiveRef.current(url);},[url,capture]);
  return <section className="phone-camera" aria-label="Jetson URL 연결"><h3>{capture?'Jetson 촬영·감지 기기':'Jetson Nano 영상·알림 받기'}</h3>
    <label>Jetson Chromium에서 열 촬영·감지 URL<input readOnly value={origin?jetsonLink(origin,'capture',roomId,count):''} onFocus={e=>e.currentTarget.select()}/></label>
    {/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(origin)&&<p role="note">현재 주소는 이 컴퓨터 전용 로컬 미리보기입니다. 다른 기기에 이 주소를 입력해도 연결되지 않습니다. 두 기기에서 접근 가능한 동일한 HTTPS 사이트에 이번 변경을 배포한 뒤 사용하세요.</p>}
    {capture?<><p>① USB/Aqara 영상 연결 → ② 침대 구역 확인·감지 시작 → ③ 아래에서 수신 URL 만들기. 촬영 기기의 화면·브라우저를 유지하세요.</p><button disabled={busy} onClick={()=>void publish()}>맥·윈도우 수신 URL 만들기</button>{out&&<><label>수신용 URL<input readOnly value={out} onFocus={e=>e.currentTarget.select()}/></label><button onClick={()=>void navigator.clipboard.writeText(out).then(()=>setMessage('수신 URL 복사 완료')).catch(()=>setMessage('입력칸의 URL을 직접 복사하세요.'))}>수신 URL 복사</button></>}</>:<><label>Jetson에서 만든 수신용 URL<input value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://…/?edge=receive…#pair=…" autoComplete="off"/></label><button disabled={busy} onClick={()=>void receive()}>영상·낙상 알림 연결</button><button onClick={receiveFalls}>서버 알림만 수신</button></>}
    <button onClick={()=>{end();setMessage('직접 영상 연결 종료 · 서버 알림 수신은 별도로 중지하세요.');}}>영상 연결 종료</button><p role="status">{message}</p>{!capture&&<p role="status">{analysis}</p>}<p>한 수신 URL은 한 기기용입니다. 영상은 직접 전송하며 인터넷망에 따라 연결되지 않을 수 있습니다. 알림의 서버 저장과 원격 영상 연결은 별도 상태입니다.</p>
  </section>;
}
