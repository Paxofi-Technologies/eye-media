/**
 * Sends email through Brevo's web API (HTTPS, port 443) instead of SMTP. For hosts that block every outgoing SMTP
 * port, as Truehost's shared hosting does. Set BREVO_API_KEY (Brevo → SMTP & API → API Keys); the sender comes from
 * MAIL_FROM and MAIL_FROM_ADDRESS. Shared by the app and the mail test, so no `server-only` here.
 */
export const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email'

export type BrevoMail = { from: { name: string; address: string }; to: string; subject: string; text: string; html?: string }

export class BrevoError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`Brevo answered ${status}: ${detail}`)
  }
}

/** Explains a key that cannot work, without showing it. Returns a problem, or null. */
export function brevoKeyProblem(key: string | undefined): string | null {
  const k = key?.trim() ?? ''
  if (!k) return null
  if (k.startsWith('xsmtpsib-')) return 'This is an SMTP key. Create an API key instead: Brevo → SMTP & API → API Keys → Generate a new API key (it starts with xkeysib-).'
  if (/\s/.test(k)) return 'Has a space or line break: copy the key again.'
  return null
}

export async function sendViaBrevo(key: string, mail: BrevoMail, fetchImpl: typeof fetch = fetch): Promise<void> {
  const res = await fetchImpl(BREVO_ENDPOINT, {
    method: 'POST',
    headers: { 'api-key': key.trim(), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: mail.from.name || 'EyeReport', email: mail.from.address },
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
      ...(mail.html ? { htmlContent: mail.html } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  })
  if (res.ok) return
  let detail = res.statusText
  try {
    const body = (await res.json()) as { message?: string; code?: string }
    detail = [body.code, body.message].filter(Boolean).join(': ') || detail
  } catch {
    /* not JSON */
  }
  throw new BrevoError(res.status, detail)
}

/** A plain explanation of a failed Brevo send, for logs and the mail test. Never includes the key. */
export function explainBrevoError(err: unknown): string {
  if (!(err instanceof BrevoError)) {
    const e = err as { name?: string; message?: string; cause?: { code?: string } }
    if (e?.name === 'TimeoutError') return 'Brevo did not answer within 15 seconds. Try again; if it keeps happening, ask the host whether outgoing HTTPS is allowed.'
    return `Could not reach Brevo (${e?.cause?.code ?? e?.message ?? String(err)}). Ask the host whether outgoing HTTPS to api.brevo.com is allowed.`
  }
  const d = err.detail
  let hint = ''
  if (/unrecogni[sz]ed IP|authorised IP|authorized IP/i.test(d))
    hint = 'Brevo blocks API calls from new IP addresses. In Brevo → Security → Authorised IPs, add the IP shown above, or turn the blocking off.'
  else if (err.status === 401) hint = 'Brevo refused the key: check BREVO_API_KEY is an API key (starts with xkeysib-), not the SMTP key.'
  else if (/sender/i.test(d)) hint = 'Brevo does not accept that sender: MAIL_FROM_ADDRESS must be on the authenticated domain (Brevo → Senders, Domains & Dedicated IPs).'
  else if (err.status === 403 || /not.*activated|suspended/i.test(d)) hint = 'The Brevo account cannot send yet: check Brevo for an activation request or email.'
  else if (err.status === 402) hint = 'Out of Brevo credits for today, or the plan does not allow this.'
  return `${err.message}${hint ? `\n  → ${hint}` : ''}`
}
