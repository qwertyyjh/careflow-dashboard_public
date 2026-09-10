// Do not pass HTML error pages (or their contents) to the user as JSON errors.
export async function readPairResponse(response) {
  const unavailable='연결 코드 발급 서버가 아직 준비되지 않았습니다. 서버의 연결 API와 DB 설정을 확인해야 합니다.';
  if(response.status===404)throw Object.assign(new Error(unavailable),{status:404});
  let result;
  try {result=await response.json();}
  catch {throw Object.assign(new Error(response.ok?'연결 서버의 응답 형식이 올바르지 않습니다.':`연결 서버가 요청을 처리하지 못했습니다. (HTTP ${response.status})`),{status:response.status});}
  if(!result || typeof result!=='object' || Array.isArray(result))throw new Error('연결 서버의 응답 형식이 올바르지 않습니다.');
  if(!response.ok)throw Object.assign(new Error(typeof result.error==='string'?result.error:'연결 요청에 실패했습니다.'),{status:response.status,retryAt:result.retryAt});
  return result;
}
