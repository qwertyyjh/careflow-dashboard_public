'use client';
import {useEffect,useState} from 'react';
import {clipsFor,type Clip} from './clips';
import {identityAuth} from '../identity-client';
export default function ClipList({refreshKey}:{refreshKey:number}){
  const [clips,setClips]=useState<Clip[]>([]),[selected,setSelected]=useState<Clip|null>(null),[urls,setUrls]=useState<{video:string;gif:string}>({video:'',gif:''}),[error,setError]=useState('');
  async function load(){try{setClips(await clipsFor(identityAuth?.currentUser?.uid||''));setError('');}catch{setError('이 브라우저의 사건 미디어 보관함을 열지 못했습니다.');}}
  function select(clip:Clip){Object.values(urls).forEach(url=>url&&URL.revokeObjectURL(url));setSelected(clip);setUrls({video:URL.createObjectURL(clip.blob),gif:clip.gif?URL.createObjectURL(clip.gif):''});}
  useEffect(()=>{let canceled=false;queueMicrotask(()=>{if(!canceled)void load();});return()=>{canceled=true;};},[refreshKey]);
  useEffect(()=>()=>Object.values(urls).forEach(url=>url&&URL.revokeObjectURL(url)),[urls]);
  return <section className="bed-clips"><h3>이 PC의 사건 미디어</h3><p>낙상 전후 약 10초의 무음 GIF와 MP4입니다. Cloud SQL 저장에 성공하면 다른 PC에서도 알림 기록에서 확인할 수 있습니다.</p><button type="button" onClick={()=>void load()}>보관함 새로고침</button>{error&&<p role="status">{error}</p>}{!clips.length&&<p>저장된 사건 미디어가 없습니다.</p>}<ul>{clips.map(c=><li key={c.id}><button type="button" onClick={()=>select(c)}>{new Date(c.detectedAt).toLocaleString('ko-KR')} 미디어 보기</button><small>{c.sourceLabel||'이전 입력 영상'} · 앞 {c.preSeconds.toFixed(1)}초 · 뒤 {c.postSeconds.toFixed(1)}초 {c.hasGap||c.preSeconds<4.5?'· 일부 구간 부족/끊김 있음':''}</small></li>)}</ul>{urls.video&&selected&&<><video src={urls.video} controls muted playsInline aria-label="무음 낙상 MP4"/><a href={urls.video} download={`careflow-${selected.id}.mp4`}>MP4 파일로 저장</a>{urls.gif&&<><img src={urls.gif} alt="무음 낙상 GIF"/><a href={urls.gif} download={`careflow-${selected.id}.gif`}>GIF 파일로 저장</a></>}</>}</section>;
}
