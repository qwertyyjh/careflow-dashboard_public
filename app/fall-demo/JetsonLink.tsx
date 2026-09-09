'use client';
import {useEffect,useRef,useState,type RefObject} from 'react';
import {identityAuth} from '../identity-client';
import {onAuthStateChanged} from 'firebase/auth';
import {iceReady} from './PhoneCamera';
import {cameraApiOrigin} from './api';
import {jetsonLink} from './jetson-links.mjs';
import {announceFall,receiveFalls,type FallNotice} from './FallWarning';

async function exchange(action:string,body:unknown) {
  const token=await identityAuth?.currentUser?.getIdToken();
  if(!token)throw Error('두 기기에서 같은 계정으로 로그인하세요.');
  const response=await fetch(`${cameraApiOrigin()}/api/jetson-pair/${action}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'연결 실패'),{status:response.status,retryAt:result.retryAt});
  return result;
}
type Receiver={id:string;receiverToken:string};
const formatCode=(value:string)=>{const digits=value.replace(/\D/g,'').slice(0,8);return digits.length>4?`${digits.slice(0,4)}-${digits.slice(4)}`:digits;};

export default function JetsonLink({videoRef,capture,roomId,count,onConnected,onBeforeReceive}:{videoRef:RefObject<HTMLVideoElement|null>;capture:boolean;roomId:string;count:number;onConnected:()=>void;onBeforeReceive:()=>void}) {
  const [input,setInput]=useState(''),[code,setCode]=useState(''),[origin,setOrigin]=useState('');
  const [message,setMessage]=useState('PC에서 코드를 만들고, 같은 계정의 Jetson에서 입력하세요.');
  const [busy,setBusy]=useState(false),[remaining,setRemaining]=useState(0),[blockedUntil,setBlockedUntil]=useState(0);
  const [analysis,setAnalysis]=useState('감지 실행 여부 미확인');
  const [copyMessage,setCopyMessage]=useState('');
  const peer=useRef<RTCPeerConnection|null>(null),owned=useRef<MediaStream|null>(null),channel=useRef<RTCDataChannel|null>(null);
  const generation=useRef(0),lastHealth=useRef(0),deadline=useRef(0),receiver=useRef<Receiver|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const callbacks=useRef({onConnected,onBeforeReceive});useEffect(()=>{callbacks.current={onConnected,onBeforeReceive};},[onConnected,onBeforeReceive]);
  async function copyCaptureAddress() {
    try {if(!navigator.clipboard)throw Error();await navigator.clipboard.writeText(jetsonLink(origin,'capture',roomId,count));setCopyMessage('촬영 화면 주소를 복사했습니다.');}
    catch {setCopyMessage('위 주소를 선택해서 복사하세요.');}
  }
  function dispose() {
    generation.current++;if(timer.current)clearTimeout(timer.current);timer.current=null;
    const old=receiver.current;receiver.current=null;
    if(old)void exchange('cancel',old).catch(()=>{});
    peer.current?.close();peer.current=null;channel.current=null;
    const stream=owned.current;owned.current=null;stream?.getTracks().forEach(t=>t.stop());
    if(videoRef.current?.srcObject===stream)videoRef.current.srcObject=null;
    deadline.current=0;lastHealth.current=0;
  }
  function end() {dispose();setBusy(false);setCode('');setRemaining(0);setAnalysis('감지 실행 여부 미확인');}
  useEffect(()=>{
    const lifecycle=generation;const initial=identityAuth?.currentUser?.uid;
    queueMicrotask(()=>{setOrigin(location.origin);});
    const off=identityAuth?onAuthStateChanged(identityAuth,user=>{if(user?.uid!==initial){end();setInput('');setBlockedUntil(0);setMessage('계정 변경으로 연결과 코드를 폐기했습니다.');}}):()=>{};
    const send=(event:Event)=>{const notice=(event as CustomEvent<FallNotice>).detail;if(capture&&channel.current?.readyState==='open'&&!notice.simulation)channel.current.send(JSON.stringify(notice));};
    const health=(event:Event)=>{if(capture&&channel.current?.readyState==='open')channel.current.send(JSON.stringify({kind:'analysis',...(event as CustomEvent).detail}));};
    const hidden=()=>{if(document.hidden){end();setMessage('화면을 벗어나 연결을 종료했습니다. 새 코드로 다시 연결하세요.');}};
    window.addEventListener('careflow-fall',send);window.addEventListener('careflow-analysis',health);document.addEventListener('visibilitychange',hidden);
    const tick=setInterval(()=>{setRemaining(Math.max(0,Math.ceil((deadline.current-Date.now())/1000)));if(!capture&&Date.now()-lastHealth.current>6500)setAnalysis('감지 상태 수신 없음 · 촬영 기기를 확인하세요.');setBlockedUntil(n=>n&&n<Date.now()?0:n);},1000);
    return()=>{off();clearInterval(tick);lifecycle.current++;dispose();window.removeEventListener('careflow-fall',send);window.removeEventListener('careflow-analysis',health);document.removeEventListener('visibilitychange',hidden);};
    // Room/bed changes invalidate this security context and outstanding requests.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[capture,roomId,count]);
  function makePeer(gen:number) {
    const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});peer.current=p;
    p.onconnectionstatechange=()=>{if(gen!==generation.current||peer.current!==p)return;
      if(p.connectionState==='connected'){setBusy(false);setCode('');deadline.current=0;setMessage('코드 확인 완료 · Jetson ↔ PC 영상 연결됨');}
      if(['failed','disconnected','closed'].includes(p.connectionState)){end();setMessage('영상 연결이 끊겼습니다. 새 코드로 다시 연결하세요.');}
    };return p;
  }
  function listenAlerts(c:RTCDataChannel,gen:number) {
    channel.current=c;c.onmessage=event=>{try {
      if(gen!==generation.current||typeof event.data!=='string'||event.data.length>1024)return;
      const notice=JSON.parse(event.data);
      if(notice.kind==='analysis'&&notice.roomId===roomId&&typeof notice.active==='boolean'){lastHealth.current=Date.now();setAnalysis(notice.active?'Jetson 감지 실행 중':'Jetson 감지 중지 · 촬영 기기에서 시작하세요.');return;}
      if(typeof notice.id==='string'&&typeof notice.area==='string'&&notice.area.startsWith(`${roomId}호 `)&&notice.simulation===false&&Number.isFinite(Date.parse(notice.at)))announceFall(notice);
    }catch{/* Peer input is not trusted as a valid fall by default. */}};
  }
  function connectionTimeout(p:RTCPeerConnection) {if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{if(peer.current===p&&p.connectionState!=='connected'){end();setMessage('직접 연결 실패 · 같은 유선망/Wi-Fi에서 새 코드로 다시 시도하세요.');}},15000);}
  async function startReceiver() {
    end();setBusy(true);const gen=generation.current;
    try {
      if(!identityAuth?.currentUser)throw Error('로그인이 필요합니다.');
      callbacks.current.onBeforeReceive();const p=makePeer(gen);
      p.addTransceiver('video',{direction:'recvonly'});listenAlerts(p.createDataChannel('careflow-alerts'),gen);
      p.ontrack=event=>{if(gen!==generation.current||!videoRef.current)return;const stream=event.streams[0]||new MediaStream([event.track]);owned.current=stream;videoRef.current.srcObject=stream;void videoRef.current.play().then(()=>{if(gen===generation.current){callbacks.current.onConnected();receiveFalls();}}).catch(()=>setMessage('영상 재생을 허용하고 다시 연결하세요.'));};
      await p.setLocalDescription(await p.createOffer());await iceReady(p);if(gen!==generation.current)return;
      const data=await exchange('create',{offer:p.localDescription!.sdp,room:roomId,beds:count});
      const credentials={id:data.id,receiverToken:data.receiverToken};
      if(gen!==generation.current){void exchange('cancel',credentials).catch(()=>{});return;}
      receiver.current=credentials;setCode(data.code);deadline.current=Date.now()+data.expiresAt-data.serverNow;setRemaining(Math.ceil((data.expiresAt-data.serverNow)/1000));
      setMessage('이 코드를 Jetson에 입력하세요. 2분 후 새 코드로 자동 변경됩니다.');
      while(gen===generation.current) {
        await new Promise(resolve=>setTimeout(resolve,2000));if(gen!==generation.current)return;
        let result;
        try {result=await exchange('poll',credentials);}catch(error){if((error as {status?:number}).status===410&&gen===generation.current){void startReceiver();return;}throw error;}
        if(gen!==generation.current)return;
        deadline.current=Date.now()+result.expiresAt-result.serverNow;
        if(result.claimed){setCode('');setMessage('코드가 사용되어 폐기되었습니다. Jetson 영상 연결 중…');}
        if(result.answer) {
          await p.setRemoteDescription({type:'answer',sdp:result.answer});if(gen!==generation.current)return;
          await exchange('complete',credentials);if(gen!==generation.current)return;receiver.current=null;deadline.current=0;connectionTimeout(p);return;
        }
      }
    }catch(error){if(gen===generation.current){end();setMessage(error instanceof Error?error.message:'코드 생성 실패');}}
  }
  async function connectCapture() {
    if(!/^\d{4}-\d{4}$/.test(input)){setMessage('PC에 표시된 숫자 8자리를 입력하세요.');return;}
    end();setBusy(true);const gen=generation.current;
    try {
      const video=videoRef.current;if(!video||video.readyState<2||video.paused)throw Error('Jetson에서 웹캠 영상을 먼저 연결하세요.');
      const data=await exchange('claim',{code:input,room:roomId,beds:count});if(gen!==generation.current)return;setInput('');
      let stream:MediaStream;
      if(video.srcObject instanceof MediaStream)stream=new MediaStream(video.srcObject.getVideoTracks().map(track=>track.clone()));
      else {const source=video as HTMLVideoElement&{captureStream?:()=>MediaStream};if(!source.captureStream)throw Error('이 Chromium은 재생 영상 전송을 지원하지 않습니다. USB 웹캠을 사용하세요.');stream=source.captureStream();}
      owned.current=stream;const p=makePeer(gen);p.ondatachannel=event=>{if(gen===generation.current)channel.current=event.channel;};
      await p.setRemoteDescription({type:'offer',sdp:data.offer});if(gen!==generation.current)return;
      stream.getTracks().forEach(track=>p.addTrack(track,stream));
      await p.setLocalDescription(await p.createAnswer());await iceReady(p);if(gen!==generation.current)return;
      await exchange('answer',{id:data.id,senderToken:data.senderToken,answer:p.localDescription!.sdp});if(gen!==generation.current)return;
      setMessage('일회용 코드 확인 완료 · PC로 영상 연결 중');connectionTimeout(p);
    }catch(error){if(gen===generation.current){end();setMessage(error instanceof Error?error.message:'연결 실패');const retry=(error as {retryAt?:number}).retryAt;if(retry)setBlockedUntil(retry);}}
  }
  return <section className="phone-camera" aria-label="Jetson 8자리 보안 연결">
    <h3>{capture?'Jetson에서 영상 보내기':'Jetson Nano 간편 연결'}</h3>
    <p>같은 계정 · {roomId}호 · {count}인실끼리만 연결됩니다. URL만으로 카메라에 연결할 수 없습니다.</p>
    <ol><li>젯슨에서 아래 촬영 화면을 열고 같은 계정으로 로그인하세요.</li><li>이 PC에서 코드를 만들고 젯슨에 입력하세요.</li><li>영상이 도착하면 연결 상태를 확인하세요.</li></ol>
    <details><summary>처음 연결하기 · 젯슨에서 열 주소</summary>
      <label>Jetson Chromium에서 열 촬영·감지 URL<input readOnly value={origin?jetsonLink(origin,'capture',roomId,count):''} onFocus={e=>e.currentTarget.select()}/></label>
      <button type="button" disabled={!origin} onClick={()=>void copyCaptureAddress()}>촬영 화면 주소 복사</button>
      <p role="status">{copyMessage}</p>
      <p>이 주소를 젯슨에서 즐겨찾기에 저장하면 다음에 쉽게 열 수 있습니다. 연결할 때마다 새 코드를 사용합니다.</p>
    </details>
    {/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(origin)&&<p role="note">로컬 주소는 이 컴퓨터에서만 열립니다. 서로 다른 기기는 배포된 같은 HTTPS 사이트를 사용하세요.</p>}
    {capture?<>
      <p>웹캠을 먼저 연결한 뒤 코드를 입력하세요. 감지와 알림은 침대 구역을 확인한 후 별도로 시작합니다.</p>
      <label>PC에 표시된 8자리 연결 코드<input aria-label="8자리 연결 코드" value={input} inputMode="numeric" autoComplete="off" maxLength={9} placeholder="0000-0000" onChange={e=>setInput(formatCode(e.target.value))}/></label>
      <button disabled={busy||Boolean(blockedUntil)||!/^\d{4}-\d{4}$/.test(input)} onClick={()=>void connectCapture()}>코드 확인 후 PC에 연결</button>
      {blockedUntil>0&&<p role="alert">입력 제한 중입니다. {new Date(blockedUntil).toLocaleTimeString()} 이후 PC의 새 코드로 시도하세요.</p>}
    </>:<>
      <button disabled={busy} onClick={()=>void startReceiver()}>8자리 연결 코드 만들기</button>
      {code&&remaining>0&&<div className="jetson-pair-code"><span>Jetson에 입력할 일회용 코드</span><strong aria-label="PC 연결 코드" style={{display:'block',fontSize:'clamp(24px,6vw,36px)',letterSpacing:'.12em',fontVariantNumeric:'tabular-nums'}}>{code}</strong><span>남은 시간 {remaining}초 · 만료 시 자동 변경</span></div>}
      <button onClick={receiveFalls}>서버 알림만 수신</button>
    </>}
    <button onClick={()=>{end();setInput('');setMessage('연결 종료 · 다음 연결은 새 코드가 필요합니다.');}}>영상 연결 종료 · 코드 폐기</button>
    <p role="status">{message}</p>{!capture&&<p role="status">{analysis}</p>}
    <p>코드는 2분·한 번만 사용합니다. 틀린 입력은 5분 동안 최대 5회입니다. 코드가 바뀌어도 입력 제한은 유지됩니다. 카메라 권한은 직접 허용하고 두 화면을 계속 켜 두세요.</p>
    <p>연결을 기다리는 동안만 코드가 자동으로 바뀝니다. 연결에 사용한 코드는 즉시 폐기하며, 코드 갱신 때문에 재생 중인 영상을 끊지 않습니다.</p>
    <details><summary>젯슨의 Python 인식 영상을 보내려면</summary><p>이 연결은 브라우저가 재생하는 영상을 보냅니다. Python 프로그램의 관절 표시 영상은 해당 프로그램에 전송 기능을 연결해야 합니다. Python 인식이 실행 중이라면 웹캠을 다시 열기 전에 영상 전송 구성을 확인하세요.</p></details>
  </section>;
}
