'use client';
import {useEffect,useRef,useState,type RefObject} from 'react';
import {drawWard} from './ward-scene.mjs';
import {makePatientSprites} from './patient-sprites.mjs';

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

// Pixel AI receives video only. The explicitly labeled rule simulator receives
// scenarios separately via onScenes; it must never be presented as AI evidence.
export default function VirtualCamera({videoRef,onReady,view="ceiling",count=1,onScenes}:{videoRef:RefObject<HTMLVideoElement|null>;onReady:()=>void;view?:"ceiling"|"side"|"side-reverse";count?:number;onScenes?:(scenes:number[])=>void}) {
  const frame=useRef<HTMLCanvasElement>(null),readyCallback=useRef(onReady);
  const [selected,setSelected]=useState(1),[message,setMessage]=useState('가상 장면 준비 중'),[playing,setPlaying]=useState(false),[step,setStep]=useState(0),[seconds,setSeconds]=useState(0);
  const [bed,setBed]=useState(0),[scenes,setScenes]=useState(()=>Array(count).fill(1) as number[]);
  const roomScenes=useRef(scenes);
  useEffect(()=>{roomScenes.current=scenes;},[scenes]);
  useEffect(()=>{onScenes?.(scenes);},[scenes,onScenes]);
  useEffect(()=>{readyCallback.current=onReady;},[onReady]);
  function selectScene(index:number){setSelected(index);setScenes(s=>s.map((v,i)=>i===bed?index:v));}
  useEffect(()=>{
    const c=frame.current,v=videoRef.current;if(!c||!v)return;
    let stopped=false,raf=0,last=0,stream:MediaStream|null=null;
    const img=new Image();
    const patients=new Image(),faces=new Image();let sprites:HTMLCanvasElement[][]|null=null;
    if(count>1){const prepare=()=>{if(patients.complete&&patients.naturalWidth&&faces.complete&&faces.naturalWidth)sprites=makePatientSprites(patients,faces,count);};patients.onload=prepare;faces.onload=prepare;patients.src='/simulation/patient-poses-clean.png';faces.src='/simulation/patient-faces-clean.png';patients.onerror=faces.onerror=()=>setMessage('인물 이미지를 불러오지 못했습니다. 새로고침해 주세요.');}
    function draw(now:number){
      if(stopped)return;raf=requestAnimationFrame(draw);if(now-last<100)return;last=now;
      const ctx=c!.getContext('2d');if(!ctx)return;
      if(count>1){drawWard(ctx,count,roomScenes.current,c!.width,c!.height,patients,sprites);return;}
      const cols=count===1?1:count===6?3:2,rows=Math.ceil(count/cols),cw=c!.width/cols,ch=c!.height/rows,w=img.naturalWidth/2,h=img.naturalHeight/4;
      for(let i=0;i<count;i++){
        const index=roomScenes.current[i]??1,col=index%2,row=Math.floor(index/2),x=(i%cols)*cw,y=Math.floor(i/cols)*ch;
        ctx.save();ctx.translate(x,y);if(view==="side-reverse"){ctx.translate(cw,0);ctx.scale(-1,1);}
        ctx.drawImage(img,col*w,row*h,w,h,0,0,cw,ch);ctx.restore();
        ctx.fillStyle='rgba(10,24,30,.88)';ctx.fillRect(x,y,cw,25);ctx.fillStyle='#fff';ctx.font='12px sans-serif';ctx.fillText(`${i+1}구역 · 가상 합성 영상`,x+10,y+17);
      }
    }
    img.onload=async()=>{if(stopped)return;try{
      draw(performance.now());if(!c.captureStream)throw new Error('이 브라우저는 가상 영상 입력을 지원하지 않습니다. PC의 Chrome 또는 Edge에서 열어 주세요.');
      stream=c.captureStream(10);v.removeAttribute('src');v.srcObject=stream;await v.play();if(stopped)return;
      setMessage('가상 카메라 연결됨 · 침대 영역을 지정하세요.');readyCallback.current();
    }catch(e){setMessage(e instanceof Error?e.message:'가상 영상을 준비하지 못했습니다.');}};
    img.onerror=()=>setMessage('가상 장면을 불러오지 못했습니다. 페이지를 새로고침하세요.');
    img.src=view==='ceiling'?'/simulation/room-poses-ceiling.png':'/simulation/room-poses.png';
    return()=>{stopped=true;cancelAnimationFrame(raf);stream?.getTracks().forEach(t=>t.stop());if(v.srcObject===stream)v.srcObject=null;};
  },[videoRef,view,count]);
  useEffect(()=>{
    if(!playing)return;
    const index=presentation[step];
    const init=setTimeout(()=>{setSelected(index);setScenes(s=>s.map((v,i)=>i===bed?index:v));setSeconds(durations[step]);},0);
    const timer=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);
    const next=setTimeout(()=>{if(step===presentation.length-1){setPlaying(false);setMessage('발표 순서 재생 완료 · 실제 AI 판정과 사건 영상을 확인하세요.');}else setStep(n=>n+1);},durations[step]*1000);
    const hidden=()=>{if(document.hidden){setPlaying(false);setMessage('화면을 벗어나 발표 재생을 멈췄습니다. 분석도 다시 시작해 주세요.');}};
    document.addEventListener('visibilitychange',hidden);
    return()=>{clearTimeout(init);clearInterval(timer);clearTimeout(next);document.removeEventListener('visibilitychange',hidden);};
  },[playing,step,bed]);
  return <section className="virtual-camera" aria-label="가상 AI 시연"><h3>카메라 1대 · {count}인실 가상 AI 시연</h3><details><summary>가상 시연 안내</summary><p>{count>1?'한 병실을 천장 모서리에서 내려다보는 가상 모형입니다. 화면을 여러 칸으로 나눈 CCTV가 아닙니다.':'생성된 장면을 가상 영상으로 재생합니다.'} MoveNet은 화면 픽셀을 분석합니다. 가상 모형의 인식 결과는 실제 환자 감지 정확도를 증명하지 않습니다.</p></details><canvas ref={frame} width={count===1?640:1280} height={count===1?360:720} hidden/>
    <div className="bed-buttons"><label>자세를 바꿀 구역<select value={bed} onChange={e=>{const i=Number(e.target.value);setPlaying(false);setBed(i);setSelected(scenes[i]);}}>{Array.from({length:count},(_,i)=><option key={i} value={i}>{i+1}구역</option>)}</select></label>{count>1&&<><button onClick={()=>{setPlaying(false);setSelected(5);setScenes(Array(count).fill(5));}}>모두 바닥 눕기</button><button onClick={()=>{setPlaying(false);setSelected(1);setScenes(Array(count).fill(1));}}>모두 정상</button></>}</div>
    <div className="scenario-grid">{SCENARIOS.map((s,i)=><button key={s.name} type="button" aria-pressed={selected===i} onClick={()=>{setPlaying(false);selectScene(i);}}><strong>{s.name}</strong><span>{s.expected}</span></button>)}</div>
    <p><strong>선택한 장면: {SCENARIOS[selected].name}</strong> · 기대 결과이며 실제 판정은 분석 탭에서 확인하세요.</p>
    <div className="bed-buttons"><button type="button" onClick={()=>{setStep(0);setPlaying(true);}}>발표 순서 재생 · 약 2분</button><button type="button" disabled={!playing} onClick={()=>setPlaying(false)}>순서 재생 멈춤</button>{playing&&<span>장면 {step+1}/{presentation.length} · 다음 장면까지 {seconds}초</span>}</div>
    <p role="status">{message}</p>
  </section>;
}
