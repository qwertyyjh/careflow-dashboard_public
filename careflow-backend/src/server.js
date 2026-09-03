import 'dotenv/config';
import express from 'express';
import pg from 'pg';
import cors from 'cors';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 8080);

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use(cors({
  origin: process.env.CARE_FLOW_WEB_ORIGIN || 'https://careflow-dashboard2.abraham0925.chatgpt.site',
  methods: ['GET', 'POST', 'OPTIONS'],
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
