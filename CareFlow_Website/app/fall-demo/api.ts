import {requestFall,FallRequestError} from './request-policy.mjs';
import { identityAuth } from '../identity-client';
// Keep the browser-to-backend hop same-origin. The app route forwards only the
// authenticated JSON request to Cloud Run, so a newly issued web origin cannot
// be blocked by a stale backend CORS allow-list. Video never passes through it.
export const FALL_API_ORIGIN = 'https://careflow-backend-test-482750088123.asia-northeast3.run.app';
// Retain the Cloud Run origin as an explicit diagnostic/reference value, while
// normal browser requests use the authenticated same-origin proxy.
export function cameraApiOrigin(){return '';}
export async function fallRequest(path: string, body?: unknown) {
  let token: string | undefined;
  try { token=await identityAuth?.currentUser?.getIdToken(); }
  catch { throw new FallRequestError('로그인 상태를 확인하고 다시 로그인해 주세요.',401,'AUTH_REQUIRED'); }
  return requestFall({token,path,body});
}
