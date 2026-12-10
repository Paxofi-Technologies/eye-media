import https from 'node:https'
import http from 'node:http'

/**
 * Cloudflare Turnstile on the forms bots go for: creating an account, citizen sign-in and staff sign-in (D27, D45).
 * Switched on when both keys are set:
 *   TURNSTILE_SITE_KEY     public, shown to browsers
 *   TURNSTILE_SECRET_KEY   private, used here to check each answer with Cloudflare
 *   TURNSTILE_VERIFY_URL / TURNSTILE_SCRIPT_URL   tests only (a local stand-in for Cloudflare)
 * Uses node:http(s), not fetch (cPanel memory limit). The rate limits on every form stay in place either way.
 */
export type TurnstileAction = 'join' | 'login' | 'staff-login'
export type TurnstileClient = { siteKey: string; scriptUrl: string } | null
export type TurnstileResult = 'ok' | 'missing' | 'failed' | 'unavailable'

export const TURNSTILE_FIELD = 'cf-turnstile-response'
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export function turnstileEnabled(env: NodeJS.ProcessEnv = process.env) {
  return !!(env.TURNSTILE_SITE_KEY?.trim() && env.TURNSTILE_SECRET_KEY?.trim())
}

/** What the browser needs to show the check, or null when Turnstile is off. */
export function turnstileClient(): TurnstileClient {
  if (!turnstileEnabled()) return null
  return { siteKey: process.env.TURNSTILE_SITE_KEY!.trim(), scriptUrl: process.env.TURNSTILE_SCRIPT_URL?.trim() || SCRIPT }
}

type Siteverify = { success?: boolean; action?: string; 'error-codes'?: string[] }

function post(url: string, body: string): Promise<{ status: number; json: Siteverify | null }> {
  const u = new URL(url)
  const lib = u.protocol === 'http:' ? http : https
  return new Promise((resolve, reject) => {
    const req = lib.request(
      { method: 'POST', hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, timeout: 8_000, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          let json: Siteverify | null = null
          try {
            json = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Siteverify
          } catch {}
          resolve({ status: res.statusCode ?? 0, json })
        })
      },
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end(body)
  })
}

/**
 * Checks a form's Turnstile answer with Cloudflare. 'ok' when Turnstile is off.
 * 'unavailable' (Cloudflare did not answer properly) lets the form go ahead, so an outage there never locks
 * citizens out; the form's rate limits still apply. Each answer works once, for the form it was made for.
 */
export async function verifyTurnstile(form: FormData, action: TurnstileAction): Promise<TurnstileResult> {
  if (!turnstileEnabled()) return 'ok'
  const token = form.get(TURNSTILE_FIELD)
  if (typeof token !== 'string' || !token || token.length > 2048) return 'missing'
  // The visitor's address is not sent: Cloudflare already sees it through the widget, and EyeReport only keeps it hashed.
  const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response: token }).toString()
  try {
    const { status, json } = await post(process.env.TURNSTILE_VERIFY_URL?.trim() || VERIFY, body)
    if (status !== 200 || !json) {
      console.error(`[turnstile] Cloudflare answered ${status}; letting the form through`)
      return 'unavailable'
    }
    if (json.success && (!json.action || json.action === action)) return 'ok'
    const codes = json['error-codes'] ?? []
    if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) {
      console.error('[turnstile] TURNSTILE_SECRET_KEY was refused by Cloudflare; letting the form through. Run eyereport:check-setup.')
      return 'unavailable'
    }
    return 'failed'
  } catch (e) {
    console.error(`[turnstile] could not reach Cloudflare (${e instanceof Error ? e.message : e}); letting the form through`)
    return 'unavailable'
  }
}

/**
 * For eyereport:check-setup: sends Cloudflare a dummy answer. A good secret gets "invalid-input-response" back;
 * a wrong one gets "invalid-input-secret". Never prints the key.
 */
export async function checkTurnstileSecret(): Promise<{ ok: boolean; note: string }> {
  const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY?.trim() ?? '', response: 'eyereport-setup-check' }).toString()
  try {
    const { status, json } = await post(process.env.TURNSTILE_VERIFY_URL?.trim() || VERIFY, body)
    const codes = json?.['error-codes'] ?? []
    if (codes.includes('invalid-input-secret') || codes.includes('missing-input-secret')) return { ok: false, note: 'Cloudflare does not accept TURNSTILE_SECRET_KEY. Copy the Secret Key again from Cloudflare → Turnstile → your widget.' }
    if (status === 200 && json) return { ok: true, note: 'Cloudflare accepts the secret key.' }
    return { ok: false, note: `Cloudflare answered HTTP ${status}. Try again in a few minutes.` }
  } catch (e) {
    return { ok: false, note: `Could not reach Cloudflare: ${e instanceof Error ? e.message : e}` }
  }
}

export const TURNSTILE_MESSAGE: Record<'missing' | 'failed', string> = {
  missing: 'Please wait for the security check under the form to finish, then try again.',
  failed: 'The security check did not pass. Please try again.',
}
