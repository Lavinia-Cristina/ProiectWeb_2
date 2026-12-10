import pg from 'pg';

const { Pool } = pg;

export function createPool(databaseUrl) {
  if (!databaseUrl || !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new Error('DATABASE_URL is required and must be a PostgreSQL connection URL');
  }

  const parsed = new URL(databaseUrl);
  const sslMode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
  const isLocalHost = ['localhost', '127.0.0.1', 'db'].includes(parsed.hostname);
  const useSsl =
    sslMode === 'require' ||
    sslMode === 'verify-ca' ||
    sslMode === 'verify-full' ||
    (!isLocalHost && sslMode !== 'disable');

  return new Pool({
    connectionString: databaseUrl,
    ssl: useSsl ? { rejectUnauthorized: true } : false,
  });
}
