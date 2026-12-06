import { hash, verify } from '@node-rs/argon2'
import { randomCode } from './ids'

// argon2id with OWASP's baseline parameters, as Eye TV.
const ARGON_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const

import { MIN_PASSWORD } from './password-rules'
export { MIN_PASSWORD }

export function hashPassword(password: string) {
  return hash(password, ARGON_OPTS)
}

// A hash of nothing, so a sign-in with an unknown email takes as long as one with a known email.
let dummy: Promise<string> | null = null
export async function verifyPassword(passwordHash: string | null, password: string): Promise<boolean> {
  if (!passwordHash) {
    dummy ??= hashPassword('timing-equaliser-not-a-real-password')
    await verify(await dummy, password).catch(() => false)
    return false
  }
  return verify(passwordHash, password).catch(() => false)
}

/** A one-time password an admin passes on, e.g. 7K4P-2QXM-9TRB-H3ND: easy to read out, 80 bits. */
export function temporaryPassword() {
  return [randomCode(4), randomCode(4), randomCode(4), randomCode(4)].join('-')
}

/** Rules for a password a person chooses. Returns a problem, or null. */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`
  if (password.length > 200) return 'Use at most 200 characters.'
  const local = (email.split('@')[0] ?? '').toLowerCase()
  if (local.length >= 3 && password.toLowerCase().includes(local)) return 'Do not use your email address in the password.'
  if (/^(.)\1+$/.test(password)) return 'Choose a password that is not one character repeated.'
  return null
}
