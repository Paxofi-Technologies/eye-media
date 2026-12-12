'use server'

import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { eq, or } from 'drizzle-orm'
import { db, schema } from '@/db'
import { clientIp, hashIp } from '@/lib/request'
import {
  countAttempt,
  createCitizenSession,
  currentChallenge,
  destroyCitizenSession,
  finishChallenge,
  renewChallenge,
  startChallenge,
} from '@/lib/citizen-auth'
import { alreadyRegisteredMail, codeMail } from '@/lib/citizen-mail'
import { joinSchema, loginPhoneSchema, safeReportNext, TERMS_VERSION } from '@/lib/citizen-validation'
import { sendMail, type Mail } from '@/lib/mail'
import { explainMailError } from '@/lib/mail-transport'
import { checkCode, cleanCode, triesLeft } from '@/lib/otp'
import { RateLimiter } from '@/lib/rate-limit'
import { TURNSTILE_MESSAGE, verifyTurnstile } from '@/lib/turnstile'

const HOUR = 60 * 60_000
// Each limit protects someone: the visitor's own address, the inbox being written to, the phone number, and the
// site as a whole (a ceiling on emails sent, so the mailbox is never blocked for spam).
const sendsPerIp = new RateLimiter(10, HOUR)
const sendsPerEmail = new RateLimiter(4, HOUR)
const sendsPerPhone = new RateLimiter(5, HOUR)
const sendsOverall = new RateLimiter(600, HOUR)
const triesPerIp = new RateLimiter(30, 15 * 60_000)

const TOO_MANY = 'Too many attempts from this connection. Please wait an hour and try again.'
const MAIL_FAILED = 'We could not send the email just now. Please try again in a few minutes.'

async function deliver(mail: Mail): Promise<boolean> {
  try {
    await sendMail(mail)
    return true
  } catch (e) {
    console.error('[eyereport] email not sent: ' + explainMailError(e))
    return false
  }
}

/* ------------------------------ join ------------------------------ */

export type JoinState = {
  error: string | null
  fields: Partial<Record<'name' | 'phone' | 'email' | 'terms', string>>
  values: { name: string; phone: string; email: string }
}

const str = (v: FormDataEntryValue | null, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

export async function join(_prev: JoinState, form: FormData): Promise<JoinState> {
  const values = { name: str(form.get('name'), 120), phone: str(form.get('phone'), 30), email: str(form.get('email'), 254) }
  const parsed = joinSchema.safeParse({ ...values, terms: form.get('terms') })
  if (!parsed.success) {
    const fields: JoinState['fields'] = {}
    for (const i of parsed.error.issues) fields[i.path[0] as keyof JoinState['fields']] ??= i.message
    return { error: 'Please check the highlighted fields.', fields, values }
  }
  const { name, phone, email } = parsed.data
  // The bot check comes before the limits, so a bot cannot use up a real person's allowance (D45).
  const human = await verifyTurnstile(form, 'join')
  if (human === 'missing' || human === 'failed') return { error: TURNSTILE_MESSAGE[human], fields: {}, values }
  const ip = hashIp(await clientIp())
  if (!sendsPerIp.hit(ip) || !sendsPerEmail.hit(email) || !sendsPerPhone.hit(phone) || !sendsOverall.hit('all')) {
    return { error: TOO_MANY, fields: {}, values }
  }

  const found = await db
    .select()
    .from(schema.citizens)
    .where(or(eq(schema.citizens.email, email), eq(schema.citizens.phone, phone)))
  const byEmail = found.find((c) => c.email === email)
  const byPhone = found.find((c) => c.phone === phone)

  let mail: Mail
  if (byEmail?.emailVerifiedAt || byPhone?.emailVerifiedAt) {
    // Already registered: no new account. The visitor sees the same next step, so the form does not reveal it.
    await startChallenge(null)
    mail = alreadyRegisteredMail(email, !!byEmail && byEmail.id === byPhone?.id)
  } else {
    // Unconfirmed accounts prove nothing yet, so a new sign-up with the same email or phone replaces them.
    if (byPhone && byPhone.id !== byEmail?.id) await db.delete(schema.citizens).where(eq(schema.citizens.id, byPhone.id))
    const at = new Date()
    let citizenId: string
    if (byEmail) {
      citizenId = byEmail.id
      await db
        .update(schema.citizens)
        .set({ name, phone, termsVersion: TERMS_VERSION, termsAcceptedAt: at, updatedAt: at })
        .where(eq(schema.citizens.id, citizenId))
    } else {
      citizenId = randomUUID()
      await db.insert(schema.citizens).values({ id: citizenId, name, phone, email, termsVersion: TERMS_VERSION, termsAcceptedAt: at })
    }
    const code = await startChallenge(citizenId)
    mail = codeMail(email, name, code!, 'join')
  }
  if (!(await deliver(mail))) return { error: MAIL_FAILED, fields: {}, values }
  redirect('/verify?via=join')
}

/* ------------------------------ sign in ------------------------------ */

export type LoginState = { error: string | null; phone: string }

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const phoneInput = str(form.get('phone'), 30)
  const parsed = loginPhoneSchema.safeParse({ phone: phoneInput })
  if (!parsed.success) return { error: parsed.error.issues[0]!.message, phone: phoneInput }
  const { phone } = parsed.data
  const human = await verifyTurnstile(form, 'login')
  if (human === 'missing' || human === 'failed') return { error: TURNSTILE_MESSAGE[human], phone: phoneInput }
  const ip = hashIp(await clientIp())
  if (!sendsPerIp.hit(ip) || !sendsPerPhone.hit(phone) || !sendsOverall.hit('all')) return { error: TOO_MANY, phone: phoneInput }

  const [citizen] = await db.select().from(schema.citizens).where(eq(schema.citizens.phone, phone)).limit(1)
  const usable = citizen?.active ? citizen : null
  const code = await startChallenge(usable?.id ?? null)
  if (usable && code && !(await deliver(codeMail(usable.email, usable.name, code, usable.emailVerifiedAt ? 'login' : 'join')))) {
    return { error: MAIL_FAILED, phone: phoneInput }
  }
  const next = safeReportNext(form.get('next'))
  redirect(`/verify?via=login${next !== '/dashboard' ? `&next=${encodeURIComponent(next)}` : ''}`)
}

/* ------------------------------ code ------------------------------ */

export type VerifyState = { error: string | null; notice: string | null; expired: boolean }

export async function verify(_prev: VerifyState, form: FormData): Promise<VerifyState> {
  if (!triesPerIp.hit(hashIp(await clientIp()))) return { error: TOO_MANY, notice: null, expired: false }
  const row = await currentChallenge()
  if (!row) return { error: 'This code has expired. Start again to get a new one.', notice: null, expired: true }

  const attempts = await countAttempt(row)
  const result = checkCode({ ...row, attempts }, cleanCode(form.get('code')))
  if (result === 'expired') return { error: 'This code has expired. Ask for a new one below.', notice: null, expired: false }
  if (result === 'locked' || (result === 'wrong' && triesLeft(attempts) === 0)) {
    return { error: 'Too many wrong codes. Ask for a new code below.', notice: null, expired: false }
  }
  if (result === 'wrong') {
    const left = triesLeft(attempts)
    return { error: `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`, notice: null, expired: false }
  }

  const citizenId = row.citizenId!
  await finishChallenge(row)
  const at = new Date()
  const [c] = await db.select({ verified: schema.citizens.emailVerifiedAt }).from(schema.citizens).where(eq(schema.citizens.id, citizenId))
  await db
    .update(schema.citizens)
    .set({ lastLoginAt: at, ...(c?.verified ? {} : { emailVerifiedAt: at }) })
    .where(eq(schema.citizens.id, citizenId))
  await createCitizenSession(citizenId)
  redirect(safeReportNext(form.get('next')))
}

export async function resend(_prev: VerifyState): Promise<VerifyState> {
  const ip = hashIp(await clientIp())
  if (!sendsPerIp.hit(ip) || !sendsOverall.hit('all')) return { error: TOO_MANY, notice: null, expired: false }
  const row = await currentChallenge()
  if (!row || row.expiresAt.getTime() < Date.now() - 60 * 60_000) {
    return { error: 'This request has ended. Start again to get a new code.', notice: null, expired: true }
  }
  const renewed = await renewChallenge(row)
  if (!renewed) return { error: 'You have asked for the most codes allowed. Start again in a few minutes.', notice: null, expired: true }
  if (renewed.code && row.citizenId) {
    const [c] = await db.select().from(schema.citizens).where(eq(schema.citizens.id, row.citizenId))
    if (c && !(await deliver(codeMail(c.email, c.name, renewed.code, c.emailVerifiedAt ? 'login' : 'join')))) {
      return { error: MAIL_FAILED, notice: null, expired: false }
    }
  }
  return { error: null, notice: 'We have sent a new code. Codes sent earlier no longer work.', expired: false }
}

export async function logout() {
  await destroyCitizenSession()
  redirect('/')
}
