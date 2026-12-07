import { describe, expect, it } from 'vitest'
import { explainMailError, mailFromProblem, resolveFrom } from './mail-transport'

describe('explainMailError', () => {
  it('gives a fix for each common cPanel failure', () => {
    expect(explainMailError({ code: 'EAUTH', message: 'Invalid login: 535' })).toContain('SMTP_PASS')
    expect(explainMailError({ code: 'ESOCKET', message: "Hostname/IP does not match certificate's altnames" })).toContain('SMTP_TLS_SERVERNAME')
    expect(explainMailError({ code: 'ETIMEDOUT', message: 'Connection timeout' })).toContain('SMTP_HOST=localhost')
    expect(explainMailError({ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' })).toContain('spelling')
    expect(explainMailError({ code: 'ESOCKET', message: 'connect ECONNREFUSED 127.0.0.1:465' })).toContain('SMTP_PORT')
    expect(explainMailError(new Error('boom'))).toBe('boom')
  })
})

describe('certificate hints', () => {
  it('names the exact certificate the server uses', () => {
    const msg = "Hostname/IP does not match certificate's altnames: Host: mail.eyemedia.ng. is not in the cert's altnames: DNS:das132.truehost.cloud"
    expect(explainMailError({ code: 'ESOCKET', message: msg })).toContain('SMTP_TLS_SERVERNAME=das132.truehost.cloud')
  })
})

describe('sender', () => {
  it('completes a name alone with SMTP_USER (cPanel strips <...> when saving)', () => {
    expect(resolveFrom('EyeReport', 'no-reply@eyemedia.ng')).toEqual({ name: 'EyeReport', address: 'no-reply@eyemedia.ng' })
    expect(mailFromProblem('EyeReport', 'no-reply@eyemedia.ng')).toBeNull()
  })
  it('accepts a full sender or a bare address', () => {
    expect(resolveFrom('EyeReport <no-reply@eyemedia.ng>', 'no-reply@eyemedia.ng')).toEqual({ name: 'EyeReport', address: 'no-reply@eyemedia.ng' })
    expect(resolveFrom('no-reply@eyemedia.ng', 'no-reply@eyemedia.ng')).toEqual({ name: '', address: 'no-reply@eyemedia.ng' })
    expect(resolveFrom('', 'no-reply@eyemedia.ng')).toEqual({ name: 'EyeReport', address: 'no-reply@eyemedia.ng' })
  })
  it('explains what cannot work', () => {
    expect(mailFromProblem('EyeReport', '')).toContain('SMTP_USER')
    expect(mailFromProblem('EyeReport <news@eyemedia.ng>', 'no-reply@eyemedia.ng')).toContain('same address')
  })
})
