/**
 * One-time codes for EyeReport sign-in (decision D25). Pure logic, no I/O.
 *
 * A code is 6 digits, works for 10 minutes, allows 5 tries and can be re-sent twice. It is tied to a random token
 * kept in the visitor's cookie, so a code read over someone's shoulder is useless in another browser.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

export const CODE_LENGTH = 6
export const CODE_TTL_MS = 10 * 60_000
export const MAX_ATTEMPTS = 5
export const MAX_SENDS = 3

export const newCode = () => String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0')

/** The code is stored hashed together with its challenge, so the same code in two challenges hashes differently. */
export const hashCode = (challengeId: string, code: string) => createHash('sha256').update(`${challengeId}:${code}`).digest('hex')

/** Spaces, dashes and full-width digits typed or pasted by the user are tolerated. */
export function cleanCode(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const digits = input.normalize('NFKC').replace(/[\s-]/g, '')
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(digits) ? digits : null
}

export type Challenge = { id: string; citizenId: string | null; codeHash: string; attempts: number; expiresAt: Date }
export type CheckResult = 'ok' | 'wrong' | 'expired' | 'locked'

/** Decides a try. The caller counts the try (attempts + 1) before calling, whatever the result. */
export function checkCode(c: Challenge, code: string | null, now = new Date()): CheckResult {
  if (c.expiresAt.getTime() <= now.getTime()) return 'expired'
  if (c.attempts > MAX_ATTEMPTS) return 'locked'
  if (!code || !c.citizenId) return 'wrong'
  const a = Buffer.from(hashCode(c.id, code), 'hex')
  const b = Buffer.from(c.codeHash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b) ? 'ok' : 'wrong'
}

export const triesLeft = (attempts: number) => Math.max(0, MAX_ATTEMPTS - attempts)
