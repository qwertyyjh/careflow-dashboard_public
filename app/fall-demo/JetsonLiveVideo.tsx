'use client';
import {useEffect,useRef,useState} from 'react';
import {useJetsonSession} from './JetsonSession';

async function waitForIceGathering(pc:RTCPeerConnection){
  if(pc.iceGatheringState==='complete')return;
  await new Promise<void>(resolve=>{
    const timer=setTimeout(done,8000);
    function done(){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();}
    function check(){if(pc.iceGatheringState==='complete')done();}
    pc.addEventListener('icegatheringstatechange',check);
  });
}

// Video is decoded by the browser; no JPEG fetch loop or queued image URLs.
export default function JetsonLiveVideo({visible,captureId,onReady,cameraId}:{visible:boolean;captureId:string;cameraId?:string;onReady:(ready:boolean)=>void}){
  const session=useJetsonSession(),video=useRef<HTMLVideoElement>(null);
  const request=useRef(session.cameraRequest);useEffect(()=>{request.current=session.cameraRequest;},[session.cameraRequest]);
  const [message,setMessage]=useState('실시간 영상 연결 중…'),[fps,setFps]=useState(0),[bufferMs,setBufferMs]=useState<number|null>(null);
  const restart=useRef<()=>void>(()=>{});
  const readyCallback=useRef(onReady);useEffect(()=>{readyCallback.current=onReady;},[onReady]);
  const targetCamera=cameraId??session.selectedCamera;
  useEffect(()=>{
    if(!visible||!session.connection||!captureId){readyCallback.current(false);return;}
    const target=targetCamera;
    const call=(path:string,body?:unknown)=>request.current(target,path,body);
    let disposed=false,peer:RTCPeerConnection|null=null,retry:ReturnType<typeof setTimeout>|undefined,connectTimer:ReturnType<typeof setTimeout>|undefined,disconnectTimer:ReturnType<typeof setTimeout>|undefined;
    let remoteId='',lastFrame=0,presented=0,lastCount=0,lastTime=performance.now(),frameCallback=0,lastVideoTime=-1,connectAt=performance.now();
    const el=video.current!;
    let onscreen=false,checking=false,previousDelay=0,previousEmitted=0,slowSamples=0,lastDecoded=0,lastStatsAt=0;
    const observer=new IntersectionObserver(entries=>{onscreen=entries[0]?.isIntersecting??false;if(onscreen){lastFrame=0;connectAt=performance.now();}});
    observer.observe(el);
    const markFrame=()=>{lastFrame=performance.now();presented++;if(!disposed&&el.requestVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);};
    if(el.requestVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);
    const monitor=setInterval(()=>{
      if(!el.requestVideoFrameCallback&&el.currentTime!==lastVideoTime){lastVideoTime=el.currentTime;lastFrame=performance.now();presented=el.getVideoPlaybackQuality?.().totalVideoFrames||presented+1;}
      const now=performance.now(),rate=Math.max(0,Math.round((presented-lastCount)*1000/(now-lastTime)));
      lastCount=presented;lastTime=now;const live=lastFrame>0&&now-lastFrame<2500;
      readyCallback.current(live);if(el.requestVideoFrameCallback||el.getVideoPlaybackQuality)setFps(live?rate:0);
      if(live)setMessage('실시간 영상 수신 중');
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
    function close(){
      clearTimeout(connectTimer);clearTimeout(disconnectTimer);connectTimer=undefined;disconnectTimer=undefined;
      const id=remoteId;remoteId='';if(id)void call('/rtc/close',{id}).catch(()=>{});
      if(peer){peer.onconnectionstatechange=null;peer.ontrack=null;peer.close();peer=null;}
      el.srcObject=null;lastFrame=0;previousDelay=0;previousEmitted=0;slowSamples=0;lastDecoded=0;lastStatsAt=0;setFps(0);setBufferMs(null);readyCallback.current(false);
    }
    function reconnect(){if(disposed||retry)return;close();setMessage('실시간 영상 재연결 중…');retry=setTimeout(()=>{retry=undefined;void start();},2500);}
    restart.current=reconnect;
    async function start(){
      if(disposed)return;
      const pc=new RTCPeerConnection({iceServers:[]});peer=pc;connectAt=performance.now();
      connectTimer=setTimeout(()=>{if(!disposed&&peer===pc&&pc.connectionState!=='connected')reconnect();},25000);
      try{
        const tr=pc.addTransceiver('video',{direction:'recvonly'});
        // Feature detection keeps older Chromium/Safari working. This is a
        // preferred buffer duration, not a promise of zero network latency.
        if('jitterBufferTarget' in tr.receiver){try{(tr.receiver as RTCRtpReceiver&{jitterBufferTarget:number}).jitterBufferTarget=0;}catch{/* Browser chooses its supported minimum. */}}
        pc.ontrack=e=>{if(disposed||peer!==pc)return;el.srcObject=new MediaStream([e.track]);void el.play().catch(()=>setMessage('영상 재생 버튼을 눌러 주세요.'));};
        pc.onconnectionstatechange=()=>{
          if(disposed||peer!==pc)return;
          if(pc.connectionState==='connected'){clearTimeout(disconnectTimer);disconnectTimer=undefined;clearTimeout(connectTimer);return;}
          // Brief network changes can recover without destroying the video track.
          if(pc.connectionState==='disconnected'){
            setMessage('네트워크 복구 대기 · 영상이 멈추면 자동 재연결합니다.');
            if(!disconnectTimer)disconnectTimer=setTimeout(()=>{disconnectTimer=undefined;if(peer===pc&&pc.connectionState==='disconnected')reconnect();},4000);
          }else if(['failed','closed'].includes(pc.connectionState))reconnect();
        };
        await pc.setLocalDescription(await pc.createOffer());
        // Send the complete offer so the Jetson can validate the browser's
        // private Tailscale candidate and establish the media path.
        await waitForIceGathering(pc);
        const response=await call('/rtc/offer',{type:'offer',sdp:pc.localDescription?.sdp});
        const answer=await response.json();
        if(typeof answer.id!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(answer.id)||answer.type!=='answer'||typeof answer.sdp!=='string'||answer.sdp.length>20000||answer.captureId!==captureId)throw Error('젯슨 영상 연결 정보를 다시 확인합니다.');
        if(disposed||peer!==pc){void call('/rtc/close',{id:answer.id}).catch(()=>{});return;}
        remoteId=answer.id;
        await pc.setRemoteDescription({type:'answer',sdp:answer.sdp});
        if(disposed||peer!==pc)return;
        setMessage('젯슨과 실시간 영상 통로를 연결하는 중…');

      }catch(e){if(!disposed&&peer===pc){setMessage(e instanceof Error&&/[가-힣]/.test(e.message)?e.message:'젯슨 영상 응답 대기 · 자동으로 다시 연결합니다.');if(!retry){close();retry=setTimeout(()=>{retry=undefined;void start();},5000);}}}
    }
    const resume=()=>{if(!document.hidden&&!disposed){void el.play().catch(()=>{});if(!peer&&!retry)void start();else if(peer?.connectionState==='failed')reconnect();}};
    document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);
    void start();
    return()=>{disposed=true;document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);observer.disconnect();restart.current=()=>{};clearInterval(monitor);clearTimeout(retry);if(frameCallback)el.cancelVideoFrameCallback?.(frameCallback);close();};
  },[session.connection,visible,captureId,targetCamera]);
  return <>
    <video ref={video} autoPlay muted playsInline aria-label="젯슨 실시간 웹캠 영상" style={{display:visible?'block':'none',width:'100%',height:'100%',objectFit:'fill',background:'#111'}}/>
    <span role="status" style={{position:'absolute',left:8,bottom:8,maxWidth:'calc(100% - 16px)',padding:'4px 8px',borderRadius:5,background:'rgba(0,0,0,.75)',color:'#fff',fontSize:12,pointerEvents:'none'}}>{message}{fps>0?` · ${fps} fps`:''}{bufferMs!==null?` · 재생 대기 ${(bufferMs/1000).toFixed(1)}초`:''}</span>
    <button type="button" style={{position:'absolute',top:8,right:8,fontSize:12,padding:'5px 8px'}} onClick={()=>restart.current()}>최신 영상 다시 받기</button>
    {message==='영상 재생 버튼을 눌러 주세요.'&&<button style={{position:'absolute',top:8,left:8}} onClick={()=>void video.current?.play()}>영상 재생</button>}
  </>;
}
