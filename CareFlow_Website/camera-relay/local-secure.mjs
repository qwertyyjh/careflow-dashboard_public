// Prepared local-only relay. Requires an explicitly trusted local TLS certificate.
// No video or RTSP credentials are sent to Google Cloud.
import {createRequire} from 'node:module';const express=createRequire(new URL('../careflow-backend/package.json',import.meta.url))('express');import https from 'node:https';import crypto from 'node:crypto';
import {readFile,mkdir,rm,access} from 'node:fs/promises';import path from 'node:path';import {spawn} from 'node:child_process';
const owner=process.env.RELAY_OWNER_UID,cert=process.env.RELAY_TLS_CERT,key=process.env.RELAY_TLS_KEY;
if(!owner||!cert||!key)throw new Error('Set RELAY_OWNER_UID, RELAY_TLS_CERT, RELAY_TLS_KEY before starting.');
const project='project-20214079-3e84-4fbb-b9e';const origins=new Set(['https://careflow-dashboard2.abraham0925.chatgpt.site','https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app','https://careflow-dashboard2-web-482750088123.asia-northeast3.run.app']);
const allowed=new Set((process.env.RELAY_ALLOWED_HOSTS||'').split(',').map(s=>s.trim()).filter(Boolean));
if(!allowed.size)throw new Error('Set exact camera IPv4 in RELAY_ALLOWED_HOSTS.');
const app=express();let keys=null,keyExpiry=0,session=null,creating=false;
app.disable('x-powered-by');
app.use((req,res,next)=>{if(!origins.has(req.headers.origin))return res.sendStatus(403);res.setHeader('Access-Control-Allow-Origin',req.headers.origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type');res.setHeader('Access-Control-Allow-Private-Network','true');res.setHeader('Cache-Control','no-store');if(req.method==='OPTIONS')return res.sendStatus(204);next();});
app.use(express.json({limit:'4kb'}));
app.use(async(req,res,next)=>{try{
 const token=(req.headers.authorization||'').replace(/^Bearer /,'');if(token.length>8192)throw Error();const parts=token.split('.');if(parts.length!==3)throw Error();const header=JSON.parse(Buffer.from(parts[0],'base64url')),claim=JSON.parse(Buffer.from(parts[1],'base64url'));
 if(header.alg!=='RS256'||typeof header.kid!=='string'||claim.aud!==project||claim.iss!==`https://securetoken.google.com/${project}`||claim.sub!==owner||claim.email_verified!==true||!Number.isFinite(claim.exp)||claim.exp*1000<=Date.now()||!Number.isFinite(claim.iat)||claim.iat*1000>Date.now()+30000||claim.exp-claim.iat>3700)throw Error();
 if(!keys||Date.now()>=keyExpiry){const response=await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();keys=await response.json();keyExpiry=Date.now()+3600000;}
 const pem=Object.hasOwn(keys,header.kid)?keys[header.kid]:null;if(!pem||!crypto.verify('RSA-SHA256',Buffer.from(`${parts[0]}.${parts[1]}`),pem,Buffer.from(parts[2],'base64url')))throw Error();next();
 }catch{return res.status(401).json({error:'등록한 계정으로 로그인한 PC만 연결할 수 있습니다.'});}});
const base=path.resolve('camera-relay/.local-sessions');
async function close(){const old=session;session=null;if(old){old.child.kill('SIGTERM');await rm(old.dir,{recursive:true,force:true});}}
app.post('/session',async(req,res)=>{
 if(creating)return res.status(409).json({error:'이미 연결 중입니다.'});
 const {rtspUrl,username,password}=req.body||{};let u;try{u=new URL(rtspUrl);}catch{return res.status(400).json({error:'RTSP Preview 주소를 확인하세요.'});}
 if(u.protocol!=='rtsp:'||!allowed.has(u.hostname)||!/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname)||typeof username!=='string'||typeof password!=='string'||!username||!password||username.length>200||password.length>200)return res.status(400).json({error:'허용된 카메라 주소와 사용자명·비밀번호를 확인하세요.'});
 creating=true;
 try{await close();const id=crypto.randomUUID(),dir=path.join(base,id);await mkdir(dir,{recursive:true});u.username=username;u.password=password;
 const child=spawn(process.env.FFMPEG_BIN||'ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-rtsp_transport','tcp','-i',u.href,'-map','0:v:0','-an','-vf','scale=640:-2','-r','15','-c:v','libx264','-preset','ultrafast','-tune','zerolatency','-g','15','-f','hls','-hls_time','1','-hls_list_size','6','-hls_flags','delete_segments',path.join(dir,'index.m3u8')],{stdio:['ignore','ignore','ignore']});
 let failed=false;child.on('error',()=>{failed=true;});child.on('exit',()=>{failed=true;});session={id,dir,child,expires:Date.now()+1800000};
 let ready=false;for(let n=0;n<40&&!failed;n++){try{await access(path.join(dir,'index.m3u8'));ready=true;break;}catch{await new Promise(r=>setTimeout(r,300));}}
 if(!ready){await close();return res.status(502).json({error:'G100 영상 수신 실패: RTSP 주소·네트워크·계정을 확인하세요.'});}
 return res.json({id,path:`/media/${id}/index.m3u8`});
 }catch{await close().catch(()=>{});return res.status(502).json({error:'PC 중계를 시작하지 못했습니다.'});}finally{creating=false;}
});
app.get('/media/:id/:file',async(req,res)=>{const s=session;if(!s||s.id!==req.params.id||s.expires<Date.now())return res.sendStatus(404);if(!/^(index\.m3u8|index\d+\.ts)$/.test(req.params.file))return res.sendStatus(404);res.sendFile(path.join(s.dir,req.params.file));});
app.post('/stop',async(_req,res)=>{await close();res.json({ok:true});});
const server=https.createServer({cert:await readFile(cert),key:await readFile(key)},app);
server.listen(8443,'127.0.0.1',()=>console.log('CareFlow local relay: https://localhost:8443 (owner-only)'));
setInterval(()=>{if(session&&session.expires<Date.now())void close();},30000).unref();
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{await close();server.close();});
