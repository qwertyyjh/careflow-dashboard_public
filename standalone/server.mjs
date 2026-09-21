import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {mkdirSync,chmodSync,readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {validRoom,ROOM_RULE_VERSION} from '../app/fall-demo/room-rules.mjs';
const base=fileURLToPath(new URL('.',import.meta.url));
const fail=(status,message)=>Object.assign(new Error(message),{status});
export function createApp({dataDir=path.join(base,'data'),publicOrigin='',clock=Date.now}={}){
  mkdirSync(dataDir,{recursive:true,mode:0o700});chmodSync(dataDir,0o700);
  const db=new DatabaseSync(path.join(dataDir,'careflow.sqlite3'));db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,payload TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,region TEXT NOT NULL,version INTEGER NOT NULL,detected INTEGER NOT NULL,received INTEGER NOT NULL,kind TEXT NOT NULL,acked_by TEXT,acked_at INTEGER);
  `);chmodSync(path.join(dataDir,'careflow.sqlite3'),0o600);
  const sessions=new Map(),streams=new Set(),attempts=new Map();let lease=null,heartbeat={state:'stopped',at:0};
  const getConfig=()=>{const row=db.prepare('SELECT * FROM config WHERE id=1').get();return row?{...JSON.parse(row.payload),configVersion:row.version}:null;};
  const status=()=>({state:lease&&clock()-heartbeat.at<8000?heartbeat.state:'stopped',lastSeen:heartbeat.at||null,detail:lease&&clock()-heartbeat.at<8000?heartbeat.detail:'분석 기기 응답 없음'});
  const events=()=>db.prepare('SELECT * FROM events ORDER BY received DESC,id DESC LIMIT 200').all();
  const snapshot=()=>({events:events(),analysis:status(),config:getConfig()});
  const publish=()=>{for(const s of streams){if(s.exp<=clock()){s.res.end();streams.delete(s);}else s.res.write(`data: ${JSON.stringify(snapshot())}\n\n`);}};
  const timer=setInterval(()=>{for(const [k,s]of sessions)if(s.exp<=clock())sessions.delete(k);if(lease&&clock()-heartbeat.at>=8000)lease=null;publish();},2000);timer.unref();
  function addUser(name,password){if(!/^[a-zA-Z0-9_-]{2,40}$/.test(name)||password.length<14)throw Error('사용자명 2~40자, 비밀번호 14자 이상 필요');const salt=randomBytes(16).toString('hex');db.prepare('INSERT INTO users VALUES(?,?,?)').run(name,salt,scryptSync(password,salt,32).toString('hex'));}
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self' http://localhost:8889 https://tfhub.dev https://www.kaggle.com https://www.kaggleusercontent.com https://storage.googleapis.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const host=req.headers.host||'',local=/^(localhost|127\.0\.0\.1):\d+$/.test(host)&&!req.headers['x-forwarded-for']&&!req.headers['x-forwarded-host']&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    const origin=local?`http://${host}`:publicOrigin;
    const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    try{
      if(!local&&(!publicOrigin||host!==new URL(publicOrigin).host))throw fail(403,'허용되지 않은 접속 주소');
      const url=new URL(req.url,origin),route=url.pathname,write=!['GET','HEAD'].includes(req.method);
      if(write&&req.headers.origin!==origin)throw fail(403,'요청 출처가 일치하지 않습니다');
      let body={};if(write){if(!req.headers['content-type']?.startsWith('application/json'))throw fail(415,'JSON 요청 필요');let raw='';for await(const part of req){raw+=part;if(Buffer.byteLength(raw)>32768)throw fail(413,'요청이 너무 큽니다');}try{body=JSON.parse(raw||'{}');}catch{throw fail(400,'JSON 형식 오류');}}
      const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('careflow_session='))?.slice(17);
      const session=sessions.get(cookie),user=session&&session.exp>clock()?session:null;
      if(req.method==='POST'&&(route==='/api/local-session'||route==='/api/login')){
        let name='local-operator',role='analyst';
        if(route==='/api/local-session'){if(!local)throw fail(403,'이 Mac에서만 분석 로그인이 가능합니다');}
        else{
          const bucket=String(req.socket.remoteAddress);let rate=attempts.get(bucket);if(!rate||clock()-rate.at>60000){rate={at:clock(),n:0};attempts.set(bucket,rate);}if(++rate.n>10)throw fail(429,'잠시 뒤 다시 로그인하세요');
          if(typeof body.name!=='string'||typeof body.password!=='string'||body.password.length>256)throw fail(401,'로그인 실패');
          const found=db.prepare('SELECT * FROM users WHERE name=?').get(body.name),salt=found?.salt||'missing-user',hash=scryptSync(body.password,salt,32);
          if(!found||!timingSafeEqual(hash,Buffer.from(found.hash,'hex')))throw fail(401,'로그인 실패');name=found.name;role='receiver';
        }
        const token=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex');sessions.set(token,{name,role,csrf,exp:clock()+12*3600000});
        res.setHeader('Set-Cookie',`careflow_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${local?'':'; Secure'}`);return json(200,{name,role,csrf});
      }
      if(route.startsWith('/api/')||route.startsWith('/video/')){
        if(!user)throw fail(401,'로그인이 필요합니다');if(write&&req.headers['x-csrf-token']!==user.csrf)throw fail(403,'요청 확인 값 오류');
        if(route==='/api/me'&&req.method==='GET')return json(200,{name:user.name,role:user.role,csrf:user.csrf});
        if(route==='/api/logout'&&req.method==='POST'){sessions.delete(cookie);for(const s of streams)if(s.token===cookie){s.res.end();streams.delete(s);}if(lease?.token===cookie)lease=null;res.setHeader('Set-Cookie','careflow_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return json(200,{ok:true});}
        if(route==='/api/health'&&req.method==='GET')return json(200,{storage:'ready',analysis:status(),configured:!!getConfig(),modelBundled:false});
        if(route==='/api/events/stream'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'});const stream={res,token:cookie,exp:user.exp};streams.add(stream);res.write(`data: ${JSON.stringify(snapshot())}\n\n`);req.on('close',()=>streams.delete(stream));return;}
        if(route==='/api/events'&&req.method==='GET')return json(200,snapshot());
        if(route==='/api/cameras/jetson-cam-01/regions'&&req.method==='GET')return json(200,{config:getConfig()});
        const ack=/^\/api\/events\/([0-9a-f-]{36})\/ack$/.exec(route);
        if(ack&&req.method==='POST'){const result=db.prepare('UPDATE events SET acked_by=?,acked_at=? WHERE id=? AND acked_at IS NULL').run(user.name,clock(),ack[1]);if(!result.changes&&!db.prepare('SELECT id FROM events WHERE id=?').get(ack[1]))throw fail(404,'사건 없음');publish();return json(200,{ok:true});}
        if(route.startsWith('/video/cam/')&&req.method==='GET'){
          if(!/^\/video\/cam\/[A-Za-z0-9_.-]+\.(m3u8|ts|mp4)$/.test(route)||url.search)throw fail(404,'영상 경로 없음');
          const response=await fetch(`http://127.0.0.1:8888/cam/${route.split('/').at(-1)}`,{redirect:'error',signal:AbortSignal.timeout(6000)});if(!response.ok)throw fail(502,'영상 수신 대기');
          const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>12000000)throw fail(502,'영상 조각 제한 초과');res.setHeader('Content-Type',route.endsWith('.m3u8')?'application/vnd.apple.mpegurl':'video/mp2t');return res.end(bytes);
        }
        if(user.role!=='analyst'||!local)throw fail(403,'분석 Mac에서만 변경할 수 있습니다');
        if(route==='/api/cameras/jetson-cam-01/regions'&&req.method==='PUT'){
          if(!Number.isInteger(body.configVersion)||!Number.isInteger(body.width)||!Number.isInteger(body.height)||body.width<160||body.width>4096||body.height<120||body.height>4096)throw fail(400,'영상 크기·설정 버전 오류');
          let valid=false;try{valid=validRoom(body.regions);}catch{}if(!valid)throw fail(400,'침대 네 점과 구역을 확인하세요');
          const current=getConfig();if(body.configVersion!==(current?.configVersion||0))throw fail(409,'다른 설정이 저장되었습니다. 다시 불러오세요');
          const payload={cameraId:'jetson-cam-01',roomId:'101',width:body.width,height:body.height,regions:body.regions,rotation:0,mirrored:false};
          db.prepare('INSERT INTO config VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,payload=excluded.payload').run(body.configVersion+1,JSON.stringify(payload));lease=null;heartbeat={state:'stopped',at:0};publish();return json(200,{config:getConfig()});
        }
        if(route==='/api/analysis/heartbeat'&&req.method==='POST'){
          if(!/^[0-9a-f-]{36}$/.test(body.sessionId||''))throw fail(400,'분석 세션 오류');
          if(lease&&clock()-heartbeat.at<8000&&(lease.id!==body.sessionId||lease.token!==cookie))throw fail(409,'다른 창에서 분석 중입니다');
          if(!['active','stopped','unknown'].includes(body.state))throw fail(400,'분석 상태 오류');
          if(body.state!=='stopped'&&body.configVersion!==getConfig()?.configVersion)throw fail(409,'침대 설정 재확인 필요');
          lease=body.state==='stopped'?null:{id:body.sessionId,token:cookie};heartbeat={state:body.state,at:clock(),detail:String(body.detail||'').slice(0,160)};return json(200,{ok:true});
        }
        if(route==='/api/events'&&req.method==='POST'){
          const {id,regionId,configVersion,detectedAt,kind,ruleVersion}=body;
          if(!/^[0-9a-f-]{36}$/.test(id||'')||!['fall_suspected','alert_test'].includes(kind)||ruleVersion!==ROOM_RULE_VERSION)throw fail(400,'사건 형식 오류');
          const prior=db.prepare('SELECT * FROM events WHERE id=?').get(id);if(prior){if(prior.region!==regionId||prior.version!==configVersion||prior.detected!==detectedAt||prior.kind!==kind)throw fail(409,'사건 번호 충돌');return json(200,{ok:true,duplicate:true});}
          const config=getConfig();if(!config||configVersion!==config.configVersion||!config.regions.some(r=>r.id===regionId))throw fail(409,'사건의 침대 설정이 현재와 다릅니다');
          if(!Number.isFinite(detectedAt)||detectedAt>clock()+30000||clock()-detectedAt>24*3600000)throw fail(400,'사건 시각 범위 오류');
          db.prepare('INSERT INTO events(id,region,version,detected,received,kind) VALUES(?,?,?,?,?,?)').run(id,regionId,configVersion,detectedAt,clock(),kind);publish();return json(201,{ok:true});
        }
        throw fail(404,'API 경로 없음');
      }
      if(req.method!=='GET')throw fail(405,'허용되지 않은 요청');
      const asset=route==='/'?'index.html':route.replace(/^\//,'');if(!/^(index\.html|assets\/[A-Za-z0-9_.-]+)$/.test(asset))throw fail(404,'파일 없음');
      const file=path.join(base,'dist',asset);if(!existsSync(file))throw fail(503,'화면 빌드가 필요합니다');res.setHeader('Content-Type',asset.endsWith('.js')?'text/javascript':asset.endsWith('.css')?'text/css':'text/html; charset=utf-8');return res.end(readFileSync(file));
    }catch(e){if(!res.headersSent)json(e.status||500,{error:e.status?e.message:'저장·연결 실패. 서버 상태를 확인하세요.'});else res.end();}
  });
  server.requestTimeout=10000;server.headersTimeout=12000;
  const close=async()=>{clearInterval(timer);for(const s of streams)s.res.end();await new Promise(resolve=>server.close(resolve));db.close();};
  return {server,close,addUser};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const app=createApp({publicOrigin:process.env.CAREFLOW_PUBLIC_ORIGIN||''});
  if(process.argv[2]==='add-user'){
    let password='';for await(const chunk of process.stdin)password+=chunk;
    app.addUser(process.argv[3]||'',password.trim());console.log('수신자 계정 생성 완료');await app.close();
  }else{const port=Number(process.env.CAREFLOW_PORT||8787);app.server.listen(port,'127.0.0.1',()=>console.log(`CareFlow local: http://localhost:${port} · 카메라 자동 사용 없음`));for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>void app.close());}
}
