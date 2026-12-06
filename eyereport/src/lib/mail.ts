import 'server-only'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import nodemailer, { type Transporter } from 'nodemailer'
import { isHttps } from './site'

/**
 * Outgoing email (EyeReport sign-in codes, decision D25).
 *
 * - SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS and MAIL_FROM: send through a mailbox, e.g. one made in
 *   cPanel → Email Accounts.
 * - MAIL_OUTBOX_DIR: write each email to a file instead. For local testing only, so it is refused on an https site.
 */

export type Mail = { to: string; subject: string; text: string; html: string }
export type MailMode = 'smtp' | 'outbox' | 'off'

export function mailMode(): MailMode {
  if (process.env.SMTP_HOST?.trim() && process.env.MAIL_FROM?.trim()) return 'smtp'
  if (process.env.MAIL_OUTBOX_DIR?.trim() && !isHttps()) return 'outbox'
  return 'off'
}

export class MailNotConfigured extends Error {
  constructor() {
    super('Email is not set up on this server (SMTP_HOST and MAIL_FROM).')
  }
}

let transport: Transporter | null = null
function smtp(): Transporter {
  if (transport) return transport
  const port = Number(process.env.SMTP_PORT || 465)
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER.trim(), pass: process.env.SMTP_PASS ?? '' } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  })
  return transport
}

export async function sendMail(mail: Mail): Promise<void> {
  const mode = mailMode()
  if (mode === 'smtp') {
    await smtp().sendMail({ from: process.env.MAIL_FROM!.trim(), to: mail.to, subject: mail.subject, text: mail.text, html: mail.html })
    return
  }
  if (mode === 'outbox') {
    const dir = path.resolve(process.env.MAIL_OUTBOX_DIR!.trim())
    await mkdir(dir, { recursive: true })
    await writeFile(path.join(dir, `${Date.now()}-${randomUUID()}.json`), JSON.stringify({ ...mail, at: new Date().toISOString() }, null, 2))
    return
  }
  throw new MailNotConfigured()
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** A plain, readable email: paragraphs, an optional big code, an optional link. */
export function simpleMail(to: string, subject: string, parts: { paragraphs: string[]; code?: string; link?: { href: string; label: string } }): Mail {
  const text = [
    ...parts.paragraphs.flatMap((p, i) => (i === 1 && parts.code ? [parts.code, p] : [p])),
    ...(parts.code && parts.paragraphs.length < 2 ? [parts.code] : []),
    ...(parts.link ? [`${parts.link.label}: ${parts.link.href}`] : []),
    '— EyeReport, Eye Media Group',
  ].join('\n\n')
  const p = (s: string) => `<p style="margin:0 0 14px;font:15px/1.5 Arial,sans-serif;color:#222">${esc(s)}</p>`
  const html = [
    '<div style="max-width:480px;margin:0 auto;padding:24px">',
    '<p style="margin:0 0 20px;font:800 13px Arial,sans-serif;letter-spacing:.12em;color:#c8102e">EYEREPORT</p>',
    ...parts.paragraphs.flatMap((s, i) =>
      i === 1 && parts.code
        ? [`<p style="margin:0 0 14px;font:700 30px/1 monospace;letter-spacing:.3em;color:#111">${esc(parts.code)}</p>`, p(s)]
        : [p(s)],
    ),
    parts.code && parts.paragraphs.length < 2 ? `<p style="margin:0 0 14px;font:700 30px/1 monospace;letter-spacing:.3em">${esc(parts.code)}</p>` : '',
    parts.link ? `<p style="margin:0 0 14px"><a href="${esc(parts.link.href)}" style="font:700 15px Arial,sans-serif;color:#c8102e">${esc(parts.link.label)}</a></p>` : '',
    '<p style="margin:24px 0 0;font:12px Arial,sans-serif;color:#777">EyeReport, Eye Media Group</p>',
    '</div>',
  ].join('')
  return { to, subject, text, html }
}
