import 'dotenv/config';
import pg from 'pg';
import { readFile } from 'node:fs/promises';
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
 if(!process.env.DATABASE_URL) throw Error('Copy backend/.env.example to backend/.env and set DATABASE_URL');
 await pool.query(await readFile(new URL('../schema.sql',import.meta.url),'utf8'));
 console.log('Database schema initialized.');
} finally {await pool.end();}
