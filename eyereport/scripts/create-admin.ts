import 'dotenv/config'
import { eq } from 'drizzle-orm'
import { createDb } from '../src/db/client'
import * as schema from '../src/db/schema'
import { hashPassword, temporaryPassword } from '../src/lib/password'
import { databaseUrlProblem } from './migrate'

/**
 * Creates the first EyeReport administrator, or gives an existing one a new one-time password (if everyone is locked
 * out). No command line needed on cPanel: set ADMIN_EMAIL and ADMIN_NAME under Environment variables, then
 * Run JS script → eyereport:create-admin. The one-time password is printed once; remove ADMIN_EMAIL afterwards.
 */
async function main() {
  const url = process.env.DATABASE_URL
  const problem = databaseUrlProblem(url)
  if (problem) throw new Error(problem)
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const name = process.env.ADMIN_NAME?.trim() || 'EyeReport administrator'
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set ADMIN_EMAIL (and ADMIN_NAME) under Environment variables, Save, and run this again.')
  }
  const { db, pool } = createDb(url!, 1)
  try {
    const password = temporaryPassword()
    const passwordHash = await hashPassword(password)
    const [existing] = await db.select().from(schema.staffUsers).where(eq(schema.staffUsers.email, email)).limit(1)
    if (existing) {
      await db
        .update(schema.staffUsers)
        .set({ passwordHash, role: 'admin', active: true, mustChangePassword: true, updatedAt: new Date() })
        .where(eq(schema.staffUsers.id, existing.id))
      await db.delete(schema.staffSessions).where(eq(schema.staffSessions.staffId, existing.id))
    } else {
      await db.insert(schema.staffUsers).values({ email, name, role: 'admin', passwordHash, mustChangePassword: true })
    }
    await db.insert(schema.auditLog).values({
      actorId: null,
      actorName: 'Set-up script',
      action: existing ? 'user.password_reset' : 'user.created',
      targetType: 'staff',
      targetLabel: email,
      notes: 'Administrator, via eyereport:create-admin',
    })
    console.log(`${existing ? 'Reset' : 'Created'} administrator ${email}.`)
    console.log(`One-time password: ${password}`)
    console.log('Sign in at /admin/login and choose your own password. Then remove ADMIN_EMAIL from the environment variables.')
  } finally {
    await pool.end()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
