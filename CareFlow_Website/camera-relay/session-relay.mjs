import express from 'express';
import {spawn} from 'node:child_process';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {mkdir, mkdtemp, rm} from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';

export const PLAYBACK_TTL_MS = 5 * 60 * 1000;
const equal = (a,b) => typeof a === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createRelay({env=process.env, spawnProcess=spawn, now=Date.now}={}) {
  const relayToken = env.RELAY_API_TOKEN || '';
  if (relayToken.length < 32 || relayToken.startsWith('replace-with-')) {
    throw new Error('Set a random RELAY_API_TOKEN of at least 32 characters.');
  }
  let base;
  try { base = new URL(env.RELAY_PUBLIC_BASE_URL); } catch { throw new Error('Set an HTTPS relay base URL.'); }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('Set an HTTPS relay base URL without credentials, query or fragment.');
  }
  const publicBase = base.href.replace(/\/$/,'');
  const root = path.resolve(env.RELAY_OUTPUT_DIR || '.relay-output');
  const allowed = new Set((env.RELAY_ALLOWED_HOSTS || '').split(',').map(s=>s.trim()).filter(Boolean));
  if (!allowed.size) throw new Error('Set exact allowed RTSP IPv4 addresses.');
  const app = express();
  let active = null, creating = false;
  app.disable('x-powered-by');
  app.use(express.json({limit:'16kb'}));
  app.use((_req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    next();
  });
  const authorized = (req,res,next) => {
    if (!equal(req.get('authorization'), `Bearer ${relayToken}`)) {
      return res.status(401).json({ok:false,error:'Relay authentication required'});
    }
    next();
  };
  async function dispose(session) {
    if (!session) return;
    if (active === session) active = null;
    clearTimeout(session.timer);
    if (session.child && session.child.exitCode == null && !session.ended) {
      await new Promise(resolve=>{
        const timer = setTimeout(()=>{session.child.kill('SIGKILL');resolve();},2000);
        session.child.once('close',()=>{clearTimeout(timer);resolve();});
        session.child.kill('SIGTERM');
      });
    }
    // Only remove the unique mkdtemp folder, never the configured output root.
    await rm(session.dir,{recursive:true,force:true});
  }
  const close = () => dispose(active);
  app.get('/health',(_req,res)=>res.json({ok:true,provider:env.RELAY_PROVIDER || 'mac',active:Boolean(active)}));
  // A five-minute bearer capability; relative segments retain its path prefix.
  app.get('/hls/:token/:file',async(req,res)=>{
    const s = active;
    if (!s || s.expires <= now() || !equal(req.params.token,s.token) ||
      !/^(aqara\.m3u8|aqara\d+\.ts)$/.test(req.params.file)) return res.sendStatus(404);
    res.sendFile(path.join(s.dir,req.params.file));
  });
  app.post('/v1/sessions',authorized,async(req,res)=>{
    if (creating) return res.status(409).json({ok:false,error:'Session change already in progress'});
    const {rtspUrl,username,password,subject} = req.body || {};
    let source;
    try { source = new URL(rtspUrl); } catch { return res.sendStatus(400); }
    if (source.protocol !== 'rtsp:' || !allowed.has(source.hostname) || net.isIP(source.hostname)!==4 ||
      typeof username !== 'string' || !username || username.length>200 ||
      typeof password !== 'string' || !password || password.length>200 ||
      typeof subject !== 'string' || !subject || subject.length>128) return res.sendStatus(400);
    creating = true;
    let session;
    try {
      await close();
      await mkdir(root,{recursive:true});
      session = {dir:await mkdtemp(path.join(root,'session-')),token:randomBytes(32).toString('hex'),expires:now()+PLAYBACK_TTL_MS};
      source.username = username;
      source.password = password;
      const child = spawnProcess(env.FFMPEG_BIN || 'ffmpeg',[
        '-nostdin','-hide_banner','-loglevel','error','-rtsp_transport','tcp','-i',source.href,
        '-map','0:v:0','-an','-c:v','copy','-f','hls','-hls_time','2',
        '-hls_list_size','3','-hls_flags','delete_segments+independent_segments',path.join(session.dir,'aqara.m3u8'),
      ],{stdio:['ignore','ignore','ignore']});
      session.child = child;
      active = session;
      const ended = () => {
        session.ended = true;
        void dispose(session).catch(()=>{});
      };
      child.once('error',ended);
      child.once('close',ended);
      session.timer = setTimeout(()=>{void dispose(session).catch(()=>{});},PLAYBACK_TTL_MS);
      session.timer.unref();
      return res.json({ok:true,protocol:'hls',playbackUrl:`${publicBase}/hls/${session.token}/aqara.m3u8`,expiresAt:session.expires});
    } catch {
      await dispose(session).catch(()=>{});
      return res.status(502).json({ok:false,error:'Unable to start RTSP relay'});
    } finally { creating = false; }
  });
  app.post('/v1/stop',authorized,async(_req,res)=>{
    if (creating) return res.status(409).json({ok:false,error:'Session change already in progress'});
    creating = true;
    try {await close();res.json({ok:true});}
    catch {res.status(503).json({ok:false,error:'Playback revoked; cleanup failed'});}
    finally {creating=false;}
  });
  return {app,close};
}
