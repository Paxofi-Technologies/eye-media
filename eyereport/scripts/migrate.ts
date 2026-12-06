import 'dotenv/config'
import path from 'node:path'
import { migrate } from 'drizzle-orm/mysql2/migrator'
import { createDb } from '../src/db/client'

/**
 * Explains what is wrong with DATABASE_URL without ever printing it (it holds the password).
 * Returns null when it looks usable.
 */
export function databaseUrlProblem(url: string | undefined): string | null {
  if (!url || !url.trim()) return 'DATABASE_URL is not set. Add it under Environment variables in the cPanel Node.js app, then restart.'
  if (url !== url.trim()) return 'DATABASE_URL has a space at the start or end. Remove it, then restart.'
  if (!/^mysql:\/\//.test(url)) return 'DATABASE_URL must start with mysql:// (mysql://USER:PASSWORD@localhost:3306/DATABASE).'
  try {
    const u = new URL(url)
    if (!u.username || !u.pathname.replace('/', '')) return 'DATABASE_URL is missing the user or the database name (mysql://USER:PASSWORD@localhost:3306/DATABASE).'
  } catch {
    return (
      'DATABASE_URL is not a valid address. This is almost always a special character in the password. ' +
      'Replace each one with its code: # → %23, @ → %40, / → %2F, ? → %3F, : → %3A, % → %25, & → %26, + → %2B, space → %20. ' +
      'Or give the database user a new password made only of letters and numbers.'
    )
  }
  return null
}

/** Applies pending SQL migrations. Also bundled into the cPanel release and run on every deploy. */
export async function runMigrations(url: string, migrationsFolder: string = defaultMigrationsDir()) {
  const problem = databaseUrlProblem(url)
  if (problem) throw new Error(problem)
  const { db, pool } = createDb(url, 1)
  try {
    await migrate(db, { migrationsFolder })
  } finally {
    await pool.end()
  }
}

/** `drizzle/` next to the scripts folder: repo root in dev, `server/` in the cPanel release. */
export function defaultMigrationsDir() {
  return process.env.MIGRATIONS_DIR ?? path.resolve(__dirname, '..', 'drizzle')
}

/** Drizzle wraps driver errors as "Failed query: …"; surface the underlying MySQL reason too. */
export function describeError(err: unknown): string {
  const parts: string[] = []
  let current: unknown = err
  for (let depth = 0; current && depth < 4; depth++) {
    if (current instanceof Error) {
      const code = (current as { code?: string }).code
      // Skip the bound parameters Drizzle appends: they can contain password hashes.
      parts.push((code ? `[${code}] ` : '') + current.message.split('\nparams:')[0])
      current = current.cause
    } else {
      parts.push(String(current))
      break
    }
  }
  return parts.join('\n  caused by: ')
}

if (process.argv[1] && /migrate\.(ts|cjs|js)$/.test(process.argv[1])) {
  runMigrations(process.env.DATABASE_URL!)
    .then(() => console.log('Migrations applied.'))
    .catch((err) => {
      console.error(describeError(err))
      process.exit(1)
    })
}
