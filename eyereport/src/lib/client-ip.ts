/**
 * Which address a request came from, for rate limiting only (never for authorisation).
 *
 * Headers a visitor sends can be forged, so only trust what the nearest proxy adds:
 * - TRUSTED_IP_HEADER (e.g. "cf-connecting-ip" when the site is behind Cloudflare): that header, which the proxy
 *   sets and overwrites. Leave it unset when there is no such proxy: anyone could then send it.
 * - Otherwise the LAST X-Forwarded-For entry: proxies append the address they saw, so the last one comes from the
 *   web server in front of the app. Earlier entries may be whatever the visitor sent.
 * - Then X-Real-IP, then "unknown".
 */
export type IpSource = 'trusted-header' | 'x-forwarded-for' | 'x-real-ip' | 'none'

const MAX_LEN = 64

export function pickClientIp(get: (name: string) => string | null, trustedHeader?: string | null): { ip: string; source: IpSource } {
  const trusted = trustedHeader?.trim().toLowerCase()
  if (trusted) {
    const v = get(trusted)?.split(',')[0]?.trim()
    if (v) return { ip: v.slice(0, MAX_LEN), source: 'trusted-header' }
  }
  const xff = get('x-forwarded-for')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (xff?.length) return { ip: xff[xff.length - 1]!.slice(0, MAX_LEN), source: 'x-forwarded-for' }
  const real = get('x-real-ip')?.trim()
  if (real) return { ip: real.slice(0, MAX_LEN), source: 'x-real-ip' }
  return { ip: 'unknown', source: 'none' }
}

/** Loopback or private-network address: the app is seeing a proxy or itself, not the visitor. */
export function isInternalIp(ip: string): boolean {
  const v = ip.replace(/^::ffff:/, '')
  return (
    v === 'unknown' ||
    v === '::1' ||
    /^127\./.test(v) ||
    /^10\./.test(v) ||
    /^192\.168\./.test(v) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(v) ||
    /^f[cd][0-9a-f]{2}:/i.test(v) ||
    /^fe80:/i.test(v)
  )
}
