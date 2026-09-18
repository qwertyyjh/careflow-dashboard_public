'use client';
import {useEffect,useRef,useState} from 'react';
import {useJetsonSession} from './JetsonSession';

// WebRTC is the primary transport. During renegotiation, an authenticated
// latest-frame JPEG stream keeps the camera view visible without queueing old
// frames or allowing a reconnect to replace it with a black surface.
export default function JetsonLiveVideo({visible,captureId,onReady,cameraId}:{visible:boolean;captureId:string;cameraId?:string;onReady:(ready:boolean)=>void}){
  const session=useJetsonSession(),video=useRef<HTMLVideoElement>(null),fallbackImage=useRef<HTMLImageElement>(null);
  const request=useRef(session.cameraRequest);useEffect(()=>{request.current=session.cameraRequest;},[session.cameraRequest]);
  const [message,setMessage]=useState('실시간 영상 연결 중…'),[fps,setFps]=useState(0),[bufferMs,setBufferMs]=useState<number|null>(null),[transport,setTransport]=useState<'webrtc'|'stream'|null>(null);
  const restart=useRef<()=>void>(()=>{});
  const readyCallback=useRef(onReady);useEffect(()=>{readyCallback.current=onReady;},[onReady]);
  const targetCamera=cameraId??session.selectedCamera;
  useEffect(()=>{
    if(!visible||!session.connection||!captureId){readyCallback.current(false);return;}
    const target=targetCamera;
    const call=(path:string,body?:unknown)=>request.current(target,path,body);
    let disposed=false,peer:RTCPeerConnection|null=null,retry:ReturnType<typeof setTimeout>|undefined,connectTimer:ReturnType<typeof setTimeout>|undefined,disconnectTimer:ReturnType<typeof setTimeout>|undefined,fallbackTimer:ReturnType<typeof setTimeout>|undefined;
    let streamAbort:AbortController|undefined,streamReader:ReadableStreamDefaultReader<Uint8Array>|undefined,streamObjectUrl='',currentTransport:'webrtc'|'stream'|null=null;
    let remoteId='',lastFrame=0,presented=0,lastCount=0,lastTime=performance.now(),frameCallback=0,lastVideoTime=-1,connectAt=performance.now();
    const el=video.current!,image=fallbackImage.current!;
    let onscreen=false,checking=false,previousDelay=0,previousEmitted=0,slowSamples=0,lastDecoded=0,lastStatsAt=0;
    const observer=new IntersectionObserver(entries=>{onscreen=entries[0]?.isIntersecting??false;if(onscreen){lastFrame=0;connectAt=performance.now();}});
    observer.observe(el);
    const hasVideoFrameCallback=typeof el.requestVideoFrameCallback==='function';
    const hasPlaybackQuality=typeof el.getVideoPlaybackQuality==='function';
    const markFrame=()=>{lastFrame=performance.now();presented++;if(!disposed&&hasVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);};
    if(hasVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);
    function setTransportMode(mode:'webrtc'|'stream'|null){currentTransport=mode;setTransport(mode);}
    function stopFallback(){
      streamAbort?.abort();streamAbort=undefined;void streamReader?.cancel().catch(()=>{});streamReader=undefined;
      if(streamObjectUrl){URL.revokeObjectURL(streamObjectUrl);streamObjectUrl='';}
      if(image)image.removeAttribute('src');
    }
    async function startFallback(){
      if(disposed||streamAbort)return;
      const controller=new AbortController();streamAbort=controller;setTransportMode('stream');setMessage('실시간 영상 보조 경로 연결 중…');
      try{
        const response=await call('/stream');
        if(!response.ok||!response.body)throw Error('젯슨 보조 영상 응답을 받지 못했습니다.');
        const reader=response.body.getReader();streamReader=reader;const decoder=new TextDecoder();let pending='';
        while(!disposed&&!controller.signal.aborted){
          const {done,value}=await reader.read();if(done)break;pending+=decoder.decode(value,{stream:true});
          const lines=pending.split('\n');pending=lines.pop()||'';
          for(const line of lines){
            if(!line)continue;
            let packet:{jpeg?:string;captureId?:string;waiting?:boolean};try{packet=JSON.parse(line);}catch{continue;}
            if(packet.waiting||packet.captureId!==captureId||!packet.jpeg)continue;
            const binary=atob(packet.jpeg),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
            const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
            const old=streamObjectUrl;streamObjectUrl=url;image.src=url;if(old)URL.revokeObjectURL(old);
            lastFrame=performance.now();presented++;setTransportMode('stream');setMessage('실시간 영상 수신 중 · 저지연 보조 경로');
          }
        }
      }catch(e){if(!disposed&&!controller.signal.aborted)setMessage(e instanceof Error?e.message:'젯슨 보조 영상 연결 실패');}
      finally{
        if(streamAbort===controller){
          streamAbort=undefined;streamReader=undefined;
          // The endpoint intentionally has a bounded lifetime. Re-open it when
          // it ends unexpectedly, unless WebRTC has already taken over.
          if(!disposed&&!controller.signal.aborted&&currentTransport==='stream'){
            fallbackTimer=setTimeout(()=>{fallbackTimer=undefined;void startFallback();},300);
          }
        }
      }
    }
    const monitor=setInterval(()=>{
      if(!hasVideoFrameCallback&&el.currentTime!==lastVideoTime){lastVideoTime=el.currentTime;lastFrame=performance.now();presented=hasPlaybackQuality?el.getVideoPlaybackQuality().totalVideoFrames:presented+1;}
      const now=performance.now(),rate=Math.max(0,Math.round((presented-lastCount)*1000/(now-lastTime)));
      lastCount=presented;lastTime=now;const live=lastFrame>0&&now-lastFrame<2500;
      readyCallback.current(live);if(hasVideoFrameCallback||hasPlaybackQuality)setFps(live?rate:0);
      if(live&&currentTransport!=='stream')setMessage('실시간 영상 수신 중');
      else if(peer?.connectionState==='connected')setMessage('영상 갱신 대기 · 멈춤이 계속되면 자동으로 다시 연결합니다.');
      // Browsers may suspend off-screen/background video presentation. That is
      // not a broken network connection and must not cause a reconnect loop.
      if(onscreen&&!document.hidden&&peer?.connectionState==='connected'&&now-(lastFrame||connectAt)>8000)reconnect();
      if(peer?.connectionState==='connected'&&!checking&&!document.hidden){
        const pc=peer;checking=true;
        void pc.getStats().then(stats=>{
          if(disposed||peer!==pc)return;
          stats.forEach(report=>{
            if(report.type!=='inbound-rtp'||(report.kind||report.mediaType)!=='video')return;
            if(typeof report.framesDecoded==='number'&&typeof report.timestamp==='number'){
              if(lastStatsAt&&report.timestamp>lastStatsAt)setFps(Math.max(0,Math.round(1000*(report.framesDecoded-lastDecoded)/(report.timestamp-lastStatsAt))));
              lastDecoded=report.framesDecoded;lastStatsAt=report.timestamp;
            }
            const emitted=report.jitterBufferEmittedCount,delay=report.jitterBufferDelay;
            if(typeof emitted==='number'&&typeof delay==='number'&&emitted>previousEmitted){
              const ms=Math.max(0,1000*(delay-previousDelay)/(emitted-previousEmitted));setBufferMs(Math.round(ms));
              slowSamples=ms>2000?slowSamples+1:0;
              if(onscreen&&slowSamples>=3&&performance.now()-connectAt>20000)reconnect();
            }
            previousDelay=delay||0;previousEmitted=emitted||0;
          });
        }).catch(()=>{}).finally(()=>{checking=false;});
      }
    },1000);
    function close(clearVideo=false){
      clearTimeout(connectTimer);clearTimeout(disconnectTimer);connectTimer=undefined;disconnectTimer=undefined;
      clearTimeout(fallbackTimer);fallbackTimer=undefined;
      const id=remoteId;remoteId='';if(id)void call('/rtc/close',{id}).catch(()=>{});
      if(peer){peer.onconnectionstatechange=null;peer.ontrack=null;peer.close();peer=null;}
      if(clearVideo)el.srcObject=null;
      lastFrame=0;previousDelay=0;previousEmitted=0;slowSamples=0;lastDecoded=0;lastStatsAt=0;setFps(0);setBufferMs(null);if(clearVideo)setTransportMode(null);readyCallback.current(false);
    }
    function reconnect(){if(disposed||retry)return;close();setMessage('실시간 영상 재연결 중…');retry=setTimeout(()=>{retry=undefined;void start();},1200);}
    restart.current=reconnect;
    async function start(){
      if(disposed)return;
      const pc=new RTCPeerConnection({iceServers:[]});peer=pc;connectAt=performance.now();
      connectTimer=setTimeout(()=>{if(!disposed&&peer===pc&&pc.connectionState!=='connected'){void startFallback();}},8000);
      try{
        const tr=pc.addTransceiver('video',{direction:'recvonly'});
        // Feature detection keeps older Chromium/Safari working. This is a
        // preferred buffer duration, not a promise of zero network latency.
        if('jitterBufferTarget' in tr.receiver){try{(tr.receiver as RTCRtpReceiver&{jitterBufferTarget:number}).jitterBufferTarget=0;}catch{/* Browser chooses its supported minimum. */}}
        pc.ontrack=e=>{if(disposed||peer!==pc)return;const stream=new MediaStream([e.track]);el.srcObject=stream;stopFallback();setTransportMode('webrtc');void el.play().catch(()=>setMessage('영상 재생 버튼을 눌러 주세요.'));e.track.onunmute=()=>{void el.play().catch(()=>{});};};
        pc.onconnectionstatechange=()=>{
          if(disposed||peer!==pc)return;
          if(pc.connectionState==='connected'){clearTimeout(disconnectTimer);disconnectTimer=undefined;clearTimeout(connectTimer);clearTimeout(fallbackTimer);fallbackTimer=undefined;return;}
          // Brief network changes can recover without destroying the video track.
          if(pc.connectionState==='disconnected'){
            setMessage('네트워크 복구 대기 · 영상이 멈추면 자동 재연결합니다.');
            if(!disconnectTimer)disconnectTimer=setTimeout(()=>{disconnectTimer=undefined;if(peer===pc&&pc.connectionState==='disconnected')reconnect();},4000);
          }else if(['failed','closed'].includes(pc.connectionState)){void startFallback();reconnect();}
        };
        await pc.setLocalDescription(await pc.createOffer());
        // The Jetson endpoint is a non-trickle ICE answerer. Sending the SDP
        // before gathering finishes intermittently omits the browser's
        // Tailscale candidate, which looks like a random black/failed video.
        if(pc.iceGatheringState!=='complete')await new Promise<void>(resolve=>{
          const done=()=>{if(pc.iceGatheringState==='complete'){pc.removeEventListener('icegatheringstatechange',done);resolve();}};
          pc.addEventListener('icegatheringstatechange',done);
          setTimeout(()=>{pc.removeEventListener('icegatheringstatechange',done);resolve();},3000);
        });
        // Browser starts ICE checks against the Jetson's private Tailscale candidate.
        // No public STUN/TURN server is used.
        const response=await call('/rtc/offer',{type:'offer',sdp:pc.localDescription?.sdp});
        const answer=await response.json();
        if(typeof answer.id!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(answer.id)||answer.type!=='answer'||typeof answer.sdp!=='string'||answer.sdp.length>20000||answer.captureId!==captureId)throw Error('젯슨 영상 연결 정보를 다시 확인합니다.');
        if(disposed||peer!==pc){void call('/rtc/close',{id:answer.id}).catch(()=>{});return;}
        remoteId=answer.id;
        await pc.setRemoteDescription({type:'answer',sdp:answer.sdp});
        if(disposed||peer!==pc)return;
        setMessage('젯슨과 실시간 영상 통로를 연결하는 중…');

      }catch(e){if(!disposed&&peer===pc){setMessage(e instanceof Error&&/[가-힣]/.test(e.message)?e.message:'젯슨 영상 응답 대기 · 자동으로 다시 연결합니다.');void startFallback();if(!retry){close();retry=setTimeout(()=>{retry=undefined;void start();},5000);}}}
    }
    const resume=()=>{if(!document.hidden&&!disposed){void el.play().catch(()=>{});if(!peer&&!retry)void start();else if(peer?.connectionState==='failed')reconnect();}};
    document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);
    // Start the authenticated latest-frame path immediately. WebRTC remains
    // primary, but this removes the black first-paint/reconnect window while
    // ICE and SDP negotiation are still in progress.
    void startFallback();
    void start();
    return()=>{disposed=true;document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);observer.disconnect();restart.current=()=>{};clearInterval(monitor);clearTimeout(retry);if(frameCallback)el.cancelVideoFrameCallback?.(frameCallback);stopFallback();close(true);};
  },[session.connection,visible,captureId,targetCamera]);
  return <>
    <video ref={video} autoPlay muted playsInline aria-label="젯슨 실시간 웹캠 영상" style={{display:visible&&transport!=='stream'?'block':'none',width:'100%',height:'100%',objectFit:'fill',background:'#111'}}/>
    <img ref={fallbackImage} alt="젯슨 실시간 웹캠 영상" style={{display:visible&&transport==='stream'?'block':'none',width:'100%',height:'100%',objectFit:'fill',background:'#111'}}/>
    <span role="status" style={{position:'absolute',left:8,bottom:8,maxWidth:'calc(100% - 16px)',padding:'4px 8px',borderRadius:5,background:'rgba(0,0,0,.75)',color:'#fff',fontSize:12,pointerEvents:'none'}}>{message}{fps>0?` · ${fps} fps`:''}{bufferMs!==null?` · 재생 대기 ${(bufferMs/1000).toFixed(1)}초`:''}</span>
    <button type="button" style={{position:'absolute',top:8,right:8,fontSize:12,padding:'5px 8px'}} onClick={()=>restart.current()}>최신 영상 다시 받기</button>
    {message==='영상 재생 버튼을 눌러 주세요.'&&<button style={{position:'absolute',top:8,left:8}} onClick={()=>void video.current?.play()}>영상 재생</button>}
  </>;
}
