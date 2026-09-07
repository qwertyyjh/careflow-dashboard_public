'use client';
import {useEffect,useRef,useState,type RefObject} from 'react';

export const SCENARIOS = [
  {name:'침대 위 앉기',expected:'정상 · 알림 없음'},
  {name:'침대 위 바로 눕기',expected:'정상 · 알림 없음'},
  {name:'침대 위 왼쪽으로 눕기',expected:'정상 · 알림 없음'},
  {name:'침대 위 오른쪽으로 눕기',expected:'정상 · 알림 없음'},
  {name:'침대 밖 서기',expected:'정상 · 알림 없음'},
  {name:'침대 밖 바로 눕기',expected:'3초 유지 시 낙상 의심'},
  {name:'침대 밖 왼쪽으로 눕기',expected:'3초 유지 시 낙상 의심'},
  {name:'침대 밖 오른쪽으로 눕기',expected:'3초 유지 시 낙상 의심'},
];
const presentation = [1,0,2,3,4,5,4,6,4,7];
const durations = [12,10,10,10,6,22,6,22,6,22];

// Only image pixels enter the shared video element. No joint coordinates or
// scenario answers are supplied to the detector or fall decision engine.
export default function VirtualCamera({videoRef,onReady,view="ceiling"}:{videoRef:RefObject<HTMLVideoElement|null>;onReady:()=>void;view?:"ceiling"|"side"|"side-reverse"}) {
  const frame=useRef<HTMLCanvasElement>(null),scene=useRef(1),readyCallback=useRef(onReady);
  const [selected,setSelected]=useState(1),[message,setMessage]=useState('가상 장면 준비 중'),[playing,setPlaying]=useState(false),[step,setStep]=useState(0),[seconds,setSeconds]=useState(0);
  useEffect(()=>{readyCallback.current=onReady;},[onReady]);
  useEffect(()=>{scene.current=selected;},[selected]);
  useEffect(()=>{
    const c=frame.current,v=videoRef.current;if(!c||!v)return;
    let stopped=false,raf=0,last=0,stream:MediaStream|null=null;
    const img=new Image();
    function draw(now:number){
      if(stopped)return;raf=requestAnimationFrame(draw);if(now-last<100)return;last=now;
      const ctx=c!.getContext('2d');if(!ctx)return;
      const col=scene.current%2,row=Math.floor(scene.current/2),w=img.naturalWidth/2,h=img.naturalHeight/4;
      ctx.save();if(view==="side-reverse"){ctx.translate(640,0);ctx.scale(-1,1);}
      ctx.drawImage(img,col*w,row*h,w,h,0,0,640,360);ctx.restore();
      ctx.fillStyle='rgba(10,24,30,.88)';ctx.fillRect(0,0,640,25);ctx.fillStyle='#fff';ctx.font='12px sans-serif';
      ctx.fillText('AI 생성 장면 · 실제 PC 자세 분석',10,17);ctx.fillText(new Date().toLocaleTimeString('ko-KR'),500,17);
    }
    img.onload=async()=>{if(stopped)return;try{
      draw(performance.now());if(!c.captureStream)throw new Error('이 브라우저는 가상 영상 입력을 지원하지 않습니다. PC의 Chrome 또는 Edge에서 열어 주세요.');
      stream=c.captureStream(10);v.removeAttribute('src');v.srcObject=stream;await v.play();if(stopped)return;
      setMessage('가상 카메라 연결됨 · 침대 영역을 지정하세요.');readyCallback.current();
    }catch(e){setMessage(e instanceof Error?e.message:'가상 영상을 준비하지 못했습니다.');}};
    img.onerror=()=>setMessage('가상 장면을 불러오지 못했습니다. 페이지를 새로고침하세요.');
    img.src=view==='ceiling'?'/simulation/room-poses-ceiling.png':'/simulation/room-poses.png';
    return()=>{stopped=true;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());if(v.srcObject===stream)v.srcObject=null;};
  },[videoRef,view]);
  useEffect(()=>{
    if(!playing)return;
    const index=presentation[step];
    const init=setTimeout(()=>{setSelected(index);setSeconds(durations[step]);},0);
    const timer=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);
    const next=setTimeout(()=>{if(step===presentation.length-1){setPlaying(false);setMessage('발표 순서 재생 완료 · 실제 AI 판정과 사건 영상을 확인하세요.');}else setStep(n=>n+1);},durations[step]*1000);
    const hidden=()=>{if(document.hidden){setPlaying(false);setMessage('화면을 벗어나 발표 재생을 멈췄습니다. 분석도 다시 시작해 주세요.');}};
    document.addEventListener('visibilitychange',hidden);
    return()=>{clearTimeout(init);clearInterval(timer);clearTimeout(next);document.removeEventListener('visibilitychange',hidden);};
  },[playing,step]);
  return <section className="virtual-camera" aria-label="가상 AI 시연"><h3>카메라 없이 가상 AI 시연</h3><p>생성된 정지 장면을 가상 영상으로 재생합니다. 실제 카메라와 같은 MoveNet 모델이 이 PC에서 화면을 읽습니다. 실제 촬영 영상이나 움직임의 인식 정확도를 검증한 자료는 아닙니다.</p><canvas ref={frame} width={640} height={360} hidden/>
    <div className="scenario-grid">{SCENARIOS.map((s,i)=><button key={s.name} type="button" aria-pressed={selected===i} onClick={()=>{setPlaying(false);setSelected(i);}}><strong>{s.name}</strong><span>{s.expected}</span></button>)}</div>
    <p><strong>선택한 장면: {SCENARIOS[selected].name}</strong> · 위 문구는 기대 결과이며, 실제 판정은 아래 AI 분석 결과에 표시됩니다.</p>
    <div className="bed-buttons"><button type="button" onClick={()=>{setStep(0);setPlaying(true);}}>발표 순서 재생 · 약 2분</button><button type="button" disabled={!playing} onClick={()=>setPlaying(false)}>순서 재생 멈춤</button>{playing&&<span>장면 {step+1}/{presentation.length} · 다음 장면까지 {seconds}초</span>}</div>
    <p role="status">{message}</p><p>① 미리보기에서 침대 영역 지정·저장 → ② 규칙 확인 후 AI 시연 시작 → ③ 자세 선택 또는 발표 순서 재생. 새 사건을 시험할 때는 정상 장면을 3초 이상 유지하세요. 장면마다 침대 구도가 조금 달라 영역이 맞는지 확인하세요.</p>
  </section>;
}
