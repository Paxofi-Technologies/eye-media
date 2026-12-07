import nodemailer, { type Transporter } from 'nodemailer'
import { BrevoError, explainBrevoError } from './brevo'

/**
 * SMTP settings, shared by the app and the `eyereport:mail-test` script (so no `server-only` here).
 *
 * SMTP_TLS_SERVERNAME: the name to check the mail server's certificate against when SMTP_HOST is not that name, e.g.
 * SMTP_HOST=localhost with SMTP_TLS_SERVERNAME set to the hosting server's name (cPanel → Connect Devices). On cPanel this avoids hosts that block outgoing SMTP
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
  const e = (err ?? {}) as { code?: string; message?: string; responseCode?: number; name?: string }
  if (err instanceof BrevoError || e.name === 'TimeoutError' || e.message === 'fetch failed') return explainBrevoError(err)
  const msg = e.message ?? String(err)
  const code = e.code ?? ''
  const has = (c: string) => code === c || msg.includes(c)
  let hint = ''
  if (code === 'EAUTH' || e.responseCode === 535) hint = 'The mailbox refused the user name or password: check SMTP_USER (the full address) and SMTP_PASS.'
  else if (/altnames|certificate|self[- ]signed|CERT_/i.test(msg + code)) {
    // Node names the certificate's own names ("cert's altnames: DNS:das132.example.cloud"): suggest the first exactly.
    const certName = /DNS:([A-Za-z0-9.*-]+)/.exec(msg)?.[1]?.replace(/^\*\./, '')
    hint = certName
      ? `The mail server's certificate is for ${certName}. Set SMTP_TLS_SERVERNAME=${certName} (keep SMTP_HOST=localhost), Save, and run the mail test again.`
      : "The mail server's certificate does not match. Set SMTP_TLS_SERVERNAME to the server name shown in cPanel → Email Accounts → Connect Devices (Outgoing Server)."
  }
  else if (has('ENOTFOUND') || code === 'EDNS') hint = 'SMTP_HOST does not exist: check the spelling.'
  else if (has('ECONNREFUSED')) hint = 'Nothing answered on that host and port: check SMTP_PORT (465 or 587).'
  else if (has('ETIMEDOUT') || code === 'ECONNECTION' || code === 'ESOCKET')
    hint = 'Could not reach the mail server. On cPanel, outgoing SMTP is often blocked, or mail.* goes through Cloudflare: use SMTP_HOST=localhost and SMTP_TLS_SERVERNAME set to the Outgoing Server from cPanel → Email Accounts → Connect Devices.'
  else if (e.responseCode && e.responseCode >= 500) hint = 'The mail server refused the message: check MAIL_FROM uses the same address as SMTP_USER.'
  return `${code ? `[${code}] ` : ''}${msg}${hint ? `\n  → ${hint}` : ''}`
}

const EMAIL = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/

type MailEnv = { MAIL_FROM?: string; MAIL_FROM_ADDRESS?: string; SMTP_USER?: string; [key: string]: string | undefined }

/**
 * The sender, from:
 * - MAIL_FROM: the sender name (e.g. EyeReport). A full `EyeReport <no-reply@eyemedia.ng>` or a bare address also
 *   work, but cPanel's environment screen deletes anything between < and > when saving.
 * - MAIL_FROM_ADDRESS: the sender address, needed with an email service (Brevo, Resend, …) whose SMTP_USER is a
 *   login rather than an address. Without it, a cPanel mailbox's SMTP_USER is the address.
 */
export function resolveFrom(env: MailEnv): { name: string; address: string } | null {
  const f = env.MAIL_FROM?.trim() ?? ''
  const u = env.SMTP_USER?.trim() ?? ''
  const a = env.MAIL_FROM_ADDRESS?.trim() ?? ''
  const full = /^(.*?)\s*<([^<>\s]+)>$/.exec(f)
  const name = (full ? full[1]! : EMAIL.test(f) ? '' : f).replace(/[<>"]/g, '').trim()
  if (EMAIL.test(a)) return { name: name || 'EyeReport', address: a }
  if (full && EMAIL.test(full[2]!)) return { name, address: full[2]! }
  if (EMAIL.test(f)) return { name: '', address: f }
  // Brevo's SMTP login looks like an address but cannot be a sender.
  if (EMAIL.test(u) && !/@smtp-brevo\.com$/i.test(u)) return { name: name || 'EyeReport', address: u }
  return null
}

/** Explains a sender that cannot work. Returns a problem, or null. */
export function mailFromProblem(env: MailEnv): string | null {
  if (env.MAIL_FROM_ADDRESS?.trim() && !EMAIL.test(env.MAIL_FROM_ADDRESS.trim())) return 'MAIL_FROM_ADDRESS must be an email address, e.g. no-reply@eyemedia.ng'
  const resolved = resolveFrom(env)
  if (!resolved)
    return 'No sender address. With a cPanel mailbox, set SMTP_USER to its address (e.g. no-reply@eyemedia.ng). With an email service, set MAIL_FROM_ADDRESS=no-reply@eyemedia.ng.'
  const u = env.SMTP_USER?.trim() ?? ''
  // A cPanel mailbox only sends as itself; an email service's login is not an address, so there is nothing to match.
  if (EMAIL.test(u) && !env.MAIL_FROM_ADDRESS?.trim() && resolved.address.toLowerCase() !== u.toLowerCase())
    return 'MAIL_FROM should use the same address as SMTP_USER, or the mail server may refuse it. Set MAIL_FROM to just: EyeReport'
  return null
}
