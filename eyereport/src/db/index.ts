import 'server-only'
import { createDb } from './client'
import * as schema from './schema'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is not set')

// One pool per process, always: hot reloads in development, and in production any second copy of this module
// that the bundler may create would otherwise open its own pool. Shared hosts cap connections per account,
// so (app processes × DB_POOL_SIZE) must stay below that cap (see the deployment guide).
const globalForDb = globalThis as unknown as { eyeReportDb?: ReturnType<typeof createDb> }
const conn = (globalForDb.eyeReportDb ??= createDb(url, Number(process.env.DB_POOL_SIZE ?? 5)))

export const db = conn.db
export { schema }
