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
