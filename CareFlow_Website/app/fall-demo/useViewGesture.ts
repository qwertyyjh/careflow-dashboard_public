'use client';
import {useRef,type PointerEvent} from 'react';

// A tap places a corner only on release. Dragging or a canceled touch never
// places a corner, even when the pointer returns to its starting position.
export function useViewGesture({enabled,onDrag,onTap}:{enabled:boolean;onDrag?:(dx:number,dy:number)=>void;onTap?:(x:number,y:number)=>void}) {
  const start=useRef<{id:number;x:number;y:number;distance:number}|null>(null);
  const cancel=()=>{start.current=null;};
  return {
    onPointerDown(e:PointerEvent<HTMLElement>){
      if(!enabled||!e.isPrimary||e.button!==0){cancel();return;}
      start.current={id:e.pointerId,x:e.clientX,y:e.clientY,distance:0};
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e:PointerEvent<HTMLElement>){
      const p=start.current;if(!p||p.id!==e.pointerId)return;
      p.distance=Math.max(p.distance,Math.hypot(e.clientX-p.x,e.clientY-p.y));
    },
    onPointerUp(e:PointerEvent<HTMLElement>){
      const p=start.current;cancel();if(!enabled||!p||p.id!==e.pointerId)return;
      const dx=e.clientX-p.x,dy=e.clientY-p.y,distance=Math.max(p.distance,Math.hypot(dx,dy));
      if(distance<8)onTap?.(e.clientX,e.clientY);
      else if(distance>=24)onDrag?.(dx,dy);
    },
    onPointerCancel:cancel,
    onLostPointerCapture:cancel,
  };
}
