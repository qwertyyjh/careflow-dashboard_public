'use client';
import {useEffect,useRef,useState} from 'react';
import {useJetsonSession} from './JetsonSession';
import {createFramePoller,videoRecoveryDue} from './frame-poller.mjs';
import {waitForIceGathering} from './webrtc-ice.mjs';
import {downloadVideoDiagnostics,recordVideoDiagnostic} from './video-diagnostics';

export default function JetsonLiveVideo({visible,captureId,onReady,cameraId}:{visible:boolean;captureId:string;cameraId?:string;onReady:(ready:boolean)=>void}){
  const session=useJetsonSession(),video=useRef<HTMLVideoElement>(null);
  const request=useRef(session.cameraRequest);useEffect(()=>{request.current=session.cameraRequest;},[session.cameraRequest]);
  const readyCallback=useRef(onReady);useEffect(()=>{readyCallback.current=onReady;},[onReady]);
  const restart=useRef<()=>void>(()=>{});
  const [message,setMessage]=useState('실시간 영상 연결 중…'),[frame,setFrame]=useState(''),[useFrame,setUseFrame]=useState(true),[fps,setFps]=useState(0),[bufferMs,setBufferMs]=useState(0);
  useEffect(()=>()=>{if(frame.startsWith('blob:'))URL.revokeObjectURL(frame);},[frame]);
  const targetCamera=cameraId??session.selectedCamera;
  const alignedPose=(session.cameras.find(camera=>camera.cameraId===targetCamera)||session.status)?.poseOverlayMode==='frame-aligned-v1';
  useEffect(()=>{
    if(!visible||!session.connection||!captureId){readyCallback.current(false);return;}
    const el=video.current!,target=targetCamera;
    const call=(path:string,body?:unknown)=>request.current(target,path,body);
    const allowRtc=!/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    const log=(event:string,detail?:string,code?:number)=>recordVideoDiagnostic({event,camera:target||'default',...(detail?{detail}:{}),...(code?{code}:{})});
    let disposed=false,peer:RTCPeerConnection|null=null,remoteId='',mode:'rtc'|'snapshot'|'blocked'='rtc';
    let lastFrame=0,lastSnapshot=0,connectedAt=performance.now(),frames=0,count=0,lastTime=performance.now(),frameCallback=0,lastVideoTime=-1;
    let retryAt=0,probing=false,lastFallbackReason='';
    const resetTimer=setTimeout(()=>{setFrame('');setUseFrame(true);setFps(0);setBufferMs(0);},0);
    let onscreen=true,attempt=0,checking=false,lastStats=0,previousDelay=0,previousEmitted=0;
    const observer=new IntersectionObserver(entries=>{onscreen=entries[0]?.isIntersecting??false;if(!onscreen||document.hidden)pauseVideo();else if(mode==='snapshot'){poller.start();retryAt=0;}});
    observer.observe(el);
    function preserveFrame(){
      if(!lastFrame||!el.videoWidth||!el.videoHeight)return;
      try{const canvas=document.createElement('canvas');canvas.width=el.videoWidth;canvas.height=el.videoHeight;canvas.getContext('2d')?.drawImage(el,0,0);setFrame(canvas.toDataURL('image/jpeg',.75));}catch{/* A cached preview is optional. */}
    }
    function closePeer(){
      attempt++;const id=remoteId;remoteId='';if(id)void call('/rtc/close',{id}).catch(()=>{});
      if(peer){peer.onconnectionstatechange=null;peer.ontrack=null;peer.close();peer=null;}
      el.srcObject=null;lastFrame=0;lastVideoTime=-1;previousDelay=0;previousEmitted=0;setBufferMs(0);
    }
    function fallback(reason='unknown'){
      if(disposed||mode==='blocked')return;
      log('rtc_fallback',reason);
      lastFallbackReason=reason;
      if(mode==='snapshot'){closePeer();probing=false;retryAt=performance.now()+10000;return;}
      preserveFrame();mode='snapshot';closePeer();probing=false;retryAt=performance.now()+10000;setUseFrame(true);setFps(0);readyCallback.current(false);
      setMessage(reason==='tailnet_candidate_missing'?'실시간 연결 불가 · 이 브라우저에서 Tailscale 경로를 찾지 못해 최신 화면으로 전환합니다.':'실시간 연결 복구 중 · 고화질 최신 화면을 불러옵니다.');
      if(onscreen&&!document.hidden)poller.start();
    }
    const poller=createFramePoller({
      interval:250,maxRetryDelay:1000,
      load:async()=>{
        const response=await call(alignedPose?'/frame-overlay':'/frame');
        if(!response.headers.get('content-type')?.toLowerCase().startsWith('image/jpeg'))throw Error('카메라 영상 형식 확인 필요');
        const blob=await response.blob();if(blob.size<4||blob.size>2700000)throw Error('카메라 영상 크기 확인 필요');
        return blob;
      },
      onFrame:async(blob:Blob)=>{
        const url=URL.createObjectURL(blob),image=new Image();image.src=url;
        try{await image.decode();if(disposed||mode!=='snapshot'||document.hidden||!onscreen){URL.revokeObjectURL(url);return;}setFrame(url);if(!lastSnapshot)log('snapshot_first_frame');lastSnapshot=performance.now();setUseFrame(true);readyCallback.current(true);setMessage(lastFallbackReason==='tailnet_candidate_missing'?'최신 화면 수신 중 · 브라우저의 Tailscale 영상 경로를 찾지 못했습니다.':'고화질 최신 화면 수신 중 · 실시간 연결 자동 복구 중');}
        catch(error){URL.revokeObjectURL(url);throw error;}
      },
      onError:(error:{status?:number;name?:string})=>{if(disposed)return;readyCallback.current(false);log('snapshot_error',error?.name||'request_failed',error?.status);if([401,403].includes(error?.status||0)){mode='blocked';probing=false;closePeer();setMessage('영상 접근 권한 확인 필요 · 연결 설정을 확인한 뒤 다시 연결하세요.');}else setMessage('영상 수신 지연 · 마지막 수신 화면 · 자동 복구 중');},
    });
    const markFrame=()=>{if(disposed)return;if(mode==='rtc'||probing){if(probing){probing=false;mode='rtc';poller.stop();log('rtc_recovered');}if(!lastFrame)log('rtc_first_frame');lastFrame=performance.now();frames++;setUseFrame(false);}if(el.requestVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);};
    if(el.requestVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);
    const monitor=setInterval(()=>{
      if(disposed)return;const now=performance.now();
      if(!el.requestVideoFrameCallback&&probing&&el.readyState>=2&&el.currentTime!==lastVideoTime){probing=false;mode='rtc';poller.stop();lastFrame=now;lastVideoTime=el.currentTime;frames++;setUseFrame(false);}
      if(mode==='rtc'){
        if(!el.requestVideoFrameCallback&&el.readyState>=2&&el.currentTime!==lastVideoTime){lastVideoTime=el.currentTime;lastFrame=now;frames++;setUseFrame(false);}
        const live=lastFrame>0&&now-lastFrame<2500;readyCallback.current(live);
        setFps(live?Math.max(0,Math.round((frames-count)*1000/(now-lastTime))):0);count=frames;lastTime=now;
        if(live)setMessage('실시간 영상 수신 중');
        if(peer?.connectionState==='connected'&&!checking&&!document.hidden&&now-lastStats>=1000){
          const pc=peer;checking=true;lastStats=now;
          void pc.getStats().then(stats=>{if(disposed||peer!==pc)return;stats.forEach(report=>{
            if(report.type!=='inbound-rtp'||(report.kind||report.mediaType)!=='video')return;
            const emitted=report.jitterBufferEmittedCount,delay=report.jitterBufferDelay;
            if(typeof emitted==='number'&&typeof delay==='number'&&emitted>previousEmitted){
              // A temporarily deep jitter buffer still carries continuous
              // video. Report it, but do not replace it with 5 fps snapshots.
              const ms=1000*(delay-previousDelay)/(emitted-previousEmitted);
              if(Number.isFinite(ms))setBufferMs(Math.max(0,Math.round(ms)));
            }
            previousDelay=delay||0;previousEmitted=emitted||0;
          });}).catch(()=>{}).finally(()=>{checking=false;});
        }
        if(!live&&videoRecoveryDue({now,lastFrame,startedAt:connectedAt,onscreen,hidden:document.hidden}))fallback(lastFrame?'video_frame_stalled':'no_first_video_frame');
      }else if(mode==='snapshot'){
        if(probing&&now-connectedAt>=8000){log('rtc_probe_timeout');closePeer();probing=false;retryAt=now+10000;}
        if(allowRtc&&!probing&&now>=retryAt&&onscreen&&!document.hidden)void start(true);
        const live=lastSnapshot>0&&now-lastSnapshot<3000;readyCallback.current(live);
        if(!live&&lastSnapshot)setMessage('영상 수신 지연 · 마지막 수신 화면 · 자동 복구 중');
      }
    },250);
    async function start(background=false){
      if(disposed)return;
      if(!allowRtc){mode='snapshot';setUseFrame(true);setMessage('고화질 최신 화면을 불러옵니다.');poller.start();return;}
      log(background?'rtc_probe_start':'rtc_start');
      if(background){closePeer();probing=true;}
      else {poller.stop();preserveFrame();closePeer();probing=false;mode='rtc';lastSnapshot=0;setUseFrame(true);setFps(0);readyCallback.current(false);setMessage('실시간 영상 연결 중…');}
      connectedAt=performance.now();
      const version=attempt;
      try{
        const pc=new RTCPeerConnection({iceServers:[]});peer=pc;
        pc.oniceconnectionstatechange=()=>{if(!disposed&&peer===pc)log('ice_state',pc.iceConnectionState);};
        const tr=pc.addTransceiver('video',{direction:'recvonly'});
        if('jitterBufferTarget' in tr.receiver){try{(tr.receiver as RTCRtpReceiver&{jitterBufferTarget:number}).jitterBufferTarget=0;}catch{/* Browser chooses its supported minimum. */}}
        pc.ontrack=e=>{if(disposed||peer!==pc)return;log('rtc_track_received');e.track.onended=()=>log('rtc_track_ended');try{e.track.contentHint='motion';}catch{/* Optional browser hint. */}el.srcObject=new MediaStream([e.track]);void el.play().catch(error=>{if(!disposed&&peer===pc){log('video_play_error',error?.name||'unknown');if(error?.name==='NotAllowedError')setMessage('영상 재생 버튼을 눌러 주세요.');else fallback('video_play_error');}});};
        pc.onconnectionstatechange=()=>{if(disposed||peer!==pc)return;log('rtc_state',pc.connectionState);if(['failed','closed'].includes(pc.connectionState))fallback('rtc_'+pc.connectionState);};
        await pc.setLocalDescription(await pc.createOffer());
        await waitForIceGathering(pc);
        const candidates=(pc.localDescription?.sdp||'').split('\n').filter(line=>line.startsWith('a=candidate:'));
        const tailnetCandidates=candidates.filter(line=>/\s100\.(?:6[4-9]|[7-9]\d|1\d\d|12[0-7])\./.test(line));
        log('ice_gathered',`candidates=${candidates.length};tailnet=${tailnetCandidates.length}`);
        if(!tailnetCandidates.length)log('tailnet_candidate_missing','Browser supplied no direct tailnet ICE candidate');
        if(disposed||peer!==pc||version!==attempt)return;
        const response=await call('/rtc/offer',{type:'offer',sdp:pc.localDescription?.sdp,...(alignedPose?{poseOverlay:'frame-aligned-v1'}:{})}),answer=await response.json();
        const validId=typeof answer.id==='string'&&/^[A-Za-z0-9_-]{32}$/.test(answer.id);
        if(disposed||peer!==pc||version!==attempt){if(validId)void call('/rtc/close',{id:answer.id}).catch(()=>{});return;}
        if(validId)remoteId=answer.id;
        if(!validId||answer.type!=='answer'||typeof answer.sdp!=='string'||answer.sdp.length>20000||answer.captureId!==captureId)throw Error('젯슨 영상 연결 정보 확인 필요');
        await pc.setRemoteDescription({type:'answer',sdp:answer.sdp});
        log('rtc_answer_applied');
      }catch(error){
        if(disposed||version!==attempt)return;
        log('rtc_start_error',(error as Error)?.name||'request_failed',(error as {status?:number})?.status);
        if([401,403].includes((error as {status?:number})?.status||0)){mode='blocked';probing=false;poller.stop();closePeer();setMessage('영상 접근 권한 확인 필요 · 연결 설정을 확인한 뒤 다시 연결하세요.');}
        else fallback('rtc_start_error');
      }
    }
    restart.current=()=>{log('user_restart');void start();};
    function pauseVideo(){
      if(disposed||mode==='blocked')return;
      preserveFrame();poller.stop();closePeer();probing=false;mode='snapshot';lastSnapshot=0;retryAt=0;
      setUseFrame(true);setFps(0);readyCallback.current(false);setMessage('화면을 다시 보면 최신 영상을 연결합니다.');
    }
    const resume=()=>{if(disposed)return;if(document.hidden||!onscreen){pauseVideo();return;}if(mode==='snapshot'){poller.start();retryAt=0;}else if(mode==='rtc'){connectedAt=performance.now();void el.play().catch(()=>{});}};
    document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);
    if(!document.hidden){if(allowRtc)void start();else{mode='snapshot';poller.start();setMessage('고화질 최신 화면을 불러옵니다.');}}else pauseVideo();
    return()=>{disposed=true;clearTimeout(resetTimer);poller.stop();observer.disconnect();document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);clearInterval(monitor);if(frameCallback)el.cancelVideoFrameCallback?.(frameCallback);restart.current=()=>{};closePeer();readyCallback.current(false);};
  },[session.connection,visible,captureId,targetCamera,alignedPose]);
  return <>
    <video ref={video} autoPlay muted playsInline aria-label="젯슨 실시간 웹캠 영상" style={{display:visible?'block':'none',width:'100%',height:'100%',objectFit:'contain',background:'#111'}}/>
    {visible&&useFrame&&frame&&<img src={frame} alt="젯슨 최신 수신 화면" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain',pointerEvents:'none'}}/>}
    {visible&&useFrame&&!frame&&<div role="status" style={{position:'absolute',inset:0,display:'grid',placeItems:'center',padding:24,color:'#fff',textAlign:'center',pointerEvents:'none'}}>카메라 영상을 연결하고 있습니다.<br/>연결을 복구하며 고화질 최신 화면을 불러옵니다.</div>}
    <span role="status" style={{position:'absolute',left:8,bottom:8,maxWidth:'calc(100% - 16px)',padding:'4px 8px',borderRadius:5,background:'rgba(0,0,0,.75)',color:'#fff',fontSize:12,pointerEvents:'none'}}>{message}{fps>0?` · ${fps} fps`:''}{bufferMs>=250?` · 재생 대기 ${(bufferMs/1000).toFixed(1)}초`:''}</span>
    <button type="button" style={{position:'absolute',top:8,right:8,fontSize:12,padding:'5px 8px'}} onClick={()=>restart.current()}>최신 영상 다시 받기</button>
    <button type="button" style={{position:'absolute',top:48,right:8,fontSize:12,padding:'5px 8px'}} onClick={downloadVideoDiagnostics}>영상 진단 기록 저장</button>
    {message==='영상 재생 버튼을 눌러 주세요.'&&<button style={{position:'absolute',top:8,left:8}} onClick={()=>void video.current?.play().catch(()=>restart.current())}>영상 재생</button>}
  </>;
}
