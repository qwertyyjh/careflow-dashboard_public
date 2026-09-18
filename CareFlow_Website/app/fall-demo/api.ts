import { identityAuth } from '../identity-client';
import {requestFall} from './request-policy.mjs';
// Keep the browser-to-backend hop same-origin. The app route forwards only the
// authenticated JSON request to Cloud Run, so a newly issued web origin cannot
// be blocked by a stale backend CORS allow-list. Video never passes through it.
export const FALL_API_ORIGIN = 'https://careflow-backend-test-482750088123.asia-northeast3.run.app';
// Retain the Cloud Run origin as an explicit diagnostic/reference value, while
// normal browser requests use the authenticated same-origin proxy.
export function cameraApiOrigin(){return '';}
export async function fallRequest(path: string, body?: unknown) {
  const token=await identityAuth?.currentUser?.getIdToken();
  return requestFall({token,path,body});
}
