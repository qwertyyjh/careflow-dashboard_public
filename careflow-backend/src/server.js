import 'dotenv/config';
import express from 'express';
import pg from 'pg';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 8080);

app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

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

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'careflow-backend' });
});

app.get('/health/db', async (_req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, error: 'Database configuration is missing' });
  }

  try {
    const result = await pool.query('SELECT 1 AS ok');
    return res.json({ ok: result.rows[0]?.ok === 1 });
  } catch {
    return res.status(503).json({ ok: false, error: 'Database connection failed' });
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
