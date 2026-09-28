export class FallRequestError extends Error {
  constructor(message, status = 0, code = 'NETWORK_ERROR', requestId = '', retryAfterMs = 0) {
    super(message); Object.assign(this, {status, code, requestId, retryAfterMs});
  }
}
export function retryDelay(error, failures) {
  if (!(error instanceof FallRequestError)) return null;
  if (![0,408,429,500,502,503,504].includes(error.status)) return null;
  // Daily quota requires intervention; retrying cannot create capacity.
  if (error.code === 'DAILY_LIMIT') return null;
  return Math.max(Math.min(5000 * 2 ** Math.min(failures - 1, 4), 60000), error.retryAfterMs || 0);
}
export function failureText(error, operation, delay) {
  const reason = error instanceof Error ? error.message : '처리 결과를 확인하지 못했습니다.';
  const status = error?.status ? ` (HTTP ${error.status})` : '';
  const reference = error?.requestId ? ` · 문의 번호 ${error.requestId}` : '';
  return `${operation} 실패${status} · ${reason}${reference} · ${delay === null ? '자동 재시도 중지. 원인을 해결한 뒤 다시 시도하세요.' : `${Math.ceil(delay/1000)}초 후 재시도`}`;
}
export async function requestFall({token, path, body, fetcher = fetch, log = entry => console.warn('careflow-fall-request', entry)}) {
  const method = body === undefined ? 'GET' : 'POST';
  let failure;
  try {
    if (!token) throw new FallRequestError('다시 로그인해 주세요.', 401, 'AUTH_REQUIRED');
    const response = await fetcher(`/api/fall-demo${path}`, {
      method, headers:{Authorization:`Bearer ${token}`, ...(body === undefined ? {} : {'Content-Type':'application/json'})},
      body:body === undefined ? undefined : JSON.stringify(body),
      signal:AbortSignal.timeout(method === 'GET' ? 12000 : 45000),
    });
    const data = await response.json().catch(() => null);
    const requestId = /^[a-f0-9-]{36}$/i.test(data?.requestId || '') ? data.requestId : '';
    if (!response.ok) {
      const retry = response.headers.get('retry-after');
      const retryAfterMs = retry ? (/^\d+$/.test(retry) ? Number(retry)*1000 : Math.max(0,Date.parse(retry)-Date.now())) : 0;
      throw new FallRequestError(typeof data?.error === 'string' ? data.error : '서버가 요청을 처리하지 못했습니다.', response.status,
        /^[A-Z_]{1,64}$/.test(data?.code || '') ? data.code : `HTTP_${response.status}`, requestId, Number.isFinite(retryAfterMs)?retryAfterMs:0);
    }
    if (!data || (path === '/events' && (method === 'GET' ? !Array.isArray(data.events) : data.ok !== true)))
      throw new FallRequestError('서버 응답 형식을 확인해 주세요.', 502, 'INVALID_RESPONSE');
    return data;
  } catch (error) {
    failure = error instanceof FallRequestError ? error : new FallRequestError('통신이 끊겼거나 응답 시간이 초과되었습니다. 저장 여부를 확인하며 같은 사건으로 재시도합니다.');
  }
  // Never record tokens, request bodies, signatures, patient details or raw errors.
  log({method, status:failure.status, code:failure.code, requestId:failure.requestId});
  throw failure;
}
export async function requestFallMedia({token,path,blob,type,fetcher=fetch}){
  if(!token)throw new FallRequestError('다시 로그인해 주세요.',401,'AUTH_REQUIRED');
  const response=await fetcher(`/api/fall-demo${path}`,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/octet-stream','X-Media-Type':type},body:blob,signal:AbortSignal.timeout(60000)});
  if(!response.ok){const data=await response.json().catch(()=>null);throw new FallRequestError(typeof data?.error==='string'?data.error:'미디어를 저장하지 못했습니다.',response.status,`HTTP_${response.status}`);}
  return response.json();
}
// One lane per session prevents bursts across multiple pending events.
export class SaveRetryGate {
  constructor(){ this.busy=false; this.stopped=false; this.nextAt=0; this.failures=0; this.blocked=new Set(); }
  reset(){ if(!this.busy){this.stopped=false;this.nextAt=0;this.failures=0;this.blocked.clear();} }
  async run(task, now=Date.now(), key='') {
    if(this.busy || this.stopped || this.blocked.has(key) || now<this.nextAt) return {kind:'skipped'};
    this.busy=true;
    try {const value=await task();this.failures=0;this.nextAt=0;return {kind:'success',value};}
    catch(error){const delay=retryDelay(error,++this.failures);this.stopped=delay===null && [401,403,429].includes(error?.status);if(delay===null&&!this.stopped)this.blocked.add(key);this.nextAt=delay===null?0:Date.now()+delay;return {kind:'failure',error,delay};}
    finally{this.busy=false;}
  }
}
