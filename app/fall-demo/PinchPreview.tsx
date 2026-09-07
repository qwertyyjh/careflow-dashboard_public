'use client';
import {useCallback,useEffect,useRef,useState,type ReactNode,type PointerEvent} from 'react';
import {initialView,zoomAt,constrainView,imagePoint,canPlaceCorner,wheelScale} from './preview-zoom.mjs';
type Point={x:number;y:number};
export default function PinchPreview({children,onTap,resetKey}:{children:ReactNode;onTap:(x:number,y:number)=>void;resetKey:string}){
  const viewport=useRef<HTMLDivElement>(null),pointers=useRef(new Map<number,Point>()),start=useRef<{point:Point;view:ReturnType<typeof initialView>;distance:number}|null>(null),pinch=useRef<{mid:Point;distance:number;view:ReturnType<typeof initialView>}|null>(null),multi=useRef(false),current=useRef(initialView());
  const [view,setView]=useState(initialView);
  const apply=useCallback((v:ReturnType<typeof initialView>)=>{current.current=v;setView(v);},[]);
  const reset=useCallback(()=>{pointers.current.clear();start.current=null;pinch.current=null;multi.current=false;apply(initialView());},[apply]);
  useEffect(()=>{let canceled=false;queueMicrotask(()=>{if(!canceled)reset();});return()=>{canceled=true;};},[resetKey,reset]);
  useEffect(()=>{
    const element=viewport.current;if(!element)return;
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();
      const r=element.getBoundingClientRect(),anchor={x:e.clientX-r.left,y:e.clientY-r.top};
      apply(zoomAt(current.current,wheelScale(current.current.scale,e.deltaY,e.deltaMode,r.height),anchor,anchor,r.width,r.height));
    };
    // A non-passive listener is scoped to the preview, never the whole page.
    element.addEventListener('wheel',wheel,{passive:false});
    return()=>element.removeEventListener('wheel',wheel);
  },[apply]);
  function point(e:PointerEvent<HTMLDivElement>){const r=e.currentTarget.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  function beginPinch(){const [a,b]=[...pointers.current.values()];if(!a||!b)return;pinch.current={mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),view:current.current};multi.current=true;}
  function end(e:PointerEvent<HTMLDivElement>,canceled=false){
    if(!pointers.current.has(e.pointerId))return;const s=start.current,p=point(e),r=e.currentTarget.getBoundingClientRect();pointers.current.delete(e.pointerId);
    if(pointers.current.size===0){if(s&&canPlaceCorner(Math.max(s.distance,Math.hypot(p.x-s.point.x,p.y-s.point.y)),multi.current,canceled)){const mapped=imagePoint(p,current.current,r.width,r.height);if(mapped.x>=0&&mapped.x<=1&&mapped.y>=0&&mapped.y<=1)onTap(mapped.x,mapped.y);}start.current=null;pinch.current=null;multi.current=false;}
    else if(pointers.current.size===1){const remaining=[...pointers.current.values()][0];start.current={point:remaining,view:current.current,distance:8};pinch.current=null;multi.current=true;}
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function zoom(factor:number){const r=viewport.current?.getBoundingClientRect();if(!r)return;const center={x:r.width/2,y:r.height/2};apply(zoomAt(current.current,current.current.scale*factor,center,center,r.width,r.height));}
  return <div className="bed-zoom"><div className="bed-buttons" role="group" aria-label="침대 미리보기 확대 조절"><button type="button" disabled={view.scale<=1} onClick={()=>zoom(1/1.25)}>축소 −</button><output aria-label="미리보기 배율">{Math.round(view.scale*100)}%</output><button type="button" disabled={view.scale>=5} onClick={()=>zoom(1.25)}>확대 +</button><button type="button" onClick={reset}>전체 보기</button></div>
    <p>미리보기 위 마우스 휠 또는 두 손가락: 확대·축소 · 확대한 뒤 드래그: 화면 이동 · 짧게 누르기: 침대 모서리 지정. 확대는 미리보기만 바꾸며 저장 좌표와 감지 영상은 바꾸지 않습니다.</p>
    <div ref={viewport} className="bed-zoom-window" aria-label="확대 가능한 침대 영역 미리보기"
      onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();const p=point(e);pointers.current.set(e.pointerId,p);e.currentTarget.setPointerCapture(e.pointerId);if(pointers.current.size===1){start.current={point:p,view:current.current,distance:0};multi.current=false;}else beginPinch();}}
      onPointerMove={e=>{if(!pointers.current.has(e.pointerId))return;e.preventDefault();const p=point(e),r=e.currentTarget.getBoundingClientRect();pointers.current.set(e.pointerId,p);if(pointers.current.size>=2){const [a,b]=[...pointers.current.values()],base=pinch.current;if(!base)return;const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};apply(zoomAt(base.view,base.view.scale*Math.hypot(a.x-b.x,a.y-b.y)/base.distance,base.mid,mid,r.width,r.height));}else{const s=start.current;if(!s)return;s.distance=Math.max(s.distance,Math.hypot(p.x-s.point.x,p.y-s.point.y));if(s.distance>=8)apply(constrainView({...s.view,x:s.view.x+p.x-s.point.x,y:s.view.y+p.y-s.point.y},r.width,r.height));}}}
      onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
      <div className="bed-zoom-content" style={{transform:`translate(${view.x}px, ${view.y}px) scale(${view.scale})`}}>{children}</div>
    </div>
  </div>;
}
