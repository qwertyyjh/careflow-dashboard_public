'use client';
import {useEffect,useState} from 'react';
import {clipsFor,type Clip} from './clips';
import {identityAuth} from '../identity-client';
export default function ClipList({refreshKey}:{refreshKey:number}){
  const [clips,setClips]=useState<Clip[]>([]),[selected,setSelected]=useState<Clip|null>(null),[url,setUrl]=useState(''),[error,setError]=useState('');
  async function load(){try{setClips(await clipsFor(identityAuth?.currentUser?.uid||''));setError('');}catch{setError('이 브라우저의 로컬 영상 보관함을 열지 못했습니다.');}}
  useEffect(()=>{let canceled=false;queueMicrotask(()=>{if(!canceled)void load();});return()=>{canceled=true;};},[refreshKey]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
  return <section className="bed-clips"><h3>이 PC의 사건 영상</h3><p>낙상 의심 판정 시각 앞 5초·뒤 5초 영상입니다. 같은 PC·브라우저·사이트에서 다시 볼 수 있습니다. 브라우저 데이터 삭제 시 사라질 수 있으니 필요한 영상은 파일로 저장하세요. 영상은 서버에 업로드하지 않습니다.</p><button type="button" onClick={()=>void load()}>보관함 새로고침</button>{error&&<p role="status">{error}</p>}{!clips.length&&<p>저장된 사건 영상이 없습니다.</p>}<ul>{clips.map(c=><li key={c.id}><button type="button" onClick={()=>{setSelected(c);setUrl(URL.createObjectURL(c.blob));}}>{new Date(c.detectedAt).toLocaleString('ko-KR')} 영상 보기</button><small>{c.sourceLabel || "이전 입력 영상"} · 앞 {c.preSeconds.toFixed(1)}초 · 뒤 {c.postSeconds.toFixed(1)}초 {c.hasGap||c.preSeconds<4.5?'· 부족/끊김 있음':''}</small></li>)}</ul>{url&&selected&&<><video src={url} controls muted playsInline aria-label="PC에 저장된 사건 영상"/><a href={url} download={`careflow-${selected.id}.${selected.mime.includes('mp4')?'mp4':'webm'}`}>PC 파일로 저장</a></>}</section>;
}
