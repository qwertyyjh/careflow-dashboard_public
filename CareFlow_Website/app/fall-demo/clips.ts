// @ts-expect-error gifenc ships JavaScript without TypeScript declarations.
import {GIFEncoder,applyPalette,quantize} from 'gifenc';
export type Clip={id:string;owner:string;detectedAt:string;blob:Blob;gif?:Blob;preSeconds:number;postSeconds:number;hasGap:boolean;mime:string;sourceLabel?:string};
type Frame={at:number;wallAt:number;blob:Blob};
const WINDOW_MS=10000;
function stamp(at:number){
  const parts=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',weekday:'long',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(at);
  const value=(key:string)=>parts.find(p=>p.type===key)?.value||'00';
  return `${value('year')}/${value('month')}/${value('day')}/${value('weekday')}/${value('hour')}:${value('minute')}:${value('second')}`;
}
function drawStamp(context:CanvasRenderingContext2D,width:number,height:number,at:number){
  const label=stamp(at),size=Math.max(10,Math.round(width/40));
  context.font=`bold ${size}px sans-serif`;
  const x=width-7,y=height-7,measure=context.measureText(label).width;
  context.fillStyle='rgba(0,0,0,.78)';context.fillRect(x-measure-8,y-size-5,measure+12,size+9);
  context.fillStyle='#fff';context.textAlign='right';context.textBaseline='alphabetic';context.fillText(label,x,y);
}
function openDb():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open('careflow-local-event-video',1);r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function clipsFor(owner:string):Promise<Clip[]>{const db=await openDb();try{return await new Promise((resolve,reject)=>{const r=db.transaction('clips').objectStore('clips').getAll();r.onsuccess=()=>resolve((r.result as Clip[]).filter(c=>c.owner===owner).sort((a,b)=>b.detectedAt.localeCompare(a.detectedAt)));r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function saveClip(clip:Clip){const db=await openDb();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('clips','readwrite'),store=tx.objectStore('clips'),r=store.getAll();r.onsuccess=()=>{const all=r.result as Clip[],size=(c:Clip)=>c.blob.size+(c.gif?.size||0);if(all.length>=20||all.reduce((n,c)=>n+size(c),0)+size(clip)>100*1024*1024){tx.abort();return;}store.put(clip);};tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(new Error('PC 영상 보관 한도(20개 또는 100MB)에 도달했습니다.'));});}finally{db.close();}}
// Keep only JPEG frames in a bounded RAM buffer. Encode an independently playable
// event file AFTER capture; never concatenate arbitrary MediaRecorder fragments.
export class LocalClipBuffer {
  frames:Frame[]=[]; stopped=false;busy=false;timer:ReturnType<typeof setTimeout>|null=null;
  targets=new Map<string,{id:string;owner:string;detectedAt:string;start:number;sourceLabel:string;frames:Frame[];done:(message:string,clip?:Clip)=>void}>();
  canvas=document.createElement('canvas');lastTime=-1;
  constructor(private video:HTMLVideoElement){this.tick();}
  push(blob:Blob,at=performance.now(),wallAt=Date.now()){
    if(this.stopped)return;
    const frame={at,wallAt,blob};this.frames.push(frame);
    while(this.frames.length>140||this.frames[0]?.at<at-WINDOW_MS-1000)this.frames.shift();
    for(const target of this.targets.values())if(at<=target.start+WINDOW_MS+500)target.frames.push(frame);
  }
  private async tick(){
    if(this.stopped)return;
    const v=this.video;
    if(v.readyState>=2&&!v.paused&&!v.ended&&v.currentTime!==this.lastTime&&!this.busy){
      this.busy=true;this.lastTime=v.currentTime;
      const at=performance.now();this.canvas.width=Math.min(640,v.videoWidth);this.canvas.height=Math.round(this.canvas.width*v.videoHeight/v.videoWidth);
      try{this.canvas.getContext('2d')!.drawImage(v,0,0,this.canvas.width,this.canvas.height);
        const blob=await new Promise<Blob|null>(resolve=>this.canvas.toBlob(resolve,'image/jpeg',.65));
        if(blob&&!this.stopped)this.push(blob,at,Date.now());
      }catch{/* Cross-origin or revoked source: completeness checks report failure. */}
      this.busy=false;
    }
    for(const [id,target] of this.targets)if(performance.now()>=target.start+WINDOW_MS+750){this.targets.delete(id);void this.finish(target);}
    if(!this.stopped)this.timer=setTimeout(()=>void this.tick(),180);
  }
  capture(id:string,owner:string,detectedAt:string,start:number,done:(message:string,clip?:Clip)=>void,sourceLabel="실제 영상 입력"){
    if(this.stopped||this.targets.has(id)){done('영상 수집을 시작하지 못했습니다.');return;}
    this.targets.set(id,{id,owner,detectedAt,start,sourceLabel,frames:this.frames.filter(f=>f.at>=start-WINDOW_MS-500&&f.at<=start),done});
    done('낙상 전후 10초 영상 수집 중');
  }
  async finish(t:NonNullable<ReturnType<LocalClipBuffer['targets']['get']>>){
    try{
      const fs=t.frames;if(fs.length<2)throw new Error('영상 프레임이 부족하여 저장하지 못했습니다.');
      const windowStart=t.start-WINDOW_MS,windowEnd=t.start+WINDOW_MS;
      const first=Math.max(windowStart,fs[0].at),last=Math.min(windowEnd,fs[fs.length-1].at);
      const pre=Math.max(0,(t.start-first)/1000),post=Math.max(0,(last-t.start)/1000);
      const gap=fs.some((f,i)=>i>0&&f.at-fs[i-1].at>1000)||post<9.5||pre<9.5;
      if(gap)throw new Error('낙상 전후 10초 영상이 부족하거나 끊겨 완전한 파일을 만들지 못했습니다.');
      const mime=['video/mp4;codecs=avc1.42E01E','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
      if(!mime)throw new Error('이 브라우저에서 MP4 저장을 지원하지 않습니다. Safari 최신 버전으로 다시 시도하세요.');
      const gifFrames:ImageData[]=[];const gifCanvas=document.createElement('canvas');gifCanvas.width=320;gifCanvas.height=180;
      let lastGif=-Infinity;
      for(const f of fs.filter(frame=>frame.at>=first&&frame.at<=last)){if(f.at-lastGif<450)continue;lastGif=f.at;const bitmap=await createImageBitmap(f.blob);gifCanvas.height=Math.round(gifCanvas.width*bitmap.height/bitmap.width);const context=gifCanvas.getContext('2d')!;context.drawImage(bitmap,0,0,gifCanvas.width,gifCanvas.height);drawStamp(context,gifCanvas.width,gifCanvas.height,f.wallAt);bitmap.close();gifFrames.push(context.getImageData(0,0,gifCanvas.width,gifCanvas.height));}
      const pixels=new Uint8Array(gifFrames.reduce((n,f)=>n+f.data.length,0));let offset=0;for(const f of gifFrames){pixels.set(f.data,offset);offset+=f.data.length;}
      const palette=quantize(pixels,64),gif=GIFEncoder();
      gifFrames.forEach((f,i)=>gif.writeFrame(applyPalette(f.data,palette),gifCanvas.width,gifCanvas.height,{...(i===0?{palette,repeat:0}:{}),delay:500}));gif.finish();
      const gifBlob=new Blob([gif.bytes()],{type:'image/gif'});
      const c=document.createElement('canvas');const image=await createImageBitmap(fs[0].blob);c.width=image.width;c.height=image.height;c.getContext('2d')!.drawImage(image,0,0);image.close();
      const stream=c.captureStream(10);const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:350000});const chunks:Blob[]=[];
      const complete=new Promise<Blob>((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onerror=()=>reject(new Error('영상 인코딩 실패'));recorder.onstop=()=>resolve(new Blob(chunks,{type:mime}));});
      t.done('전후 영상 파일 만드는 중 · 페이지를 유지하세요.');
      let clip:Clip|undefined,cacheError='';
      try{
        recorder.start();const wall=performance.now();
        for(const f of fs.filter(f=>f.at>=first&&f.at<=last)){await new Promise(r=>setTimeout(r,Math.max(0,f.at-first-(performance.now()-wall))));const bitmap=await createImageBitmap(f.blob);const context=c.getContext('2d')!;context.drawImage(bitmap,0,0);drawStamp(context,c.width,c.height,f.wallAt);bitmap.close();}
        await new Promise(r=>setTimeout(r,Math.max(0,last-first-(performance.now()-wall))));recorder.stop();
        const blob=await complete;clip={id:t.id,owner:t.owner,detectedAt:t.detectedAt,blob,gif:gifBlob,preSeconds:pre,postSeconds:post,hasGap:gap,mime:'video/mp4',sourceLabel:t.sourceLabel};if(blob.size>5*1024*1024||gifBlob.size>3*1024*1024)throw new Error('저장공간 보호 한도(GIF 3MB, MP4 5MB)를 초과했습니다.');try{await saveClip(clip);}catch(e){cacheError=e instanceof Error?e.message:'이 브라우저에 영상을 보관하지 못했습니다.';}
      }finally{if(recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(x=>x.stop());}
      t.done(cacheError?`${cacheError} · Cloud 저장 시도 중`:gap?'영상 생성 완료 · 일부 구간 부족/끊김 있음':'영상 생성 완료 · 낙상 전후 약 10초',clip);
    }catch(e){t.done(e instanceof Error?e.message:'PC 영상 저장 실패');}
  }
  stop(){this.stopped=true;if(this.timer)clearTimeout(this.timer);for(const target of this.targets.values())target.done('입력 변경/화면 종료로 전후 영상 수집이 중단됐습니다.');this.targets.clear();this.frames=[];}
}
