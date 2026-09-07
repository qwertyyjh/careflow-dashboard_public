import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import cors from 'cors';
import { createCameraPairRouter } from './camera-pair.js';
import { createFallRouter } from './fall-demo.js';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 8080);

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb', verify: (req, _res, buffer) => {
  if (req.url.startsWith('/api/fall-demo') && buffer.length > 2048) {
    const error = new Error('Fall event body exceeds 2KB'); error.status = 413; throw error;
  }
} }));
app.use(cors({
  origin: process.env.CARE_FLOW_WEB_ORIGIN || 'https://careflow-dashboard2.abraham0925.chatgpt.site',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
}));

const hasDbConfig = Boolean(process.env.DATABASE_URL || process.env.DB_HOST);
const pool = hasDbConfig
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      host: process.env.DB_HOST,
      port: process.env.DB_PORT ? Number(process.env.DB_PORT) : undefined,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      max: 2,
      connectionTimeoutMillis: 5000,
    })
  : null;

const firebaseApp = getApps().length ? getApps()[0] : initializeApp();
const auth = getAuth(firebaseApp);

const ADMIN_EMAIL = String(process.env.CAREFLOW_ADMIN_EMAIL || 'yangjeehoo0925@gmail.com').trim().toLowerCase();
const ADMIN_USERNAME = String(process.env.CAREFLOW_ADMIN_USERNAME || 'admin').trim().toLowerCase();
const FIREBASE_WEB_API_KEY = String(process.env.FIREBASE_WEB_API_KEY || 'AIzaSyDe5N7Q7GvVYRJZwsnJkD8A8NRgQLo-Rcc').trim();
const usernameLookupAttempts = new Map();
const USERNAME_LOOKUP_WINDOW_MS = 60_000;
const USERNAME_LOOKUP_LIMIT = 20;
const isFallbackAdmin = (user) =>
  user.emailVerified === true &&
  String(user.email || '').trim().toLowerCase() === ADMIN_EMAIL &&
  String(user.displayName || '').trim().toLowerCase() === ADMIN_USERNAME;

const requireAdminIdentity = async (req, res, next) => {
  await requireIdentity(req, res, async () => {
    try {
      const user = await auth.getUser(req.identity.uid);
      const email = String(user.email || '').trim().toLowerCase();
      if (isFallbackAdmin(user)) {
        return next();
      }
      if (!pool) return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
      const mapping = await pool.query(
        `SELECT username FROM public.auth_usernames
         WHERE username_normalized = $2
           AND (user_id = $1 OR lower(email) = $3)
         LIMIT 1`,
        [user.uid, ADMIN_USERNAME, email],
      );
      const username = String(mapping.rows[0]?.username || '').trim().toLowerCase();
      if (
        user.emailVerified !== true ||
        email !== ADMIN_EMAIL ||
        username !== ADMIN_USERNAME ||
        mapping.rowCount !== 1
      ) {
        return res.status(403).json({ ok: false, error: 'Admin access required' });
      }
      return next();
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

const requireIdentity = async (req, res, next) => {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ ok: false, error: 'Authentication required' });
  try {
    req.identity = await auth.verifyIdToken(token);
    return next();
  } catch {
    return res.status(401).json({ ok: false, error: 'Invalid authentication token' });
  }
};

app.use('/api/camera-pair', createCameraPairRouter({ pool, requireIdentity, auth }));
app.use('/api/fall-demo', createFallRouter({ pool, requireIdentity, auth }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'careflow-backend' });
});

app.get('/health/db', async (_req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  }

  try {
    const result = await pool.query(`
      SELECT COUNT(*)::int AS table_count
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
    `, [['patients', 'staff', 'devices', 'fall_detection_events', 'alarm_events']]);
    return res.json({
      ok: result.rows[0]?.table_count === 5,
      required_tables: result.rows[0]?.table_count === 5,
    });
  } catch {
    return res.status(503).json({ ok: false, error: 'Database connection failed' });
  }
});

// The relay owns the RTSP credentials. The browser receives only a short-lived
// playback URL after Firebase authentication has been verified.
app.post('/api/cameras/aqara/session', requireIdentity, async (req, res) => {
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
  if (!pool) return res.status(503).json({ ok: false, error: 'Authentication service unavailable' });

  try {
    const result = await pool.query(
      'SELECT email FROM public.auth_usernames WHERE username_normalized = lower($1) LIMIT 1',
      [username],
    );
    const email = String(result.rows[0]?.email || '').trim().toLowerCase();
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
  if (!pool) return res.status(503).json({ ok: false, error: 'Authentication service unavailable' });
  try {
    const result = await pool.query(
      'SELECT username FROM public.auth_usernames WHERE lower(email) = $1 ORDER BY username_normalized LIMIT 1',
      [email],
    );
    if (result.rows[0]?.username) return res.json({ ok: true, username: result.rows[0].username });
  } catch {
    return res.status(503).json({ ok: false, error: 'Authentication service unavailable' });
  }
  return res.status(401).json({ ok: false, error: 'Invalid credentials' });
});

app.post('/api/auth/claim-username', requireIdentity, async (req, res) => {
  if (!pool) return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  const username = String(req.body?.username || '').trim();
  if (!/^[A-Za-z0-9_]{4,20}$/.test(username)) {
    return res.status(400).json({ ok: false, error: 'Invalid username' });
  }
  try {
    const email = String(req.identity.email || '').trim().toLowerCase();
    const allowed = await pool.query(
      `SELECT 1 FROM public.signup_allowlist
       WHERE lower(email) = $1 AND active = true
       LIMIT 1`,
      [email],
    );
    if (!allowed.rowCount) return res.status(403).json({ ok: false, error: 'Signup is not allowed for this email' });
    await pool.query(
      `INSERT INTO public.auth_usernames (username, user_id, email)
       VALUES ($1, $2, $3)`,
      [username, req.identity.uid, email || null],
    );
    return res.status(201).json({ ok: true });
  } catch (error) {
    if (error?.code === '23505') {
      return res.status(409).json({ ok: false, error: 'Username already taken' });
    }
    return res.status(503).json({ ok: false, error: 'Username reservation failed' });
  }
});

// PostgreSQL careflow is the application profile source of truth. Firebase is
// used only to prove identity and to manage the password credential.
app.get('/api/account/profile', requireIdentity, async (req, res) => {
  if (!pool) return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  try {
    let result = await pool.query(
      `SELECT id, display_name, username, role
       FROM public.profiles WHERE id = $1 LIMIT 1`,
      [req.identity.uid],
    );
    if (!result.rowCount) {
      const user = await auth.getUser(req.identity.uid);
      const email = String(user.email || '').trim().toLowerCase();
      const mapping = await pool.query(
        `SELECT username FROM public.auth_usernames
         WHERE user_id = $1 OR lower(email) = $2
         ORDER BY CASE WHEN user_id = $1 THEN 0 ELSE 1 END
         LIMIT 1`,
        [req.identity.uid, email],
      );
      const username = String(mapping.rows[0]?.username || user.displayName || '').trim();
      if (!/^[A-Za-z0-9_]{4,20}$/.test(username)) {
        return res.status(404).json({ ok: false, error: 'Profile not found' });
      }
      const role = email === ADMIN_EMAIL && username.toLowerCase() === ADMIN_USERNAME ? 'admin' : 'member';
      result = await pool.query(
        `INSERT INTO public.profiles (id, display_name, username, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           username = EXCLUDED.username,
           role = EXCLUDED.role,
           updated_at = now()
         RETURNING id, display_name, username, role`,
        [req.identity.uid, user.displayName || username, username, role],
      );
    }
    return res.json({ ok: true, profile: result.rows[0] });
  } catch {
    return res.status(503).json({ ok: false, error: 'Profile query failed' });
  }
});

app.patch('/api/account/profile', requireIdentity, async (req, res) => {
  if (!pool) return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  const displayName = String(req.body?.displayName || '').trim();
  const username = String(req.body?.username || '').trim();
  if (!displayName || !/^[A-Za-z0-9_]{4,20}$/.test(username)) {
    return res.status(400).json({ ok: false, error: 'Invalid profile' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const email = String(req.identity.email || '').trim().toLowerCase();
    const role = email === ADMIN_EMAIL && username.toLowerCase() === ADMIN_USERNAME ? 'admin' : 'member';
    const conflictingMapping = await client.query(
      `SELECT user_id FROM public.auth_usernames
       WHERE username_normalized = lower($1) AND user_id <> $2
       LIMIT 1`,
      [username, req.identity.uid],
    );
    if (conflictingMapping.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ ok: false, error: 'Username already taken' });
    }
    await client.query(
      `INSERT INTO public.auth_usernames (username, user_id, email)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET
         username = EXCLUDED.username,
         email = EXCLUDED.email`,
      [username, req.identity.uid, email || null],
    );
    const result = await client.query(
      `INSERT INTO public.profiles (id, display_name, username, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         username = EXCLUDED.username,
         role = EXCLUDED.role,
         updated_at = now()
       RETURNING id, display_name, username, role`,
      [req.identity.uid, displayName, username, role],
    );
    await client.query('COMMIT');
    return res.json({ ok: true, profile: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error?.code === '23505') return res.status(409).json({ ok: false, error: 'Username already taken' });
    return res.status(503).json({ ok: false, error: 'Profile update failed' });
  } finally {
    client.release();
  }
});

app.get('/api/dashboard', requireIdentity, async (_req, res) => {
  if (!pool) return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  try {
    const [patients, staff, devices, fallEvents, alarms] = await Promise.all([
      pool.query('SELECT * FROM public.patients ORDER BY COALESCE(display_order, 999999), id'),
      pool.query('SELECT * FROM public.staff ORDER BY COALESCE(display_order, 999999), display_name'),
      pool.query('SELECT * FROM public.devices ORDER BY device_code'),
      pool.query('SELECT * FROM public.fall_detection_events ORDER BY detected_at DESC LIMIT 100'),
      pool.query('SELECT * FROM public.alarm_events ORDER BY occurred_at DESC LIMIT 100'),
    ]);
    return res.json({ ok: true, source: 'postgresql-careflow', patients: patients.rows, staff: staff.rows, devices: devices.rows, fallEvents: fallEvents.rows, alarms: alarms.rows });
  } catch {
    return res.status(503).json({ ok: false, error: 'Dashboard data query failed' });
  }
});

app.post('/api/alarms/:id/acknowledge', requireIdentity, async (req, res) => {
  if (!pool) return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  try {
    const result = await pool.query(
      'UPDATE public.alarm_events SET acknowledged_at = COALESCE(acknowledged_at, now()) WHERE id = $1 RETURNING id, acknowledged_at',
      [req.params.id],
    );
    if (!result.rowCount) return res.status(404).json({ ok: false, error: 'Alarm not found' });
    return res.json({ ok: true, alarm: result.rows[0] });
  } catch {
    return res.status(503).json({ ok: false, error: 'Alarm update failed' });
  }
});

app.get('/api/admin/access', requireAdminIdentity, (_req, res) => {
  res.json({ ok: true, admin: true });
});

app.get('/api/admin/signup-allowlist', requireAdminIdentity, async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, email, active, created_at FROM public.signup_allowlist ORDER BY created_at DESC',
    );
    return res.json({ ok: true, entries: result.rows });
  } catch {
    return res.status(503).json({ ok: false, error: 'Allowlist query failed' });
  }
});

app.post('/api/admin/signup-allowlist', requireAdminIdentity, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Invalid email' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO public.signup_allowlist (email, active)
       VALUES ($1, true)
       ON CONFLICT ((lower(email))) DO UPDATE SET active = true
       RETURNING id, email, active, created_at`,
      [email],
    );
    return res.status(201).json({ ok: true, entry: result.rows[0] });
  } catch {
    return res.status(503).json({ ok: false, error: 'Allowlist update failed' });
  }
});

app.patch('/api/admin/signup-allowlist/:id', requireAdminIdentity, async (req, res) => {
  const nextEmail = req.body?.email === undefined ? null : String(req.body.email).trim().toLowerCase();
  const hasActive = typeof req.body?.active === 'boolean';
  if (
    !/^[0-9a-f-]{36}$/i.test(req.params.id) ||
    (!hasActive && nextEmail === null) ||
    (nextEmail !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail))
  ) {
    return res.status(400).json({ ok: false, error: 'Invalid allowlist request' });
  }
  try {
    const current = await pool.query(
      'SELECT email FROM public.signup_allowlist WHERE id = $1 LIMIT 1',
      [req.params.id],
    );
    if (!current.rowCount) return res.status(404).json({ ok: false, error: 'Allowlist entry not found' });
    if (
      String(current.rows[0].email || '').trim().toLowerCase() === ADMIN_EMAIL &&
      ((nextEmail !== null && nextEmail !== ADMIN_EMAIL) || req.body.active === false)
    ) {
      return res.status(400).json({ ok: false, error: 'Admin allowlist entry cannot be changed' });
    }
    const result = await pool.query(
      `UPDATE public.signup_allowlist
       SET email = COALESCE($2, email), active = COALESCE($3, active)
       WHERE id = $1
       RETURNING id, email, active, created_at`,
      [req.params.id, nextEmail, hasActive ? req.body.active : null],
    );
    return res.json({ ok: true, entry: result.rows[0] });
  } catch (error) {
    if (error?.code === '23505') return res.status(409).json({ ok: false, error: 'Email is already allowed' });
    return res.status(503).json({ ok: false, error: 'Allowlist update failed' });
  }
});

app.delete('/api/admin/signup-allowlist/:id', requireAdminIdentity, async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) {
    return res.status(400).json({ ok: false, error: 'Invalid allowlist request' });
  }
  try {
    const result = await pool.query(
      `DELETE FROM public.signup_allowlist
       WHERE id = $1 AND lower(email) <> $2
       RETURNING id`,
      [req.params.id, ADMIN_EMAIL],
    );
    if (!result.rowCount) return res.status(400).json({ ok: false, error: 'Admin allowlist entry cannot be removed' });
    return res.json({ ok: true });
  } catch {
    return res.status(503).json({ ok: false, error: 'Allowlist delete failed' });
  }
});

const adminAccount = (user, mapping) => ({
  id: user.uid,
  email: user.email || '',
  email_confirmed_at: user.emailVerified ? user.metadata?.lastSignInTime || user.metadata?.creationTime || null : null,
  created_at: user.metadata?.creationTime || null,
  last_sign_in_at: user.metadata?.lastSignInTime || null,
  banned_until: null,
  username: mapping?.username || '',
  display_name: user.displayName || '',
  role: user.email?.toLowerCase() === ADMIN_EMAIL && mapping?.username?.toLowerCase() === ADMIN_USERNAME ? 'admin' : 'user',
  banned: user.disabled === true,
});

app.get('/api/admin/accounts', requireAdminIdentity, async (_req, res) => {
  try {
    const users = [];
    let pageToken;
    do {
      const page = await auth.listUsers(1000, pageToken);
      users.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken && users.length < 5000);
    const ids = users.map((user) => user.uid);
    const mappings = ids.length
      ? await pool.query('SELECT user_id, username FROM public.auth_usernames WHERE user_id = ANY($1::text[])', [ids])
      : { rows: [] };
    const mappingById = new Map(mappings.rows.map((row) => [row.user_id, row]));
    return res.json({ ok: true, accounts: users.map((user) => adminAccount(user, mappingById.get(user.uid))) });
  } catch {
    return res.status(503).json({ ok: false, error: 'Account query failed' });
  }
});

app.patch('/api/admin/accounts/:id', requireAdminIdentity, async (req, res) => {
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(req.params.id) || typeof req.body?.banned !== 'boolean') {
    return res.status(400).json({ ok: false, error: 'Invalid account request' });
  }
  try {
    const target = await auth.getUser(req.params.id);
    if (target.email?.toLowerCase() === ADMIN_EMAIL) return res.status(400).json({ ok: false, error: 'Admin account cannot be changed' });
    await auth.updateUser(target.uid, { disabled: req.body.banned });
    return res.json({ ok: true, message: req.body.banned ? 'Account suspended' : 'Account suspension removed' });
  } catch {
    return res.status(503).json({ ok: false, error: 'Account update failed' });
  }
});

app.delete('/api/admin/accounts/:id', requireAdminIdentity, async (req, res) => {
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(req.params.id)) return res.status(400).json({ ok: false, error: 'Invalid account request' });
  const client = await pool.connect();
  try {
    const target = await auth.getUser(req.params.id);
    if (target.email?.toLowerCase() === ADMIN_EMAIL) return res.status(400).json({ ok: false, error: 'Admin account cannot be deleted' });
    await client.query('BEGIN');
    await client.query('DELETE FROM public.auth_usernames WHERE user_id = $1', [target.uid]);
    await client.query('DELETE FROM public.profiles WHERE id = $1', [target.uid]);
    await auth.deleteUser(target.uid);
    await client.query('COMMIT');
    return res.json({ ok: true, message: 'Account deleted' });
  } catch {
    await client.query('ROLLBACK');
    return res.status(503).json({ ok: false, error: 'Account delete failed' });
  } finally {
    client.release();
  }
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
