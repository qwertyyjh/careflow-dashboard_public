import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import {tenantDatabase} from './tenant-db.js';
import cors from 'cors';
import { createCameraPairRouter } from './camera-pair.js';
import { createFallRouter } from './fall-demo.js';
import { createJetsonPairRouter } from './jetson-pair.js';
import { createIdentityGuards } from './identity-guards.js';
import { createHospitalAdminRouter } from './hospital-admin.js';
import { hospitalDashboard, hospitalAlarmAck, hospitalFallAction } from './hospital-data.js';
import { createStaffAccountsRouter } from './staff-accounts.js';
import { createGlobalAdminCheck } from './global-admin.js';
import { createQrRouter } from './qr-tokens.js';
import { databaseConfig } from './db-config.js';
import { hasFallEvents } from './fall-events.js';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 8080);

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb', verify: (req, _res, buffer) => {
  if ((req.url.startsWith('/api/fall-demo') || req.url.startsWith('/api/fall-events')) && req.headers['content-type']?.startsWith('application/json') && buffer.length > 2048) {
    const error = new Error('Fall event body exceeds 2KB'); error.status = 413; throw error;
  }
} }));
const defaultWebOrigins = [
  'https://careflow-dashboard2.abraham0925.chatgpt.site',
  'https://careflow-dashboard2-web-f6maldwbfa-du.a.run.app',
];
const webOrigins = new Set(String(process.env.CARE_FLOW_WEB_ORIGIN || defaultWebOrigins.join(','))
  .split(',').map((origin) => origin.trim()).filter(Boolean));
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || webOrigins.has(origin)),
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
}));

const hasDbConfig = Boolean(process.env.DATABASE_URL || process.env.DB_HOST);
const pool = hasDbConfig
  ? new Pool({
      ...databaseConfig(),
      max: 2,
      connectionTimeoutMillis: 5000,
    })
  : null;

const firebaseApp = getApps().length ? getApps()[0] : initializeApp();
const auth = getAuth(firebaseApp);

const ADMIN_EMAIL = String(process.env.CAREFLOW_ADMIN_EMAIL || 'yangjeehoo0925@gmail.com').trim().toLowerCase();
const ADMIN_USERNAME = String(process.env.CAREFLOW_ADMIN_USERNAME || 'admin').trim().toLowerCase();
const ADMIN_UID = String(process.env.CAREFLOW_ADMIN_UID || '').trim();
const FIREBASE_WEB_API_KEY = String(process.env.FIREBASE_WEB_API_KEY || 'AIzaSyDe5N7Q7GvVYRJZwsnJkD8A8NRgQLo-Rcc').trim();
const usernameLookupAttempts = new Map();
const USERNAME_LOOKUP_WINDOW_MS = 60_000;
const USERNAME_LOOKUP_LIMIT = 20;
const isApprovedAdmin = createGlobalAdminCheck({email:ADMIN_EMAIL,uid:ADMIN_UID});

const requireAdminIdentity = async (req, res, next) => {
  await requireIdentity(req, res, async () => {
    try {
      if (await isApprovedAdmin(req.identityUser)) {req.db=tenantDatabase(pool,{isAdmin:true,uid:req.identity.uid});return next();}
      return res.status(403).json({ ok: false, error: 'Admin access required' });
    } catch {
      return res.status(403).json({ ok: false, error: 'Admin access required' });
    }
  });
};

const isUsernameLookupAllowed = (ip) => {
  const now = Date.now();
  const entry = usernameLookupAttempts.get(ip);
  if (!entry || now - entry.startedAt >= USERNAME_LOOKUP_WINDOW_MS) {
    usernameLookupAttempts.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (entry.count >= USERNAME_LOOKUP_LIMIT) return false;
  entry.count += 1;
  return true;
};

const {requireIdentity, requireBusinessIdentity} = createIdentityGuards({auth, isApprovedAdmin,pool});

app.use('/api', (_req,res,next)=>{res.set('Cache-Control','no-store');next();});
app.use('/api', createStaffAccountsRouter({auth,requireIdentity,requireAdminIdentity,isApprovedAdmin,pool,adminEmail:ADMIN_EMAIL,adminUsername:ADMIN_USERNAME}));
app.use('/api/admin', createHospitalAdminRouter({auth,requireAdminIdentity,isApprovedAdmin}));

const retiredPairing=async(_req,res,next)=>{
  try {
    if(pool&&await hasFallEvents(pool))return res.status(410).json({error:'임시 연결 코드 방식은 종료되었습니다. Jetson 직접 연결을 사용하세요.'});
    return next();
  }catch{return res.status(503).json({error:'연결 방식 확인에 실패했습니다.'});}
};
app.use('/api/camera-pair', requireBusinessIdentity, retiredPairing, createCameraPairRouter({ pool, requireIdentity, auth }));
app.use('/api/jetson-pair', requireBusinessIdentity, retiredPairing, createJetsonPairRouter({ pool, auth }));
app.use('/api/fall-demo', requireBusinessIdentity, createFallRouter({ pool, requireIdentity, auth }));
app.use('/api/fall-events', requireBusinessIdentity, createFallRouter({ pool, requireIdentity, auth }));
app.use('/api/qr', requireBusinessIdentity, createQrRouter());

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'careflow-backend' });
});

app.get('/health/db', async (_req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  }

  try {
    const three=await hasFallEvents(pool);
    const required=three?['patients','staff','fall_events']:['patients','staff','devices','fall_detection_events','jetson_pair_codes','browser_fall_alerts'];
    const result = await pool.query(`
      SELECT COUNT(*)::int AS table_count
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
    `, [required]);
    return res.json({
      ok: result.rows[0]?.table_count === required.length,
      required_tables: result.rows[0]?.table_count === required.length,
      schema: three?'three-tables':'six-tables',
    });
  } catch {
    return res.status(503).json({ ok: false, error: 'Database connection failed' });
  }
});

// The relay owns the RTSP credentials. The browser receives only a short-lived
// playback URL after Firebase authentication has been verified.
app.post('/api/cameras/aqara/session', requireBusinessIdentity, async (req, res) => {
  const rtspUrl = String(req.body?.rtspUrl || '').trim();
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!/^rtsp:\/\//i.test(rtspUrl) || !username || !password) {
    return res.status(400).json({ ok: false, error: 'RTSP 주소, 사용자명, 비밀번호가 필요합니다.' });
  }
  if (!process.env.CAMERA_RELAY_BASE_URL) {
    return res.status(503).json({ ok: false, error: '카메라 중계 서버가 아직 설정되지 않았습니다.' });
  }
  // A relay service must validate/store these values server-side and return a
  // signed, expiring WebRTC/HLS URL. Never reflect credentials to the client.
  try {
    const relayResponse = await fetch(`${process.env.CAMERA_RELAY_BASE_URL}/v1/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.CAMERA_RELAY_API_TOKEN || ''}` },
      body: JSON.stringify({ rtspUrl, username, password, subject: req.identity.uid }),
      signal: AbortSignal.timeout(8000),
    });
    if (!relayResponse.ok) return res.status(502).json({ ok: false, error: '카메라 중계 서버가 연결을 거부했습니다.' });
    const relay = await relayResponse.json();
    if (!relay.playbackUrl || !/^https:\/\//i.test(relay.playbackUrl)) {
      return res.status(502).json({ ok: false, error: '중계 서버가 안전한 재생 주소를 반환하지 않았습니다.' });
    }
    return res.json({ ok: true, playbackUrl: relay.playbackUrl, protocol: relay.protocol || 'webrtc' });
  } catch {
    return res.status(504).json({ ok: false, error: '카메라 중계 서버에 연결하지 못했습니다.' });
  }
});

app.post('/api/auth/resolve-username', async (req, res) => {
  if (!isUsernameLookupAllowed(req.ip || 'unknown')) {
    return res.status(429).json({ ok: false, error: 'Too many requests' });
  }
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!/^[A-Za-z0-9_]{4,20}$/.test(username) || password.length < 8 || !FIREBASE_WEB_API_KEY) {
    return res.status(400).json({ ok: false, error: 'Invalid credentials' });
  }
  try {
    let email='';
    if(username.toLowerCase()===ADMIN_USERNAME&&ADMIN_UID) {
      const admin=await auth.getUser(ADMIN_UID);
      if(await isApprovedAdmin(admin))email=ADMIN_EMAIL;
    } else {
      const users=[];let pageToken;
      do{const page=await auth.listUsers(1000,pageToken);users.push(...page.users);pageToken=page.pageToken;}while(pageToken&&users.length<5000);
      const match=users.find(user=>String(user.customClaims?.careflowUsername||'').trim().toLowerCase()===username.toLowerCase());
      email=String(match?.email||'').trim().toLowerCase();
    }
    if (!email) return res.status(401).json({ ok: false, error: 'Invalid credentials' });
    const identityResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
        signal: AbortSignal.timeout(8000),
      },
    );
    const identity = await identityResponse.json();
    if (!identityResponse.ok || !identity.localId || String(identity.email || '').trim().toLowerCase() !== email) {
      return res.status(401).json({ ok: false, error: 'Invalid credentials' });
    }
    return res.json({ ok: true, email });
  } catch {
    return res.status(503).json({ ok: false, error: 'Authentication service unavailable' });
  }
});

app.post('/api/auth/lookup-username', async (req, res) => {
  if (!isUsernameLookupAllowed(req.ip || 'unknown')) {
    return res.status(429).json({ ok: false, error: 'Too many requests' });
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Invalid credentials' });
  }
  try {
    if(email===ADMIN_EMAIL&&ADMIN_UID) {
      const admin=await auth.getUser(ADMIN_UID);
      if(await isApprovedAdmin(admin))return res.json({ok:true,username:ADMIN_USERNAME});
    }
    const users=[];let pageToken;
    do{const page=await auth.listUsers(1000,pageToken);users.push(...page.users);pageToken=page.pageToken;}while(pageToken&&users.length<5000);
    const match=users.find(user=>String(user.email||'').trim().toLowerCase()===email);
    const username=String(match?.customClaims?.careflowUsername||'');
    if(username)return res.json({ok:true,username});
  } catch {
    return res.status(503).json({ ok: false, error: 'Authentication service unavailable' });
  }
  return res.status(401).json({ ok: false, error: 'Invalid credentials' });
});

app.get('/api/dashboard', requireBusinessIdentity, hospitalDashboard(pool));
app.post('/api/alarms/:id/acknowledge', requireBusinessIdentity, hospitalAlarmAck(pool));
app.post('/api/alarms/:id/action', requireBusinessIdentity, hospitalFallAction(pool));

app.get('/api/admin/access', requireAdminIdentity, (_req, res) => {
  res.json({ ok: true, admin: true });
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`careflow-backend listening on port ${port}`);
});

const shutdown = async () => {
  server.close(async () => {
    if (pool) await pool.end();
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
