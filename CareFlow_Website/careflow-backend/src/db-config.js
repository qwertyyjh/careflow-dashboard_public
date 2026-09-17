import {parse} from 'pg-connection-string';

// Parse once, then enforce verification. Passing connectionString to pg again
// would let sslmode/uselibpqcompat override the verified SSL object.
export function databaseConfig(env = process.env) {
  const fromUrl = env.DATABASE_URL ? parse(env.DATABASE_URL) : {};
  const config = {
    host:env.DB_HOST, port:env.DB_PORT ? Number(env.DB_PORT) : undefined,
    database:env.DB_NAME, user:env.DB_USER, password:env.DB_PASSWORD,
    ...fromUrl,
  };
  const mode = env.PGSSLMODE;
  // Explicit user-approved exception (2026-09-15), scoped to the academy DB.
  // Encryption remains enabled; this mode does NOT authenticate the server.
  const policy = env.DB_TLS_POLICY || 'verify';
  if (!['verify', 'academy-encrypted-unverified'].includes(policy)) {
    throw new Error('Unknown DB TLS policy');
  }
  if (policy === 'academy-encrypted-unverified') {
    if (env.DB_SSL !== 'true' || config.host !== 'project-db-campus.smhrd.com'
      || Number(config.port) !== 3310 || config.database !== 'careflow') {
      throw new Error('Unverified TLS is authorized only for the academy careflow endpoint');
    }
    config.ssl = {rejectUnauthorized: false};
    delete config.connectionString;
    return config;
  }
  const ssl = fromUrl.ssl ?? (env.DB_SSL === 'true' ? true :
    mode && mode !== 'disable' ? true : false);
  if (ssl || env.DB_SSL === 'true') {
    const verified = typeof ssl === 'object' ? {...ssl} : {};
    // Never retain the libpq-compatible hostname bypass.
    delete verified.checkServerIdentity;
    config.ssl = {...verified, rejectUnauthorized:true};
    if (env.DB_SSL_CA) config.ssl.ca = env.DB_SSL_CA;
  } else config.ssl = false;
  // No parsed query key may trigger a second connection-string parse.
  delete config.connectionString;
  return config;
}
