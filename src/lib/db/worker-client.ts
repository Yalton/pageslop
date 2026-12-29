import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

// DIRECT connection (no -pooler in hostname): pg-boss needs LISTEN/NOTIFY.

const pool = new Pool({
  connectionString: process.env.DATABASE_URL_DIRECT!,
  max: 5,
})
export const db = drizzle({ client: pool, schema })
