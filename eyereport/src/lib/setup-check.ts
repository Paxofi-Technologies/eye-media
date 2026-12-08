import { mailFromProblem } from './mail-transport'
import { MAIL_METHOD_INVALID, brevoKeyProblem, mailMethod } from './brevo'

/**
 * Checks the cPanel environment variables without ever printing a value (they hold passwords).
 * Used by `eyereport:check-setup`. cPanel silently drops a variable whose value it cannot pass on
 * ("skipped 1 environment variable"), so a variable that was entered can still show here as missing.
 */
export type SetupLine = { name: string; level: 'ok' | 'warn' | 'error'; note: string }

const PRINTABLE_ASCII = /^[\x21-\x7e]+$/

export function checkSetup(env: NodeJS.ProcessEnv, dbProblem: (url: string | undefined) => string | null): SetupLine[] {
  const out: SetupLine[] = []
  const line = (name: string, level: SetupLine['level'], note: string) => out.push({ name, level, note })
  const missing = (name: string, extra = '') =>
    line(name, 'error', `Missing. If you did add it, cPanel skipped it: its value has characters cPanel cannot pass on.${extra}`)

  const db = dbProblem(env.DATABASE_URL)
  if (db) line('DATABASE_URL', 'error', db)
  else line('DATABASE_URL', 'ok', 'Looks right.')

  const site = env.SITE_URL?.trim()
  if (!site) missing('SITE_URL', ' Set it to https://reports.eyemedia.ng')
  else if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(site)) line('SITE_URL', 'error', 'Should be the site address only, e.g. https://reports.eyemedia.ng')
  else line('SITE_URL', 'ok', 'Looks right.')

  const secret = env.IP_HASH_SECRET
  if (!secret) missing('IP_HASH_SECRET', ' Use letters and numbers only (a new one is suggested below).')
  else if (!PRINTABLE_ASCII.test(secret)) line('IP_HASH_SECRET', 'error', 'Has spaces, quotes or characters such as £ that cPanel may not pass on. Use letters and numbers only (a new one is suggested below).')
  else if (secret.length < 32) line('IP_HASH_SECRET', 'warn', 'Shorter than 32 characters. Use the one suggested below.')
  else line('IP_HASH_SECRET', 'ok', 'Set.')

  const method = mailMethod(env)
  const chosen = env.MAIL_METHOD?.trim() ? '' : ' (MAIL_METHOD not set, so chosen from the settings present)'
  if (method === 'invalid') line('MAIL_METHOD', 'error', MAIL_METHOD_INVALID)
  else if (method === 'api') line('MAIL_METHOD', 'ok', `api: email goes through Brevo's web API${chosen}. The SMTP settings are kept but not used.`)
  else if (method === 'smtp') line('MAIL_METHOD', 'ok', `smtp${chosen}.${env.BREVO_API_KEY?.trim() ? ' BREVO_API_KEY is kept but not used.' : ''}`)
  if (method === 'api') {
    const key = env.BREVO_API_KEY?.trim() ? brevoKeyProblem(env.BREVO_API_KEY) : null
    if (!env.BREVO_API_KEY?.trim()) missing('BREVO_API_KEY', ' Brevo → SMTP & API → API Keys.')
    else line('BREVO_API_KEY', key ? 'error' : 'ok', key ?? 'Set.')
    if (!env.MAIL_FROM?.trim()) missing('MAIL_FROM', ' Set it to: EyeReport')
    else line('MAIL_FROM', 'ok', 'Set.')
    const from = mailFromProblem(env)
    if (!env.MAIL_FROM_ADDRESS?.trim()) missing('MAIL_FROM_ADDRESS', ' Set it to: no-reply@eyemedia.ng')
    else line('MAIL_FROM_ADDRESS', from ? 'error' : 'ok', from ?? 'Looks right.')
  } else {
    for (const name of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
      if (!env[name]?.trim()) missing(name)
      else line(name, 'ok', 'Set.')
    }
    const port = env.SMTP_PORT?.trim() || '465'
    line('SMTP_PORT', port === '465' || port === '587' ? 'ok' : 'warn', port === '465' || port === '587' ? `${port}.` : 'Usually 465 (or 587).')
    if (env.SMTP_HOST?.trim() === 'localhost' && !env.SMTP_TLS_SERVERNAME?.trim())
      line('SMTP_TLS_SERVERNAME', 'error', 'Needed with SMTP_HOST=localhost: the server name from Email Accounts → Connect Devices (Outgoing Server).')
    else if (env.SMTP_TLS_SERVERNAME?.trim() && env.SMTP_HOST?.trim() && env.SMTP_HOST.trim() !== 'localhost')
      line('SMTP_TLS_SERVERNAME', 'error', 'Only for SMTP_HOST=localhost. With an email service, delete it: the certificate check would fail.')
    else if (env.SMTP_TLS_SERVERNAME?.trim()) line('SMTP_TLS_SERVERNAME', 'ok', 'Set. Run eyereport:mail-test to confirm it matches the certificate.')
    const from = mailFromProblem(env)
    line('MAIL_FROM', from ? 'error' : 'ok', from ?? 'Looks right.')
  }

  if (!env.STORAGE_DIR?.trim()) line('STORAGE_DIR', 'warn', 'Not set: photo upload is switched off.')

  // Video (D42): optional. Both the API token and the signing key are needed; the webhook is optional.
  const muxApi = !!(env.MUX_TOKEN_ID?.trim() && env.MUX_TOKEN_SECRET?.trim())
  const muxSigning = !!(env.MUX_SIGNING_KEY_ID?.trim() && env.MUX_SIGNING_KEY_PRIVATE?.trim())
  if (!muxApi && !muxSigning) line('MUX_TOKEN_ID', 'warn', 'Not set: video upload is switched off (photos still work).')
  else {
    const key = env.MUX_SIGNING_KEY_PRIVATE?.trim()
    const badKey = !!key && !key.startsWith('-----BEGIN') && !/^[A-Za-z0-9+/=]+$/.test(key)
    for (const name of ['MUX_TOKEN_ID', 'MUX_TOKEN_SECRET', 'MUX_SIGNING_KEY_ID', 'MUX_SIGNING_KEY_PRIVATE']) {
      if (!env[name]?.trim()) missing(name, ' Video upload stays off until all four Mux settings are present.')
      else if (name === 'MUX_SIGNING_KEY_PRIVATE' && badKey) line(name, 'error', "Paste the signing key's Base64 private key exactly as Mux shows it (one long line).")
      else line(name, 'ok', 'Set.')
    }
    if (!env.MUX_WEBHOOK_SECRET?.trim()) line('MUX_WEBHOOK_SECRET', 'warn', 'Not set: fine. Pages check Mux themselves while a video is being prepared.')
    else line('MUX_WEBHOOK_SECRET', 'ok', 'Set. Webhook address: https://reports.eyemedia.ng/api/webhooks/mux')
    const q = env.MUX_VIDEO_QUALITY?.trim()
    if (q && !['basic', 'plus', 'premium'].includes(q)) line('MUX_VIDEO_QUALITY', 'error', 'Use basic (the default), plus or premium.')
  }
  if (env.MUX_API_BASE?.trim()) line('MUX_API_BASE', 'error', 'For tests only. Delete it on cPanel.')
  if (env.TRUSTED_IP_HEADER?.trim() && env.TRUSTED_IP_HEADER.trim().toLowerCase() !== 'cf-connecting-ip')
    line('TRUSTED_IP_HEADER', 'warn', 'Usually cf-connecting-ip, and only when the Cloudflare record is proxied (orange cloud).')
  return out
}
