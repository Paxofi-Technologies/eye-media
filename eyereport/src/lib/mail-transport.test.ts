import { describe, expect, it } from 'vitest'
import { explainMailError, mailFromProblem } from './mail-transport'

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

describe('mailFromProblem', () => {
  it('accepts a name with the mailbox address, or the bare address', () => {
    expect(mailFromProblem('EyeReport <no-reply@eyemedia.ng>', 'no-reply@eyemedia.ng')).toBeNull()
    expect(mailFromProblem('no-reply@eyemedia.ng', 'no-reply@eyemedia.ng')).toBeNull()
  })
  it('explains a name without an address, a missing value and a different address', () => {
    expect(mailFromProblem('EyeReport', 'no-reply@eyemedia.ng')).toContain('EyeReport <no-reply@eyemedia.ng>')
    expect(mailFromProblem('', 'no-reply@eyemedia.ng')).toContain('not set')
    expect(mailFromProblem('EyeReport <news@eyemedia.ng>', 'no-reply@eyemedia.ng')).toContain('same address')
  })
})
