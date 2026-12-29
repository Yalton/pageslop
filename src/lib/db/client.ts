import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

const pool = new Pool({
  connectionString: process.env.DATABASE_URL!,
  max: 10,
})
export const db = drizzle({ client: pool, schema })

/** Closes the pool, for one-off scripts that must exit when done. */
export async function closeDb(): Promise<void> {
  await pool.end()
}
