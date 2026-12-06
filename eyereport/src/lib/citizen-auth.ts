import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, lt, sql } from 'drizzle-orm'
import { db, schema } from '@/db'
import { CODE_TTL_MS, hashCode, MAX_SENDS, newCode } from './otp'
import { isHttps } from './site'
import type { Citizen } from '@/db/schema'

/**
 * Citizen sign-in (decision D25): phone number, then a one-time code sent to the account's email.
 * Citizen sessions are separate from staff sessions (different cookie, different table) and never carry staff rights.
 */

const SECURE = isHttps()
export const CITIZEN_COOKIE = SECURE ? '__Host-eye_citizen' : 'eye_citizen'
export const CODE_COOKIE = SECURE ? '__Host-eye_code' : 'eye_code'
const SESSION_TTL_MS = 30 * 24 * 60 * 60_000

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')
const cookieOpts = (expires: Date) => ({ httpOnly: true, secure: SECURE, sameSite: 'lax' as const, path: '/', expires })

/* ------------------------------ sessions ------------------------------ */

export async function createCitizenSession(citizenId: string) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
  await db.insert(schema.citizenSessions).values({ id: sha256(token), citizenId, expiresAt })
  await db.delete(schema.citizenSessions).where(lt(schema.citizenSessions.expiresAt, new Date()))
  ;(await cookies()).set(CITIZEN_COOKIE, token, cookieOpts(expiresAt))
}

export async function destroyCitizenSession() {
  const jar = await cookies()
  const token = jar.get(CITIZEN_COOKIE)?.value
  if (token && token.length <= 100) await db.delete(schema.citizenSessions).where(eq(schema.citizenSessions.id, sha256(token)))
  jar.delete(CITIZEN_COOKIE)
}

export type SessionCitizen = Pick<Citizen, 'id' | 'name' | 'phone' | 'email'>

export const getCurrentCitizen = cache(async (): Promise<SessionCitizen | null> => {
  const token = (await cookies()).get(CITIZEN_COOKIE)?.value
  if (!token || token.length > 100) return null
  const [row] = await db
    .select({ id: schema.citizens.id, name: schema.citizens.name, phone: schema.citizens.phone, email: schema.citizens.email })
    .from(schema.citizenSessions)
    .innerJoin(schema.citizens, eq(schema.citizens.id, schema.citizenSessions.citizenId))
    .where(
      and(
        eq(schema.citizenSessions.id, sha256(token)),
        gt(schema.citizenSessions.expiresAt, new Date()),
        eq(schema.citizens.active, true),
      ),
    )
    .limit(1)
  return row ?? null
})

/** For citizen pages: sends signed-out visitors to sign in, then back to `here`. */
export async function requireCitizen(here: string): Promise<SessionCitizen> {
  const c = await getCurrentCitizen()
  if (!c) redirect(`/login?next=${encodeURIComponent(here)}`)
  return c
}

/* ------------------------------ one-time codes ------------------------------ */

/**
 * Starts a sign-in code for `citizenId` (or a dummy one when no account matched) and remembers it in this browser.
 * Returns the code to email, or null for a dummy.
 */
export async function startChallenge(citizenId: string | null): Promise<string | null> {
  const token = randomBytes(32).toString('base64url')
  const id = sha256(token)
  const code = newCode()
  const expiresAt = new Date(Date.now() + CODE_TTL_MS)
  await db.delete(schema.citizenCodes).where(lt(schema.citizenCodes.expiresAt, new Date()))
  // One open code per account: asking again replaces the earlier one.
  if (citizenId) await db.delete(schema.citizenCodes).where(eq(schema.citizenCodes.citizenId, citizenId))
  await db.insert(schema.citizenCodes).values({ id, citizenId, codeHash: hashCode(id, code), expiresAt })
  ;(await cookies()).set(CODE_COOKIE, token, cookieOpts(new Date(Date.now() + CODE_TTL_MS + 5 * 60_000)))
  return citizenId ? code : null
}

export type ChallengeRow = typeof schema.citizenCodes.$inferSelect

export async function currentChallenge(): Promise<ChallengeRow | null> {
  const token = (await cookies()).get(CODE_COOKIE)?.value
  if (!token || token.length > 100) return null
  const [row] = await db.select().from(schema.citizenCodes).where(eq(schema.citizenCodes.id, sha256(token))).limit(1)
  return row ?? null
}

/** Counts one try against the challenge and returns the new total. */
export async function countAttempt(row: ChallengeRow): Promise<number> {
  await db
    .update(schema.citizenCodes)
    .set({ attempts: sql`${schema.citizenCodes.attempts} + 1` })
    .where(eq(schema.citizenCodes.id, row.id))
  return row.attempts + 1
}

/** A fresh code for the same challenge (same browser), up to MAX_SENDS in all. Returns null when used up. */
export async function renewChallenge(row: ChallengeRow): Promise<{ code: string | null } | null> {
  if (row.sends >= MAX_SENDS) return null
  const code = newCode()
  await db
    .update(schema.citizenCodes)
    .set({ codeHash: hashCode(row.id, code), attempts: 0, sends: row.sends + 1, expiresAt: new Date(Date.now() + CODE_TTL_MS) })
    .where(eq(schema.citizenCodes.id, row.id))
  return { code: row.citizenId ? code : null }
}

export async function finishChallenge(row: ChallengeRow) {
  await db.delete(schema.citizenCodes).where(eq(schema.citizenCodes.id, row.id))
  ;(await cookies()).delete(CODE_COOKIE)
}
