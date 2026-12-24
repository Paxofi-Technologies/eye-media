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

  // Photos (D44): Cloudflare R2 when all four R2_ settings are present, otherwise the STORAGE_DIR folder.
  const r2Names = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']
  const r2Set = r2Names.filter((n) => env[n]?.trim())
  if (r2Set.length === 0) {
    if (!env.STORAGE_DIR?.trim()) line('STORAGE_DIR', 'warn', 'Not set (and no R2): photo upload is switched off.')
    line('R2_BUCKET', 'warn', 'R2 not set up yet: photos are kept in the STORAGE_DIR folder on this server.')
  } else {
    for (const name of r2Names) {
      if (!env[name]?.trim()) missing(name, ' Photos keep going to STORAGE_DIR until all four R2 settings are present.')
      else if (name === 'R2_ACCOUNT_ID' && !/^[0-9a-f]{32}$/i.test(env[name]!.trim())) line(name, 'error', 'Should be the 32-character Account ID shown in Cloudflare → R2 → Overview.')
      else if (name === 'R2_BUCKET' && !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env[name]!.trim())) line(name, 'error', 'Only the bucket name, e.g. eyereport-media (lower-case letters, numbers and dashes).')
      else line(name, 'ok', 'Set.')
    }
    if (r2Set.length === 4 && env.STORAGE_DIR?.trim())
      line('STORAGE_DIR', 'ok', 'Kept while moving: photos not in R2 yet are read from it. Run eyereport:move-photos-to-r2.')
  }
  if (env.R2_ENDPOINT?.trim()) line('R2_ENDPOINT', 'error', 'For tests only. Delete it on cPanel.')

  // Bot check (D45): both Turnstile keys, or neither.
  const tsSite = env.TURNSTILE_SITE_KEY?.trim()
  const tsSecret = env.TURNSTILE_SECRET_KEY?.trim()
  if (!tsSite && !tsSecret) line('TURNSTILE_SITE_KEY', 'warn', 'Not set: no bot check on the sign-in forms (the rate limits still apply).')
  else {
    if (!tsSite) missing('TURNSTILE_SITE_KEY', ' The bot check stays off until both Turnstile keys are present.')
    else if (/^[123]x0000/.test(tsSite)) line('TURNSTILE_SITE_KEY', 'warn', "This is one of Cloudflare's test keys, which do not stop bots. Use your widget's Site Key.")
    else if (tsSite === tsSecret) line('TURNSTILE_SITE_KEY', 'error', 'Same as the secret key. The Site Key is the shorter, public one.')
    else line('TURNSTILE_SITE_KEY', 'ok', 'Set.')
    if (!tsSecret) missing('TURNSTILE_SECRET_KEY', ' The bot check stays off until both Turnstile keys are present.')
    else line('TURNSTILE_SECRET_KEY', 'ok', 'Set.')
  }
  for (const name of ['TURNSTILE_VERIFY_URL', 'TURNSTILE_SCRIPT_URL']) if (env[name]?.trim()) line(name, 'error', 'For tests only. Delete it on cPanel.')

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
  // Eye TV hand-off (D47): optional. The secret turns it on; it must be the same as EYE_REPORT_WEBHOOK_SECRET on Eye TV.
  const eyeSecret = env.EYE_REPORT_WEBHOOK_SECRET?.trim()
  const eyeTv = env.EYE_TV_URL?.trim()
  const callback = `${(site || 'https://reports.eyemedia.ng').replace(/\/+$/, '')}/api/integrations/eye-tv`
  if (eyeTv && !/^https:\/\/[a-z0-9.-]+\/?$/i.test(eyeTv)) line('EYE_TV_URL', 'error', 'Should be the Eye TV site address only, e.g. https://webtv.eyemedia.ng')
  if (!eyeSecret) line('EYE_REPORT_WEBHOOK_SECRET', 'warn', 'Not set: videos of published reports are not sent to Eye TV.')
  else if (!/^[A-Za-z0-9]+$/.test(eyeSecret)) line('EYE_REPORT_WEBHOOK_SECRET', 'error', 'Use letters and numbers only (a 64-character hex secret), the same value as on Eye TV.')
  else if (eyeSecret.length < 40) line('EYE_REPORT_WEBHOOK_SECRET', 'error', 'Too short: Eye TV needs at least 40 characters. Use a 64-character secret, the same on both sites.')
  else if (!muxApi || !muxSigning) line('EYE_REPORT_WEBHOOK_SECRET', 'warn', 'Set, but Mux is not: nothing is sent until video upload is on.')
  else line('EYE_REPORT_WEBHOOK_SECRET', 'ok', `Set. On Eye TV, set EYE_REPORT_CALLBACK_URL to ${callback}`)
  if (env.EYETV_JOB_INTERVAL_MS?.trim()) line('EYETV_JOB_INTERVAL_MS', 'error', 'For tests only. Delete it on cPanel.')
  if (env.CLEANUP_JOB_INTERVAL_MS?.trim()) line('CLEANUP_JOB_INTERVAL_MS', 'error', 'For tests only. Delete it on cPanel.')
  // Thread cap (D46): shared hosting limits threads per account; Node starts one helper thread per CPU core otherwise.
  const nodeOptions = env.NODE_OPTIONS?.trim() ?? ''
  const pool = /--v8-pool-size=(\d+)/.exec(nodeOptions)
  if (!pool) line('NODE_OPTIONS', 'error', 'Set it to --v8-pool-size=2. Without it the site can stop with "Service Unavailable" when the account runs out of threads.')
  else if (Number(pool[1]) < 1 || Number(pool[1]) > 4) line('NODE_OPTIONS', 'warn', 'Use --v8-pool-size=2.')
  else line('NODE_OPTIONS', 'ok', `--v8-pool-size=${pool[1]}.`)
  const uv = env.UV_THREADPOOL_SIZE?.trim()
  if (uv && !/^[1-4]$/.test(uv)) line('UV_THREADPOOL_SIZE', 'warn', 'Use 2 (or delete it: the app sets 2 itself).')
  if (env.TRUSTED_IP_HEADER?.trim() && env.TRUSTED_IP_HEADER.trim().toLowerCase() !== 'cf-connecting-ip')
    line('TRUSTED_IP_HEADER', 'warn', 'Usually cf-connecting-ip, and only when the Cloudflare record is proxied (orange cloud).')
  return out
}
