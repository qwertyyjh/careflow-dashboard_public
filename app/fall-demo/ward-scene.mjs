// One continuous room, viewed from a high corner. This is a drawn scene, not
// six camera feeds and not recorded patient footage. Only pixels leave it.
export function bedPositions(count){
  const cols=count===1?1:count===2?2:count===4?2:3,rows=Math.ceil(count/cols);
  return Array.from({length:count},(_,i)=>({x:(i%cols-(cols-1)/2)*3.6,z:(Math.floor(i/cols)-(rows-1)/2)*4.5}));
}
export function projectWard(x,y,z){return {x:(640+(.85*x-.45*z)*65)/1280,y:(400+(.26*x+.48*z-.9*y)*65)/720};}
export function wardRegions(count){return bedPositions(count).map((b,i)=>({id:String(i+1),zone:{x:0,y:0,w:1,h:1},bed:[[-.92,-1.5],[.92,-1.5],[.92,1.5],[-.92,1.5]].map(([x,z])=>projectWard(b.x+x,.8,b.z+z))}));}
export function drawWard(ctx,count,scenes,width,height,patientImage=null,sprites=null){
  const positions=bedPositions(count),objects=[];
  const project=p=>{const q=projectWard(...p);return {x:q.x*width,y:q.y*height};};
  function polygon(vertices,color,stroke='#acbec3'){objects.push({depth:vertices.reduce((s,p)=>s+p[0]+p[2],0)/vertices.length,draw(){ctx.beginPath();vertices.map(project).forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}});}
  function box(x,y,z,w,h,d,color){const a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2];polygon([b,c,[c[0],y+h,c[2]],[b[0],y+h,b[2]]],'#b9cbd0');polygon([c,e,[e[0],y+h,e[2]],[c[0],y+h,c[2]]],'#d8e1e2');polygon([a,b,c,e].map(p=>[p[0],y+h,p[2]]),color);}
  function limb(a,b,size,color){objects.push({depth:(a[0]+a[2]+b[0]+b[2])/2+2,draw(){const p=project(a),q=project(b);ctx.lineCap='round';ctx.lineWidth=size*width/1280;ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();}});}
  function head(p){objects.push({depth:p[0]+p[2]+2.1,draw(){const q=project(p);ctx.fillStyle='#d8a684';ctx.beginPath();ctx.ellipse(q.x,q.y,10*width/1280,12*height/720,0,0,7);ctx.fill();ctx.fillStyle='#3d3534';ctx.beginPath();ctx.arc(q.x,q.y-4*height/720,9*width/1280,Math.PI,2*Math.PI);ctx.fill();}});}
  ctx.fillStyle='#e6eff1';ctx.fillRect(0,0,width,height);
  polygon([[-6,0,-5],[6,0,-5],[6,0,5],[-6,0,5]],'#f1eee7');
  polygon([[-6,0,-5],[6,0,-5],[6,3.2,-5],[-6,3.2,-5]],'#d3e1e6');
  polygon([[-6,0,-5],[-6,0,5],[-6,3.2,5],[-6,3.2,-5]],'#e5edef');
  for(const x of [-3,1,4])polygon([[x,1.3,-4.99],[x+1.4,1.3,-4.99],[x+1.4,2.7,-4.99],[x,2.7,-4.99]],'#b8dce7','#f5fbff');
  objects.sort((a,b)=>a.depth-b.depth).forEach(o=>o.draw());objects.length=0;
  positions.forEach((bed,i)=>{
    const x=bed.x,z=bed.z,scene=scenes[i]??1;
    for(const dx of [-.65,.65])for(const dz of [-1.1,1.1])box(x+dx,0,z+dz,.1,.55,.1,'#879ba4');
    box(x,.48,z,1.65,.26,2.65,'#fffefa');box(x,.75,z-.9,1.1,.12,.48,'#d5e7e8');
    box(x,.45,z-1.4,1.85,.7,.09,'#b7cdd3');box(x,.45,z+1.4,1.85,.35,.09,'#b7cdd3');
    box(x-1.25,0,z-1, .45,.75,.5,'#e1d3bb');
    const floor=scene>=5,standing=scene===4,seated=scene===0,side=scene===2||scene===3||scene===6||scene===7;
    const baseX=x+(standing?1.15:0),baseZ=z+(floor?1.92:0);
    if(patientImage?.complete&&patientImage.naturalWidth){
      // Atlas coordinates select a human cutout; the whole room stays one
      // continuous scene. No repeated room photographs are placed here.
      const crops=[[165,0,245,414],[520,10,490,380],[70,402,435,342],[557,402,460,360],[170,710,240,450],[520,767,490,380],[35,1156,478,380],[555,1162,460,370]];
      const [sx,sy,sw,sh]=crops[scene]||crops[1];
      objects.push({depth:baseX+baseZ+2.3,draw(){const center=project([baseX,standing?.82:seated?1.05:floor?.14:.96,baseZ]);const dh=(standing?118:seated?111:91)*height/720,dw=dh*sw/sh;const sprite=sprites?.[i]?.[scene];if(sprite)ctx.drawImage(sprite,center.x-dw/2,center.y-dh/2,dw,dh);else ctx.drawImage(patientImage,sx,sy,sw,sh,center.x-dw/2,center.y-dh/2,dw,dh);}});
      return;
    }
    const pose=(l,across=0)=>floor?[baseX+l,.16+across*.12,baseZ+across]:standing?[baseX+across,1.7-(l+1)*.8,baseZ]:seated?[baseX+across,l<0?.85-l*.9:.8,baseZ+l]:[baseX+across,.92,baseZ+l];
    head(pose(-1));const shoulder=pose(-.66),hip=pose(.12);limb(shoulder,hip,25,'#247a86');
    for(const sign of [-1,1]){const spread=side?.08:.22;const s=pose(-.65,sign*spread),elbow=pose(-.2,sign*.32),hand=pose(.22,sign*.27),h=pose(.1,sign*.14),knee=pose(.53,sign*.16),ankle=pose(.95,sign*.17);limb(s,elbow,10,'#247a86');limb(elbow,hand,8,'#d8a684');limb(h,knee,13,'#276674');limb(knee,ankle,11,'#276674');}
  });
  objects.sort((a,b)=>a.depth-b.depth).forEach(o=>o.draw());
  positions.forEach((b,i)=>{const p=project([b.x,.95,b.z+1.52]);ctx.fillStyle='#103a49';ctx.font=`bold ${Math.max(12,width/85)}px sans-serif`;ctx.fillText(`${i+1}번 병상`,p.x-25,p.y+12);});
  ctx.fillStyle='#103a49';ctx.font=`bold ${width/65}px sans-serif`;ctx.fillText(`가상 ${count}인실 · 천장 모서리 카메라 1대`,width*.025,height*.055);
}
