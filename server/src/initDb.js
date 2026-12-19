import pg from 'pg';
import fs from 'node:fs';
import 'dotenv/config';

const base = {
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD,
};
const dbName = process.env.PGDATABASE || 'glixify_feedback';

const admin = new pg.Client({ ...base, database: 'postgres' });
await admin.connect();
const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [dbName]);
if (!rowCount) {
  await admin.query(`CREATE DATABASE "${dbName}"`);
  console.log(`Created database ${dbName}`);
}
await admin.end();

const db = new pg.Client({ ...base, database: dbName });
await db.connect();
await db.query(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
await db.end();
console.log('Schema ready.');
