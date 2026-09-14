'use client';
import {useEffect,useRef,useState} from 'react';
import {useJetsonSession} from './JetsonSession';

// Video is decoded by the browser; no JPEG fetch loop or queued image URLs.
export default function JetsonLiveVideo({visible,captureId,onReady}:{visible:boolean;captureId:string;onReady:(ready:boolean)=>void}){
  const session=useJetsonSession(),video=useRef<HTMLVideoElement>(null);
  const request=useRef(session.request);useEffect(()=>{request.current=session.request;},[session.request]);
  const [message,setMessage]=useState('실시간 영상 연결 중…'),[fps,setFps]=useState(0);
  useEffect(()=>{
    if(!visible||!session.connection||!captureId){onReady(false);return;}
    let disposed=false,peer:RTCPeerConnection|null=null,retry:ReturnType<typeof setTimeout>|undefined;
    let remoteId='',lastFrame=0,presented=0,lastCount=0,lastTime=performance.now(),frameCallback=0,lastVideoTime=-1,connectAt=performance.now();
    const el=video.current!;
    const markFrame=()=>{lastFrame=performance.now();presented++;if(!disposed&&el.requestVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);};
    if(el.requestVideoFrameCallback)frameCallback=el.requestVideoFrameCallback(markFrame);
    const monitor=setInterval(()=>{
      if(!el.requestVideoFrameCallback&&el.currentTime!==lastVideoTime){lastVideoTime=el.currentTime;lastFrame=performance.now();presented=el.getVideoPlaybackQuality?.().totalVideoFrames||presented+1;}
      const now=performance.now(),rate=Math.max(0,Math.round((presented-lastCount)*1000/(now-lastTime)));
      lastCount=presented;lastTime=now;const live=lastFrame>0&&now-lastFrame<2500;
      onReady(live);setFps(live?rate:0);
      if(live)setMessage('실시간 영상 수신 중');
      else if(peer?.connectionState==='connected')setMessage('영상 갱신 대기 · 멈춤이 계속되면 자동으로 다시 연결합니다.');
      if(peer?.connectionState==='connected'&&now-(lastFrame||connectAt)>8000)reconnect();
    },1000);
    function close(){
      const id=remoteId;remoteId='';if(id)void request.current('/rtc/close',{id}).catch(()=>{});
      if(peer){peer.onconnectionstatechange=null;peer.ontrack=null;peer.close();peer=null;}
      el.srcObject=null;lastFrame=0;onReady(false);
    }
    function reconnect(){if(disposed||retry)return;close();setMessage('실시간 영상 재연결 중…');retry=setTimeout(()=>{retry=undefined;void start();},2500);}
    async function start(){
      if(disposed)return;
      try{
        const pc=new RTCPeerConnection({iceServers:[]});peer=pc;connectAt=performance.now();
        pc.addTransceiver('video',{direction:'recvonly'});
        pc.ontrack=e=>{if(disposed||peer!==pc)return;el.srcObject=new MediaStream([e.track]);void el.play().catch(()=>setMessage('영상 재생 버튼을 눌러 주세요.'));};
        pc.onconnectionstatechange=()=>{if(!disposed&&peer===pc&&['failed','disconnected','closed'].includes(pc.connectionState))reconnect();};
        await pc.setLocalDescription(await pc.createOffer());
        // Browser starts ICE checks against the Jetson's private Tailscale candidate.
        // Sending the initial SDP needs no public STUN server or ICE gathering wait.
        const response=await request.current('/rtc/offer',{type:'offer',sdp:pc.localDescription?.sdp});
        const answer=await response.json();
        if(typeof answer.id!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(answer.id)||answer.type!=='answer'||typeof answer.sdp!=='string'||answer.sdp.length>20000||answer.captureId!==captureId)throw Error('젯슨 영상 연결 정보를 다시 확인합니다.');
        if(disposed||peer!==pc){void request.current('/rtc/close',{id:answer.id}).catch(()=>{});return;}
        remoteId=answer.id;
        await pc.setRemoteDescription({type:'answer',sdp:answer.sdp});
        setMessage('젯슨과 실시간 영상 통로를 연결하는 중…');
        setTimeout(()=>{if(!disposed&&peer===pc&&pc.connectionState!=='connected')reconnect();},20000);
      }catch(e){if(!disposed){setMessage(e instanceof Error?e.message:'실시간 영상 연결 실패');if(!retry){close();retry=setTimeout(()=>{retry=undefined;void start();},5000);}}}
    }
    void start();
    return()=>{disposed=true;clearInterval(monitor);clearTimeout(retry);if(frameCallback)el.cancelVideoFrameCallback?.(frameCallback);close();};
  },[session.connection,visible,captureId,onReady]);
  return <>
    <video ref={video} autoPlay muted playsInline aria-label="젯슨 실시간 웹캠 영상" style={{display:visible?'block':'none',width:'100%',height:'100%',objectFit:'fill',background:'#111'}}/>
    <span role="status" style={{position:'absolute',left:8,bottom:8,padding:'4px 8px',borderRadius:5,background:'rgba(0,0,0,.75)',color:'#fff',fontSize:12,pointerEvents:'none'}}>{message}{fps>0?` · ${fps} fps`:''}</span>
    {message==='영상 재생 버튼을 눌러 주세요.'&&<button style={{position:'absolute',top:8,left:8}} onClick={()=>void video.current?.play()}>영상 재생</button>}
  </>;
}
