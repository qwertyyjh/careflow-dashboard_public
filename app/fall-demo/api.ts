import { identityAuth } from '../identity-client';
// Always bypass Sites API/D1: small JSON requests go directly to Google Cloud.
export const FALL_API_ORIGIN = 'https://careflow-backend-test-482750088123.asia-northeast3.run.app';
export async function fallRequest(path: string, body?: unknown) {
  const token=await identityAuth?.currentUser?.getIdToken();
  if(!token) throw new Error('로그인이 필요합니다.');
  const response=await fetch(`${FALL_API_ORIGIN}/api/fall-demo${path}`,{
    method:body===undefined?'GET':'POST',
    headers:{Authorization:`Bearer ${token}`,...(body===undefined?{}:{'Content-Type':'application/json'})},
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(12000),
  });
  const data=await response.json();
  if(!response.ok) throw new Error(data.error||'알림 서버에 연결하지 못했습니다.');
  return data;
}
