import {createHash, randomBytes, randomInt, randomUUID, timingSafeEqual} from 'node:crypto';

export const CODE_TTL_MS = 120_000;
export const ATTEMPT_WINDOW_MS = 300_000;
export const MAX_ATTEMPTS = 5;
const digest = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('hex');
const matches = (value, hash) => typeof value === 'string' && value.length <= 128 && typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) && timingSafeEqual(Buffer.from(digest(value), 'hex'), Buffer.from(hash, 'hex'));
const sdpValid = value => typeof value === 'string' && value.startsWith('v=0') && value.length <= 20000;
const roomValid = (room, beds) => typeof room === 'string' && /^\d{1,4}$/.test(room) && [1,2,4,6].includes(beds);
const keys = (body, allowed) => body && !Array.isArray(body) && Object.keys(body).length === allowed.length && Object.keys(body).every(k => allowed.includes(k));
const reply = (state, status, body) => ({state, status, body});

// Runs under a PostgreSQL owner lock. All time and counters come from the server.
// Neither numeric codes nor receiver/sender capabilities are stored in plaintext.
export function pairingTransition(previous, action, body, now, makeCode = () => String(randomInt(100_000_000)).padStart(8, '0')) {
  const state = structuredClone(previous || {});
  if (!Number.isFinite(state.window) || now >= state.window + ATTEMPT_WINDOW_MS) {
    state.window = now; state.issued = 0;
  }
  if (!Number.isFinite(state.failureWindow) || now >= state.failureWindow + ATTEMPT_WINDOW_MS) {state.failureWindow=now;state.failures=0;}
  if (state.expiredPair && now >= state.expiredPair.until) delete state.expiredPair;
  if (state.pair && now >= state.pair.expiresAt) {
    // Retain only the receiver proof briefly so a concurrent failed claim cannot
    // consume the expiry signal and stop the receiver's automatic renewal.
    state.expiredPair={id:state.pair.id,receiverHash:state.pair.receiverHash,until:now+CODE_TTL_MS};
    state.lastCodeHash = state.pair.codeHash || state.lastCodeHash;
    delete state.pair;
  }
  const reject = (status, error, extra = {}) => reply(state, status, {error, ...extra});
  if (action === 'create') {
    if (!keys(body, ['offer','room','beds']) || !sdpValid(body.offer) || !roomValid(body.room, body.beds)) return reject(400, '병실과 연결 정보를 확인하세요.');
    if (state.issued >= 10) return reject(429, '코드를 너무 자주 만들었습니다. 잠시 후 다시 시도하세요.', {retryAt:state.window + ATTEMPT_WINDOW_MS});
    let code;
    // A renewal must differ from the preceding code, even on an RNG collision.
    for (let n=0;n<20;n++) {const candidate=makeCode();if (/^\d{8}$/.test(candidate) && digest(candidate) !== (state.pair?.codeHash || state.lastCodeHash)) {code=candidate;break;}}
    if (!code) return reject(503, '새 코드를 만들지 못했습니다. 다시 시도하세요.');
    const receiverToken=token();
    state.issued++;
    delete state.expiredPair;
    state.lastCodeHash=digest(code);
    state.pair={id:randomUUID(),codeHash:digest(code),receiverHash:digest(receiverToken),offer:body.offer,room:body.room,beds:body.beds,expiresAt:now+CODE_TTL_MS,claimed:false};
    return reply(state,201,{id:state.pair.id,code:`${code.slice(0,4)}-${code.slice(4)}`,receiverToken,expiresAt:state.pair.expiresAt,serverNow:now});
  }
  if (action === 'claim') {
    if (state.failures >= MAX_ATTEMPTS) return reject(429, '입력 제한에 도달했습니다. 5분 제한이 끝난 뒤 새 코드를 입력하세요.', {retryAt:state.failureWindow+ATTEMPT_WINDOW_MS});
    const code=typeof body?.code==='string'?body.code.replace('-', ''):'';
    const valid=keys(body,['code','room','beds']) && /^(\d{8}|\d{4}-\d{4})$/.test(body.code) && roomValid(body.room,body.beds) && state.pair && !state.pair.claimed && state.pair.room===body.room && state.pair.beds===body.beds && matches(code,state.pair.codeHash);
    if (!valid) {
      state.failures++;
      return reject(state.failures>=MAX_ATTEMPTS?429:400,'코드가 틀렸거나 만료·사용되었습니다. 같은 계정·병실의 PC에 표시된 새 코드를 확인하세요.',{attemptsRemaining:Math.max(0,MAX_ATTEMPTS-state.failures),...(state.failures>=MAX_ATTEMPTS?{retryAt:state.failureWindow+ATTEMPT_WINDOW_MS}:{})});
    }
    const senderToken=token();
    state.pair.claimed=true;delete state.pair.codeHash;
    state.pair.senderHash=digest(senderToken);
    state.pair.expiresAt=now+CODE_TTL_MS;
    return reply(state,200,{id:state.pair.id,senderToken,offer:state.pair.offer,room:state.pair.room,beds:state.pair.beds,expiresAt:state.pair.expiresAt});
  }
  const pair=state.pair;
  if(action==='poll' && state.expiredPair?.id===body?.id && keys(body,['id','receiverToken']) && matches(body.receiverToken,state.expiredPair.receiverHash))return reject(410,'코드가 만료되었습니다. 새 코드를 만드세요.');
  if (!pair || body?.id!==pair.id) return reject(404,'연결 요청이 만료되거나 종료되었습니다. 새 코드를 만드세요.');
  if (action === 'answer') {
    if (!keys(body,['id','senderToken','answer']) || !pair.claimed || !matches(body.senderToken,pair.senderHash) || !sdpValid(body.answer) || pair.answer) return reject(403,'허용되지 않거나 이미 사용된 연결 응답입니다.');
    pair.answer=body.answer;delete pair.senderHash;delete pair.offer;
    return reply(state,200,{ok:true});
  }
  if (!keys(body,['id','receiverToken']) || !matches(body.receiverToken,pair.receiverHash)) return reject(403,'이 PC에서 만든 연결 요청만 확인할 수 있습니다.');
  if (action === 'cancel') {delete state.pair;return reply(state,200,{ok:true});}
  if (action === 'poll') return reply(state,200,{claimed:pair.claimed,answer:pair.answer||null,expiresAt:pair.expiresAt,serverNow:now});
  if (action === 'complete' && pair.answer) {delete state.pair;return reply(state,200,{ok:true});}
  return reject(400,'잘못된 연결 요청입니다.');
}
