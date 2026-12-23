import { neon } from '@neondatabase/serverless';
import { createHandler } from '../server/account.mjs';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const sql = url ? neon(url) : null;
const handle = createHandler(sql && ((text, params) => sql.query(text, params)));

export const GET = handle;
export const POST = handle;
