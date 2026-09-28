// Browser-local camera transport diagnostics. Never record URLs, SDP, tokens or frames.
export type VideoDiagnostic={at:string;event:string;camera:string;detail?:string;code?:number};
const KEY='careflow.video-diagnostics.v1';
const MAX=120;
export function recordVideoDiagnostic(entry:Omit<VideoDiagnostic,'at'>){
  const item={at:new Date().toISOString(),...entry};
  try{
    const previous=JSON.parse(localStorage.getItem(KEY)||'[]');
    const rows=Array.isArray(previous)?previous.filter((row:unknown)=>row&&typeof row==='object').slice(-MAX+1):[];
    rows.push(item);localStorage.setItem(KEY,JSON.stringify(rows));
  }catch{/* Private browsing or storage restrictions must not stop video. */}
  if(process.env.NODE_ENV!=='production')console.info('[CareFlow video]',item);
}
export function downloadVideoDiagnostics(){
  let rows:unknown=[];
  try{rows=JSON.parse(localStorage.getItem(KEY)||'[]');}catch{/* Empty report is still useful. */}
  const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),entries:rows},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='careflow-video-diagnostics.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
