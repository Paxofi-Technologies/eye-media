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
  const user = 'no-reply@eyemedia.ng'
  it('completes a name alone with SMTP_USER (cPanel strips <...> when saving)', () => {
    expect(resolveFrom({ MAIL_FROM: 'EyeReport', SMTP_USER: user })).toEqual({ name: 'EyeReport', address: user })
    expect(mailFromProblem({ MAIL_FROM: 'EyeReport', SMTP_USER: user })).toBeNull()
  })
  it('accepts a full sender or a bare address', () => {
    expect(resolveFrom({ MAIL_FROM: `EyeReport <${user}>`, SMTP_USER: user })).toEqual({ name: 'EyeReport', address: user })
    expect(resolveFrom({ MAIL_FROM: user, SMTP_USER: user })).toEqual({ name: '', address: user })
    expect(resolveFrom({ MAIL_FROM: '', SMTP_USER: user })).toEqual({ name: 'EyeReport', address: user })
  })
  it('uses MAIL_FROM_ADDRESS with an email service whose login is not an address', () => {
    const service = { MAIL_FROM: 'EyeReport', SMTP_USER: '8a1b2c001@smtp-brevo.com', MAIL_FROM_ADDRESS: user }
    expect(resolveFrom(service)).toEqual({ name: 'EyeReport', address: user })
    expect(mailFromProblem(service)).toBeNull()
    expect(mailFromProblem({ MAIL_FROM: 'EyeReport', SMTP_USER: 'resend' })).toContain('MAIL_FROM_ADDRESS')
    expect(mailFromProblem({ ...service, MAIL_FROM_ADDRESS: 'not an address' })).toContain('must be an email')
  })
  it('explains what cannot work', () => {
    expect(mailFromProblem({ MAIL_FROM: 'EyeReport', SMTP_USER: '' })).toContain('SMTP_USER')
    expect(mailFromProblem({ MAIL_FROM: 'EyeReport <news@eyemedia.ng>', SMTP_USER: user })).toContain('same address')
  })
})
