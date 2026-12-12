'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { and, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { db, schema } from '@/db'
import { STAFF_ROLES } from '@/db/schema'
import { recordAudit } from '@/lib/audit'
import { hashPassword, passwordProblem, temporaryPassword, verifyPassword } from '@/lib/password'
import { RateLimiter } from '@/lib/rate-limit'
import { clientIp } from '@/lib/request'
import { TURNSTILE_MESSAGE, verifyTurnstile } from '@/lib/turnstile'
import { authorize, createStaffSession, destroyStaffSession, endAllStaffSessions, getCurrentStaff } from '@/lib/staff-auth'

const MIN15 = 15 * 60_000
const loginsPerIp = new RateLimiter(20, MIN15)
const loginsPerEmail = new RateLimiter(6, MIN15)

/** Only back into the staff area, never off-site. */
function safeAdminNext(next: unknown): string {
  return typeof next === 'string' && /^\/admin(\/[\w\-/.?=&%]*)?$/.test(next) && !next.startsWith('/admin/login') ? next : '/admin'
}

export type LoginState = { error?: string; email?: string }

export async function staffLogin(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase().slice(0, 254)
  const password = String(formData.get('password') ?? '').slice(0, 200)
  const next = safeAdminNext(formData.get('next'))
  if (!email || !password) return { error: 'Enter your email and password.', email }
  const human = await verifyTurnstile(formData, 'staff-login')
  if (human === 'missing' || human === 'failed') return { error: TURNSTILE_MESSAGE[human], email }
  const ip = await clientIp()
  if (!loginsPerIp.hit(ip) || !loginsPerEmail.hit(email)) return { error: 'Too many attempts. Wait 15 minutes and try again.', email }

  const [user] = await db.select().from(schema.staffUsers).where(eq(schema.staffUsers.email, email)).limit(1)
  const ok = await verifyPassword(user?.passwordHash ?? null, password)
  if (!user || !ok || !user.active) return { error: 'That email and password do not match an active staff account.', email }

  loginsPerEmail.reset(email)
  await createStaffSession(user.id)
  await db.update(schema.staffUsers).set({ lastLoginAt: new Date() }).where(eq(schema.staffUsers.id, user.id))
  await recordAudit(user, 'auth.login', { type: 'auth', id: user.id, label: user.email })
  redirect(user.mustChangePassword ? '/admin/account' : next)
}

export async function staffLogout() {
  const me = await getCurrentStaff()
  await destroyStaffSession()
  if (me) await recordAudit(me, 'auth.logout', { type: 'auth', id: me.id, label: me.email })
  redirect('/admin/login')
}

export type PasswordState = { error?: string; done?: boolean }

export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const me = await getCurrentStaff()
  if (!me) redirect('/admin/login')
  const current = String(formData.get('current') ?? '').slice(0, 200)
  const next = String(formData.get('password') ?? '')
  const confirm = String(formData.get('confirm') ?? '')
  const [user] = await db.select().from(schema.staffUsers).where(eq(schema.staffUsers.id, me.id)).limit(1)
  if (!loginsPerEmail.hit(me.email)) return { error: 'Too many attempts. Wait 15 minutes and try again.' }
  if (!(await verifyPassword(user?.passwordHash ?? null, current))) return { error: 'Your current password is not right.' }
  const problem = passwordProblem(next, me.email)
  if (problem) return { error: problem }
  if (next !== confirm) return { error: 'The two new passwords are not the same.' }
  if (next === current) return { error: 'Choose a password different from the current one.' }

  await db
    .update(schema.staffUsers)
    .set({ passwordHash: await hashPassword(next), mustChangePassword: false, updatedAt: new Date() })
    .where(eq(schema.staffUsers.id, me.id))
  // Sign out everywhere else, then start a fresh session here.
  await endAllStaffSessions(me.id)
  await createStaffSession(me.id)
  await recordAudit(me, 'auth.password_changed', { type: 'auth', id: me.id, label: me.email })
  return { done: true }
}

/* ------------------------------ staff accounts (admin) ------------------------------ */

const newStaffSchema = z.object({
  name: z.string().trim().min(2, 'Enter their name.').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
  role: z.enum(STAFF_ROLES, { message: 'Choose a role.' }),
})

export type StaffFormState = { error?: string; created?: { email: string; password: string }; values?: Record<string, string> }

export async function createStaff(_prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const me = await authorize('users.manage')
  const values = { name: String(formData.get('name') ?? ''), email: String(formData.get('email') ?? ''), role: String(formData.get('role') ?? '') }
  const parsed = newStaffSchema.safeParse(values)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Check the form.', values }
  const [exists] = await db.select({ id: schema.staffUsers.id }).from(schema.staffUsers).where(eq(schema.staffUsers.email, parsed.data.email)).limit(1)
  if (exists) return { error: 'There is already a staff account with that email.', values }
  const password = temporaryPassword()
  const [row] = await db
    .insert(schema.staffUsers)
    .values({ ...parsed.data, passwordHash: await hashPassword(password), mustChangePassword: true })
    .$returningId()
  await recordAudit(me, 'user.created', { type: 'staff', id: row?.id, label: parsed.data.email }, `Role: ${parsed.data.role}`)
  revalidatePath('/admin/users')
  return { created: { email: parsed.data.email, password } }
}

/** One form for the per-person buttons: deactivate, reactivate, reset password, change role. */
export async function updateStaff(_prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const me = await authorize('users.manage')
  const id = String(formData.get('id') ?? '')
  const op = String(formData.get('op') ?? '')
  const [user] = await db.select().from(schema.staffUsers).where(eq(schema.staffUsers.id, id)).limit(1)
  if (!user) return { error: 'That account no longer exists.' }
  if (user.id === me.id && op !== 'reset') return { error: 'You cannot change your own access. Ask another administrator.' }

  // Never leave EyeReport without an active administrator.
  const lastAdmin = async () => {
    const others = await db
      .select({ id: schema.staffUsers.id })
      .from(schema.staffUsers)
      .where(and(eq(schema.staffUsers.role, 'admin'), eq(schema.staffUsers.active, true), ne(schema.staffUsers.id, user.id)))
      .limit(1)
    return user.role === 'admin' && others.length === 0
  }

  if (op === 'deactivate') {
    if (await lastAdmin()) return { error: 'This is the last active administrator.' }
    await db.update(schema.staffUsers).set({ active: false, updatedAt: new Date() }).where(eq(schema.staffUsers.id, id))
    await endAllStaffSessions(id)
    await recordAudit(me, 'user.deactivated', { type: 'staff', id, label: user.email })
  } else if (op === 'reactivate') {
    await db.update(schema.staffUsers).set({ active: true, updatedAt: new Date() }).where(eq(schema.staffUsers.id, id))
    await recordAudit(me, 'user.reactivated', { type: 'staff', id, label: user.email })
  } else if (op === 'reset') {
    const password = temporaryPassword()
    await db
      .update(schema.staffUsers)
      .set({ passwordHash: await hashPassword(password), mustChangePassword: true, updatedAt: new Date() })
      .where(eq(schema.staffUsers.id, id))
    await endAllStaffSessions(id)
    await recordAudit(me, 'user.password_reset', { type: 'staff', id, label: user.email })
    revalidatePath('/admin/users')
    if (user.id === me.id) redirect('/admin/login')
    return { created: { email: user.email, password } }
  } else if (op === 'role') {
    const role = z.enum(STAFF_ROLES).safeParse(formData.get('role'))
    if (!role.success) return { error: 'Choose a role.' }
    if (role.data !== 'admin' && (await lastAdmin())) return { error: 'This is the last active administrator.' }
    await db.update(schema.staffUsers).set({ role: role.data, updatedAt: new Date() }).where(eq(schema.staffUsers.id, id))
    await recordAudit(me, 'user.role_changed', { type: 'staff', id, label: user.email }, `${user.role} → ${role.data}`)
  } else {
    return { error: 'Unknown action.' }
  }
  revalidatePath('/admin/users')
  return {}
}
