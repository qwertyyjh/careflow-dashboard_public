import 'dotenv/config';

import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import pg from 'pg';

const { Pool } = pg;
const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT || 'project-20214079-3e84-4fbb-b9e';
const ADMIN_EMAIL = String(process.env.CAREFLOW_ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_USERNAME = String(process.env.CAREFLOW_ADMIN_USERNAME || 'admin').trim().toLowerCase();
const apply = process.argv.includes('--apply');
const inputPath = process.argv.find((value) => value.endsWith('.json'));

if (!inputPath) {
  throw new Error('Usage: node scripts/import-supabase-auth-export.mjs <private-export.json> [--apply]');
}

const inputStat = await stat(inputPath);
if ((inputStat.mode & 0o077) !== 0) {
  throw new Error('The export must be private. Run chmod 600 on the temporary JSON file.');
}

const parsed = JSON.parse(await readFile(inputPath, 'utf8'));
const sourceUsers = Array.isArray(parsed)
  ? parsed
  : Array.isArray(parsed?.payload)
    ? parsed.payload
    : typeof parsed?.payload === 'string'
      ? JSON.parse(parsed.payload)
      : Array.isArray(parsed?.[0]?.payload)
        ? parsed[0].payload
        : typeof parsed?.[0]?.payload === 'string'
          ? JSON.parse(parsed[0].payload)
          : null;

if (!Array.isArray(sourceUsers) || sourceUsers.length === 0 || sourceUsers.length > 1000) {
  throw new Error('The export must contain between 1 and 1000 users.');
}

const normalizedUsers = sourceUsers.map((user) => {
  const uid = String(user.uid || '').trim();
  const email = String(user.email || '').trim().toLowerCase();
  const username = String(user.username || '').trim();
  const displayName = String(user.displayName || username).trim();
  const passwordHash = String(user.passwordHash || '');
  if (!/^[0-9a-f-]{36}$/i.test(uid)) throw new Error('A source UID is invalid.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A source email is invalid.');
  if (!/^[A-Za-z0-9_]{4,20}$/.test(username)) throw new Error('A source username is invalid.');
  if (!/^\$2[abxy]\$\d{2}\$/.test(passwordHash)) throw new Error('A source password is not a supported bcrypt hash.');
  return { uid, email, username, displayName, passwordHash, emailVerified: user.emailVerified === true };
});

if (new Set(normalizedUsers.map((user) => user.email)).size !== normalizedUsers.length) {
  throw new Error('Duplicate source emails are not allowed.');
}
if (new Set(normalizedUsers.map((user) => user.username.toLowerCase())).size !== normalizedUsers.length) {
  throw new Error('Duplicate source usernames are not allowed.');
}

const accessToken = execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim();
const apiHeaders = {
  Authorization: `Bearer ${accessToken}`,
  'Content-Type': 'application/json',
  'x-goog-user-project': PROJECT_ID,
};
const batchGet = await fetch(
  `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:batchGet?maxResults=1000`,
  { headers: apiHeaders },
);
const batchGetBody = await batchGet.json();
if (!batchGet.ok) throw new Error(`Identity Platform list failed (${batchGet.status}).`);
const identityByEmail = new Map(
  (batchGetBody.users || []).map((user) => [String(user.email || '').trim().toLowerCase(), user]),
);
const missing = normalizedUsers.filter((user) => !identityByEmail.has(user.email));
const usersToImport = normalizedUsers.map((user) => ({
  ...user,
  uid: String(identityByEmail.get(user.email)?.localId || user.uid),
  providerUserInfo: identityByEmail.get(user.email)?.providerUserInfo || [],
}));

if (!apply) {
  console.log(JSON.stringify({ mode: 'dry-run', sourceUsers: normalizedUsers.length, existingUsers: normalizedUsers.length - missing.length, usersToImport: missing.length }));
  process.exit(0);
}

if (usersToImport.length) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:batchCreate`,
    {
      method: 'POST',
      headers: apiHeaders,
      body: JSON.stringify({
        hashAlgorithm: 'BCRYPT',
        allowOverwrite: true,
        users: usersToImport.map((user) => ({
          localId: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
          displayName: user.displayName,
          passwordHash: Buffer.from(user.passwordHash, 'utf8').toString('base64'),
          providerUserInfo: user.providerUserInfo,
        })),
      }),
    },
  );
  const body = await response.json();
  if (!response.ok || body.error?.length) {
    throw new Error(`Identity Platform import failed (${response.status}).`);
  }
  for (const user of usersToImport) identityByEmail.set(user.email, { localId: user.uid, email: user.email });
}

const pool = new Pool(
  process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        max: 1,
      }
    : {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT),
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
        max: 1,
      },
);
const client = await pool.connect();
try {
  await client.query('BEGIN');
  for (const user of normalizedUsers) {
    const identityUid = String(identityByEmail.get(user.email)?.localId || user.uid);
    await client.query(
      `INSERT INTO public.signup_allowlist (email, active)
       VALUES ($1, true)
       ON CONFLICT ((lower(email))) DO UPDATE SET active = true`,
      [user.email],
    );
    await client.query(
      `INSERT INTO public.auth_usernames (username, username_normalized, user_id, email)
       VALUES ($1, lower($1), $2, $3)
       ON CONFLICT (username_normalized) DO UPDATE SET
         username = EXCLUDED.username,
         user_id = EXCLUDED.user_id,
         email = EXCLUDED.email`,
      [user.username, identityUid, user.email],
    );
    const role = ADMIN_EMAIL && user.email === ADMIN_EMAIL && user.username.toLowerCase() === ADMIN_USERNAME
      ? 'admin'
      : 'member';
    await client.query(
      `INSERT INTO public.profiles (id, display_name, username, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         username = EXCLUDED.username,
         role = EXCLUDED.role,
         updated_at = now()`,
      [identityUid, user.displayName, user.username, role],
    );
  }
  await client.query('COMMIT');
  console.log(JSON.stringify({ mode: 'applied', sourceUsers: normalizedUsers.length, importedUsers: usersToImport.length, postgresMappings: normalizedUsers.length }));
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
