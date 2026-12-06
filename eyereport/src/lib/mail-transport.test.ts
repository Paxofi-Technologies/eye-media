import { describe, expect, it } from 'vitest'
import { explainMailError } from './mail-transport'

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
