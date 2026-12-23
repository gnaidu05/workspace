import { neon } from '@neondatabase/serverless';
import { createWidget } from '../../server/widget.mjs';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const sql = url ? neon(url) : null;
// The database itself refuses writes in a read-only transaction.
const read = sql && (async (text, params) => (await sql.transaction([sql.query(text, params)], { readOnly: true }))[0]);

export const GET = createWidget({ key: process.env.WIDGET_KEY, userId: process.env.WIDGET_USER_ID, read });
