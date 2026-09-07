export function jetsonLink(origin,mode,room='101',beds=1,id=''){
  const url=new URL('/',origin);url.searchParams.set('edge',mode);
  if(!/^\d{1,4}$/.test(room)||![1,2,4,6].includes(beds))throw Error('병실 번호·병상 수 확인 필요');
  url.searchParams.set('room',room);url.searchParams.set('beds',String(beds));
  if(id)url.hash=`pair=${id}`;return url.href;
}
export function parseJetsonLink(value,origin){
  try{const u=new URL(value);const id=new URLSearchParams(u.hash.slice(1)).get('pair')||'';
    if(u.origin!==origin||u.pathname!=='/'||u.searchParams.get('edge')!=='receive'||!/^\d{1,4}$/.test(u.searchParams.get('room')||'')||![1,2,4,6].includes(Number(u.searchParams.get('beds')))||! /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return null;
    return {id,room:u.searchParams.get('room'),beds:Number(u.searchParams.get('beds'))};
  }catch{return null;}
}
