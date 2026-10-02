import { identityAuth } from '../identity-client';
import {requestFall,requestFallMedia} from './request-policy.mjs';
// Keep the browser-to-backend hop same-origin. The app route forwards only the
// authenticated JSON request to Cloud Run, so a newly issued web origin cannot
// be blocked by a stale backend CORS allow-list. Video never passes through it.
export const FALL_API_ORIGIN = 'https://careflow-backend-test-f6maldwbfa-du.a.run.app';
// Retain the Cloud Run origin as an explicit diagnostic/reference value, while
// normal browser requests use the authenticated same-origin proxy.
export function cameraApiOrigin(){return '';}
export async function fallRequest(path: string, body?: unknown) {
  const token=await identityAuth?.currentUser?.getIdToken();
  return requestFall({token,path,body});
}
export async function fallMediaRequest(id:string,format:'gif'|'mp4',blob:Blob){
  const token=await identityAuth?.currentUser?.getIdToken();
  return requestFallMedia({token,path:`/events/${encodeURIComponent(id)}/media/${format}`,blob,type:format==='gif'?'image/gif':'video/mp4'});
}
export async function getFallMedia(id:string,format:'gif'|'mp4',variant:'original'|'skeleton'='original'){
  const token=await identityAuth?.currentUser?.getIdToken();if(!token)throw new Error('다시 로그인해 주세요.');
  const response=await fetch(`/api/fall-demo/events/${encodeURIComponent(id)}/media/${format}${variant==='skeleton'?'?variant=skeleton':''}`,{headers:{Authorization:`Bearer ${token}`},cache:'no-store',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw new Error(response.status===404?'저장된 미디어가 없습니다.':'미디어를 불러오지 못했습니다.');return response.blob();
}
