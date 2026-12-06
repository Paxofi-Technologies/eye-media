import nodemailer, { type Transporter } from 'nodemailer'

/**
 * SMTP settings, shared by the app and the `eyereport:mail-test` script (so no `server-only` here).
 *
 * SMTP_TLS_SERVERNAME: the name to check the mail server's certificate against when SMTP_HOST is not that name, e.g.
 * SMTP_HOST=localhost with SMTP_TLS_SERVERNAME=mail.eyemedia.ng. On cPanel this avoids hosts that block outgoing SMTP
 * and a mail.* record that goes through Cloudflare, while still checking the certificate.
 */
export function createSmtpTransport(env: NodeJS.ProcessEnv = process.env): Transporter {
  const port = Number(env.SMTP_PORT || 465)
  const servername = env.SMTP_TLS_SERVERNAME?.trim()
  return nodemailer.createTransport({
    host: env.SMTP_HOST!.trim(),
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER.trim(), pass: env.SMTP_PASS ?? '' } : undefined,
    tls: servername ? { servername } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
}

/** A plain explanation of a failed send, for logs and the mail test. Never includes the password. */
export function explainMailError(err: unknown): string {
  const e = (err ?? {}) as { code?: string; message?: string; responseCode?: number }
  const msg = e.message ?? String(err)
  const code = e.code ?? ''
  const has = (c: string) => code === c || msg.includes(c)
  let hint = ''
  if (code === 'EAUTH' || e.responseCode === 535) hint = 'The mailbox refused the user name or password: check SMTP_USER (the full address) and SMTP_PASS.'
  else if (/altnames|certificate|self[- ]signed|CERT_/i.test(msg + code))
    hint = "The mail server's certificate does not match SMTP_HOST. Set SMTP_TLS_SERVERNAME to the name on the certificate (e.g. mail.eyemedia.ng), or use that name as SMTP_HOST."
  else if (has('ENOTFOUND') || code === 'EDNS') hint = 'SMTP_HOST does not exist: check the spelling.'
  else if (has('ECONNREFUSED')) hint = 'Nothing answered on that host and port: check SMTP_PORT (465 or 587).'
  else if (has('ETIMEDOUT') || code === 'ECONNECTION' || code === 'ESOCKET')
    hint = 'Could not reach the mail server. On cPanel, outgoing SMTP is often blocked, or mail.* goes through Cloudflare: use SMTP_HOST=localhost and SMTP_TLS_SERVERNAME=mail.eyemedia.ng.'
  else if (e.responseCode && e.responseCode >= 500) hint = 'The mail server refused the message: check MAIL_FROM uses the same address as SMTP_USER.'
  return `${code ? `[${code}] ` : ''}${msg}${hint ? `\n  → ${hint}` : ''}`
}
