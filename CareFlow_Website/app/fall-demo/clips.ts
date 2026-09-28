// @ts-expect-error gifenc ships JavaScript without TypeScript declarations.
import {GIFEncoder,applyPalette,quantize} from 'gifenc';
export type Clip={id:string;owner:string;detectedAt:string;blob:Blob;gif?:Blob;preSeconds:number;postSeconds:number;hasGap:boolean;mime:string;sourceLabel?:string};
type Frame={at:number;blob:Blob};
function openDb():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const r=indexedDB.open('careflow-local-event-video',1);r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
export async function clipsFor(owner:string):Promise<Clip[]>{const db=await openDb();try{return await new Promise((resolve,reject)=>{const r=db.transaction('clips').objectStore('clips').getAll();r.onsuccess=()=>resolve((r.result as Clip[]).filter(c=>c.owner===owner).sort((a,b)=>b.detectedAt.localeCompare(a.detectedAt)));r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function saveClip(clip:Clip){const db=await openDb();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('clips','readwrite'),store=tx.objectStore('clips'),r=store.getAll();r.onsuccess=()=>{const all=r.result as Clip[],size=(c:Clip)=>c.blob.size+(c.gif?.size||0);if(all.length>=20||all.reduce((n,c)=>n+size(c),0)+size(clip)>100*1024*1024){tx.abort();return;}store.put(clip);};tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(new Error('PC 영상 보관 한도(20개 또는 100MB)에 도달했습니다.'));});}finally{db.close();}}
// Keep only JPEG frames in a bounded RAM buffer. Encode an independently playable
// event file AFTER capture; never concatenate arbitrary MediaRecorder fragments.
export class LocalClipBuffer {
  frames:Frame[]=[]; stopped=false;busy=false;timer:ReturnType<typeof setTimeout>|null=null;
  target:{id:string;owner:string;detectedAt:string;start:number;sourceLabel:string;frames:Frame[];done:(message:string,clip?:Clip)=>void}|null=null;
  canvas=document.createElement('canvas');lastTime=-1;
  constructor(private video:HTMLVideoElement){this.tick();}
  private async tick(){
    if(this.stopped)return;
    const v=this.video;
    if(v.readyState>=2&&!v.paused&&!v.ended&&v.currentTime!==this.lastTime&&!this.busy){
      this.busy=true;this.lastTime=v.currentTime;
      const at=performance.now();this.canvas.width=Math.min(640,v.videoWidth);this.canvas.height=Math.round(this.canvas.width*v.videoHeight/v.videoWidth);
      try{this.canvas.getContext('2d')!.drawImage(v,0,0,this.canvas.width,this.canvas.height);
        const blob=await new Promise<Blob|null>(resolve=>this.canvas.toBlob(resolve,'image/jpeg',.65));
        if(blob&&!this.stopped){const f={at,blob};this.frames.push(f);while(this.frames.length>65||this.frames[0]?.at<at-12000)this.frames.shift();if(this.target&&at<=this.target.start+5750)this.target.frames.push(f);}
      }catch{/* Cross-origin or revoked source: completeness checks report failure. */}
      this.busy=false;
    }
    if(this.target&&performance.now()>=this.target.start+5000&&((this.target.frames.at(-1)?.at??0)>=this.target.start+5000||performance.now()>this.target.start+5750)){const target=this.target;this.target=null;void this.finish(target);}
    if(!this.stopped)this.timer=setTimeout(()=>void this.tick(),180);
  }
  capture(id:string,owner:string,detectedAt:string,start:number,done:(message:string,clip?:Clip)=>void,sourceLabel="실제 영상 입력"){
    if(this.stopped||this.target){done('영상 수집을 시작하지 못했습니다.');return;}
    this.target={id,owner,detectedAt,start,sourceLabel,frames:this.frames.filter(f=>f.at>=start-5250&&f.at<=start),done};done('전후 영상 수집 중 · PC에만 저장');
  }
  async finish(t:NonNullable<LocalClipBuffer['target']>){
    try{
      const fs=t.frames;if(fs.length<2)throw new Error('영상 프레임이 부족하여 저장하지 못했습니다.');
      const windowStart=t.start-5000,windowEnd=t.start+5000;
      const first=Math.max(windowStart,fs[0].at),last=Math.min(windowEnd,fs[fs.length-1].at);
      const pre=Math.max(0,(t.start-first)/1000),post=Math.max(0,(last-t.start)/1000);
      const gap=fs.some((f,i)=>i>0&&f.at-fs[i-1].at>750)||post<4.99||pre<4.99;
      const mime=['video/mp4;codecs=avc1.42E01E','video/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
      if(!mime)throw new Error('이 브라우저에서 MP4 저장을 지원하지 않습니다. Safari 최신 버전으로 다시 시도하세요.');
      const gifFrames:ImageData[]=[];const gifCanvas=document.createElement('canvas');gifCanvas.width=320;gifCanvas.height=180;
      for(const f of fs.filter((frame,i)=>frame.at>=first&&frame.at<=last&&(i===0||frame.at-fs[i-1].at>=240))){const bitmap=await createImageBitmap(f.blob);gifCanvas.height=Math.round(gifCanvas.width*bitmap.height/bitmap.width);gifCanvas.getContext('2d')!.drawImage(bitmap,0,0,gifCanvas.width,gifCanvas.height);bitmap.close();gifFrames.push(gifCanvas.getContext('2d')!.getImageData(0,0,gifCanvas.width,gifCanvas.height));}
      const pixels=new Uint8Array(gifFrames.reduce((n,f)=>n+f.data.length,0));let offset=0;for(const f of gifFrames){pixels.set(f.data,offset);offset+=f.data.length;}
      const palette=quantize(pixels,128),gif=GIFEncoder();
      gifFrames.forEach((f,i)=>gif.writeFrame(applyPalette(f.data,palette),gifCanvas.width,gifCanvas.height,{...(i===0?{palette,repeat:0}:{}),delay:350}));gif.finish();
      const gifBlob=new Blob([gif.bytes()],{type:'image/gif'});
      const c=document.createElement('canvas');const image=await createImageBitmap(fs[0].blob);c.width=image.width;c.height=image.height;c.getContext('2d')!.drawImage(image,0,0);image.close();
      const stream=c.captureStream(10);const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:350000});const chunks:Blob[]=[];
      const complete=new Promise<Blob>((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onerror=()=>reject(new Error('영상 인코딩 실패'));recorder.onstop=()=>resolve(new Blob(chunks,{type:mime}));});
      t.done('전후 영상 파일 만드는 중 · 페이지를 유지하세요.');
      let clip:Clip|undefined;
      try{
        recorder.start();const wall=performance.now();
        for(const f of fs.filter(f=>f.at>=first&&f.at<=last)){await new Promise(r=>setTimeout(r,Math.max(0,f.at-first-(performance.now()-wall))));const bitmap=await createImageBitmap(f.blob);c.getContext('2d')!.drawImage(bitmap,0,0);bitmap.close();}
        await new Promise(r=>setTimeout(r,Math.max(0,last-first-(performance.now()-wall))));recorder.stop();
        const blob=await complete;clip={id:t.id,owner:t.owner,detectedAt:t.detectedAt,blob,gif:gifBlob,preSeconds:pre,postSeconds:post,hasGap:gap,mime:'video/mp4',sourceLabel:t.sourceLabel};if(blob.size>5*1024*1024||gifBlob.size>3*1024*1024)throw new Error('저장공간 보호 한도(GIF 3MB, MP4 5MB)를 초과했습니다.');await saveClip(clip);
      }finally{if(recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(x=>x.stop());}
      t.done(pre<4.5||gap?'PC 저장 완료 · 일부 구간 부족/끊김 있음':'PC 저장 완료 · 전후 약 5초',clip);
    }catch(e){t.done(e instanceof Error?e.message:'PC 영상 저장 실패');}
  }
  stop(){this.stopped=true;if(this.timer)clearTimeout(this.timer);if(this.target){this.target.done('입력 변경/화면 종료로 전후 영상 수집이 중단됐습니다.');this.target=null;}this.frames=[];}
}
