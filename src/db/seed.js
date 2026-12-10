import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../auth/password.js';
import { createPool } from './pool.js';
import { runMigrations } from './migrate.js';

const __filename = fileURLToPath(import.meta.url);

const SEED_SPECS = [
  { userKey: 'SEED_ADMIN_USER', passKey: 'SEED_ADMIN_PASS', role: 'admin' },
  { userKey: 'SEED_SUBSCRIBER_USER', passKey: 'SEED_SUBSCRIBER_PASS', role: 'abonat' },
];

export async function seedUsers(pool, env = process.env) {
  const results = [];

  for (const spec of SEED_SPECS) {
    const rawUser = typeof env[spec.userKey] === 'string' ? env[spec.userKey].trim() : '';
    const rawPass = typeof env[spec.passKey] === 'string' ? env[spec.passKey] : '';

    if (!rawUser && !rawPass) {
      continue;
    }
    if (!rawUser || !rawPass) {
      throw new Error(`Both ${spec.userKey} and ${spec.passKey} must be set together`);
    }

    const username = rawUser.toLowerCase();
    const passwordHash = hashPassword(rawPass);
    const res = await pool.query(
      `INSERT INTO users (username, password_hash, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (username) DO NOTHING
       RETURNING username, role`,
      [username, passwordHash, spec.role]
    );

    results.push({
      username,
      role: spec.role,
      created: res.rowCount === 1,
    });
  }

  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await runMigrations(pool);
    const seeded = await seedUsers(pool, process.env);
    if (seeded.length === 0) {
      console.log('No SEED_* credentials provided; skipping seed.');
    } else {
      for (const item of seeded) {
        console.log(
          `${item.created ? 'Created' : 'Already exists'}: ${item.username} (${item.role})`
        );
      }
    }
  } finally {
    await pool.end();
  }
}
