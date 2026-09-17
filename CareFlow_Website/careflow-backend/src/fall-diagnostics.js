import {randomUUID} from 'node:crypto';
const codes = new Map([
  ['이메일 인증이 필요합니다.','EMAIL_UNVERIFIED'],
  ['관리자에게 소속 요양병원 지정을 요청해 주세요.','HOSPITAL_ACCESS_REQUIRED'],
  ['사용 가능한 인증 계정이 필요합니다.','ACCOUNT_UNAVAILABLE'],
  ['발표용 낙상 알림 사용 권한이 없습니다.','DEMO_ACCESS_DENIED'],
  ['등록된 젯슨 카메라의 사건만 저장할 수 있습니다.','JETSON_NOT_REGISTERED'],
  ['젯슨 사건 서명을 확인하지 못했습니다.','JETSON_SIGNATURE_INVALID'],
  ['다른 요양병원의 젯슨 사건을 저장할 수 없습니다.','JETSON_HOSPITAL_MISMATCH'],
  ['하루 발표용 알림 저장 한도에 도달했습니다.','DAILY_LIMIT'],
]);
export function fallDiagnostics(log = entry => console.warn(JSON.stringify(entry))) {
  return (req,res,next) => {
    const requestId=randomUUID();
    const send=res.json.bind(res);
    res.json=body=>{
      if(res.statusCode>=400){
        const code=codes.get(body?.error)||`HTTP_${res.statusCode}`;
        const eventId=/^[a-f0-9-]{36}$/i.test(req.body?.eventId||'')?req.body.eventId:undefined;
        log({type:'fall_request_failed',requestId,method:req.method,status:res.statusCode,code,eventId});
        return send({...body,code,requestId});
      }
      return send(body);
    };
    next();
  };
}
