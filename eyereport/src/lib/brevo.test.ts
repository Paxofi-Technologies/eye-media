import { describe, expect, it } from 'vitest'
import { BREVO_ENDPOINT, BrevoError, brevoKeyProblem, explainBrevoError, mailMethod, sendViaBrevo } from './brevo'
import { explainMailError } from './mail-transport'

const mail = { from: { name: 'EyeReport', address: 'no-reply@eyemedia.ng' }, to: 'someone@gmail.com', subject: 'Code', text: '123456', html: '<p>123456</p>' }

describe('Brevo web API', () => {
  it('posts the email with the key in the api-key header', async () => {
    let seen: { url: string; init: RequestInit } | null = null
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return new Response('{"messageId":"x"}', { status: 201 })
    }) as unknown as typeof fetch
    await sendViaBrevo(' xkeysib-k ', mail, fake)
    expect(seen!.url).toBe(BREVO_ENDPOINT)
    expect((seen!.init.headers as Record<string, string>)['api-key']).toBe('xkeysib-k')
    expect(JSON.parse(seen!.init.body as string)).toEqual({
      sender: { name: 'EyeReport', email: 'no-reply@eyemedia.ng' },
      to: [{ email: 'someone@gmail.com' }],
      subject: 'Code',
      textContent: '123456',
      htmlContent: '<p>123456</p>',
    })
  })
  it("explains Brevo's refusals without showing the key", async () => {
    const answer = (status: number, body: object) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
    const err = await sendViaBrevo('xkeysib-secret', mail, answer(401, { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 102.0.0.1' })).catch((e) => e)
    expect(err).toBeInstanceOf(BrevoError)
    expect(explainBrevoError(err)).toContain('Authorised IPs')
    expect(explainMailError(err)).toContain('Authorised IPs')
    expect(explainBrevoError(err)).not.toContain('xkeysib-secret')
    const bad = await sendViaBrevo('k', mail, answer(401, { code: 'unauthorized', message: 'Key not found' })).catch((e) => e)
    expect(explainBrevoError(bad)).toContain('xkeysib-')
    const sender = await sendViaBrevo('k', mail, answer(400, { code: 'invalid_parameter', message: 'sender is not valid' })).catch((e) => e)
    expect(explainBrevoError(sender)).toContain('MAIL_FROM_ADDRESS')
  })
  it('spots an SMTP key used as the API key', () => {
    expect(brevoKeyProblem('xsmtpsib-abc')).toContain('API key')
    expect(brevoKeyProblem('xkeysib-abc')).toBeNull()
  })
  it('chooses the method: MAIL_METHOD first, then whichever is set up', () => {
    const both = { BREVO_API_KEY: 'xkeysib-k', SMTP_HOST: 'localhost' }
    expect(mailMethod(both)).toBe('api')
    expect(mailMethod({ ...both, MAIL_METHOD: ' SMTP ' })).toBe('smtp')
    expect(mailMethod({ ...both, MAIL_METHOD: 'api' })).toBe('api')
    expect(mailMethod({ SMTP_HOST: 'localhost' })).toBe('smtp')
    expect(mailMethod({ ...both, MAIL_METHOD: 'brevo' })).toBe('invalid')
    expect(mailMethod({})).toBeNull()
  })
})
