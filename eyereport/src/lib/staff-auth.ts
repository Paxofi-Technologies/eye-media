import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, lt } from 'drizzle-orm'
import { db, schema } from '@/db'
import { isHttps } from './site'
import { can, type Permission } from './rbac'
import type { StaffUser } from '@/db/schema'

/**
 * EyeReport staff sign-in (D31): email and password, 12-hour sessions. A separate cookie and table from citizens,
 * so a citizen session never carries staff rights.
 */

const SECURE = isHttps()
export const STAFF_COOKIE = SECURE ? '__Host-eye_staff' : 'eye_staff'
const SESSION_TTL_MS = 12 * 60 * 60_000

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

export async function createStaffSession(staffId: string) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
  await db.insert(schema.staffSessions).values({ id: sha256(token), staffId, expiresAt })
  await db.delete(schema.staffSessions).where(lt(schema.staffSessions.expiresAt, new Date()))
  ;(await cookies()).set(STAFF_COOKIE, token, { httpOnly: true, secure: SECURE, sameSite: 'lax', path: '/', expires: expiresAt })
}

export async function destroyStaffSession() {
  const jar = await cookies()
  const token = jar.get(STAFF_COOKIE)?.value
  if (token && token.length <= 100) await db.delete(schema.staffSessions).where(eq(schema.staffSessions.id, sha256(token)))
  jar.delete(STAFF_COOKIE)
}

/** Ends every session of a staff member, e.g. when they are deactivated or change their password. */
export async function endAllStaffSessions(staffId: string) {
  await db.delete(schema.staffSessions).where(eq(schema.staffSessions.staffId, staffId))
}

export type SessionStaff = Pick<StaffUser, 'id' | 'email' | 'name' | 'role' | 'mustChangePassword'>

export const getCurrentStaff = cache(async (): Promise<SessionStaff | null> => {
  const token = (await cookies()).get(STAFF_COOKIE)?.value
  if (!token || token.length > 100) return null
  const [row] = await db
    .select({
      id: schema.staffUsers.id,
      email: schema.staffUsers.email,
      name: schema.staffUsers.name,
      role: schema.staffUsers.role,
      mustChangePassword: schema.staffUsers.mustChangePassword,
    })
    .from(schema.staffSessions)
    .innerJoin(schema.staffUsers, eq(schema.staffUsers.id, schema.staffSessions.staffId))
    .where(and(eq(schema.staffSessions.id, sha256(token)), gt(schema.staffSessions.expiresAt, new Date()), eq(schema.staffUsers.active, true)))
    .limit(1)
  return row ?? null
})

/**
 * For staff pages: signed out → sign-in page; a one-time password not yet replaced → the password page; missing
 * permission → the queue (or 404 for the queue itself).
 */
export async function requireStaff(permission: Permission = 'queue.view', here = '/admin'): Promise<SessionStaff> {
  const me = await getCurrentStaff()
  if (!me) redirect(`/admin/login?next=${encodeURIComponent(here)}`)
  if (me.mustChangePassword && here !== '/admin/account') redirect('/admin/account')
  if (!can(me.role, permission)) redirect('/admin?denied=1')
  return me
}

export class NotAllowed extends Error {}

/** For server actions: throws unless signed in, password set, and holding `permission`. */
export async function authorize(permission: Permission): Promise<SessionStaff> {
  const me = await getCurrentStaff()
  if (!me || me.mustChangePassword || !can(me.role, permission)) throw new NotAllowed('Not allowed')
  return me
}
