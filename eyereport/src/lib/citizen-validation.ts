import { z } from 'zod'
import { normalizePhone } from './phone'

/** Version of the EyeReport terms a citizen accepts when joining; bump it when the lawyer-approved text changes. */
export const TERMS_VERSION = '2026-12-draft'

const phone = z
  .string()
  .transform((v, ctx) => {
    const p = normalizePhone(v)
    if (!p) {
      ctx.addIssue({ code: 'custom', message: 'Enter a mobile number, e.g. 0803 123 4567.' })
      return z.NEVER
    }
    return p
  })

export const joinSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Enter your full name.')
    .max(120, 'Use 120 characters or fewer.')
    .regex(/^[^<>{}\\\d]+$/, 'Use letters only.'),
  phone,
  email: z
    .string()
    .trim()
    .max(254, 'Use 254 characters or fewer.')
    .pipe(z.email('Enter a valid email address, e.g. name@example.com.'))
    .transform((v) => v.toLowerCase()),
  terms: z.literal('on', { error: 'You must agree to the terms to create an account.' }),
})

export const loginPhoneSchema = z.object({ phone })

/** Where a citizen goes after signing in: a path on this site like /dashboard. Blocks open redirects. */
export function safeReportNext(value: unknown): string {
  const next = typeof value === 'string' ? value : ''
  return /^\/[A-Za-z0-9/_?=&.-]*$/.test(next) && !next.includes('//') && !next.startsWith('/admin') && !next.startsWith('/api') ? next : '/dashboard'
}
