import pg from 'pg';
import fs from 'node:fs';
import 'dotenv/config';

const base = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
};
const dbName = process.env.DB_NAME || 'glixify_feedback';

// Creating the database is optional: if the user is not allowed to (or cannot reach the
// maintenance "postgres" db), carry on and assume the database already exists.
try {
  const admin = new pg.Client({ ...base, database: 'postgres' });
  await admin.connect();
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [dbName]);
  if (!rowCount) {
    await admin.query(`CREATE DATABASE "${dbName}"`);
    console.log(`Created database ${dbName}`);
  }
  await admin.end();
} catch (err) {
  console.warn(`Skipping database creation (${err.message}). Using existing database "${dbName}".`);
}

const db = new pg.Client({ ...base, database: dbName });
await db.connect();
await db.query(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
await db.end();
console.log('Schema ready.');
