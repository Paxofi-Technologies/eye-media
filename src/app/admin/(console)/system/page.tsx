import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Restricted } from '@/components/admin/Restricted'
import { requireStaff } from '@/lib/auth'
import { isInternalIp, pickClientIp } from '@/lib/client-ip'
import { callbackConfigured } from '@/lib/eye-report-callback'
import { muxStatus } from '@/lib/mux'
import { can } from '@/lib/rbac'
import { isHttps, siteUrl } from '@/lib/site'

export const metadata: Metadata = { title: 'System check' }
export const dynamic = 'force-dynamic'

type Row = { label: string; value: string; ok: boolean | null; hint?: string }

/**
 * Admin-only view of the settings that matter for security and operations (Phase C4). Shows whether things are
 * set, never their values.
 */
export default async function SystemPage() {
  const user = await requireStaff()
  if (!can(user.role, 'users.manage')) {
    return <Restricted title="Admins only">Ask an administrator.</Restricted>
  }
  const h = await headers()
  const trusted = process.env.TRUSTED_IP_HEADER?.trim() || null
  const { ip, source } = pickClientIp((n) => h.get(n), trusted)
  const xffHops = (h.get('x-forwarded-for') ?? '').split(',').filter((s) => s.trim()).length
  const mux = muxStatus()
  const env = process.env

  const rows: Row[] = [
    {
      label: 'Your address as the app sees it',
      value: `${ip} (from ${source === 'trusted-header' ? trusted : source})`,
      ok: !isInternalIp(ip),
      hint: isInternalIp(ip)
        ? 'This is the server itself, not you: the web server passes no visitor address, so every visitor shares one rate-limit bucket (and a few hundred viewers could hit the audience-count limit). Ask the host to pass the visitor address in X-Forwarded-For. Fine on a test computer.'
        : 'Should match your own internet address (search "what is my IP"). If not, rate limits are shared by everyone.',
    },
    {
      label: 'Cloudflare address header',
      value: h.get('cf-connecting-ip') ? (trusted ? 'present, trusted' : 'present, NOT trusted') : 'absent',
      ok: !h.get('cf-connecting-ip') || Boolean(trusted),
      hint: h.get('cf-connecting-ip') && !trusted ? 'The site looks to be behind Cloudflare: set TRUSTED_IP_HEADER=cf-connecting-ip and restart.' : undefined,
    },
    { label: 'X-Forwarded-For entries received', value: String(xffHops), ok: null },
    { label: 'Public address (SITE_URL)', value: siteUrl(), ok: isHttps(), hint: isHttps() ? undefined : 'Production must use https://: secure cookies and HSTS depend on it.' },
    {
      label: 'Search engines',
      value: env.SITE_INDEXING?.trim() === 'true' ? 'allowed (production)' : 'blocked (noindex)',
      ok: null,
    },
    { label: 'IP_HASH_SECRET', value: env.IP_HASH_SECRET?.trim() ? 'set' : 'not set', ok: Boolean(env.IP_HASH_SECRET?.trim()), hint: 'Used to hash addresses before they are stored.' },
    { label: 'Mux API token', value: mux.api ? 'set' : 'not set', ok: mux.api },
    { label: 'Mux signing key (private playback)', value: mux.signing ? 'set' : 'not set', ok: mux.signing },
    { label: 'Mux webhook secret', value: mux.webhook ? 'set' : 'not set', ok: mux.webhook },
    { label: 'EyeReport hand-off secret', value: env.EYE_REPORT_WEBHOOK_SECRET?.trim() ? 'set' : 'not set', ok: null, hint: 'Needed only once EyeReport sends videos.' },
    { label: 'EyeReport callback', value: callbackConfigured() ? 'set' : 'not set', ok: null },
    { label: 'Database connections per process', value: env.DB_POOL_SIZE ?? '5 (default)', ok: null },
    { label: 'Node.js', value: process.version, ok: Number(process.versions.node.split('.')[0]) >= 22 },
  ]

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>System check</h1>
          <div className="sub">Settings that matter for security and operations. Values of secrets are never shown.</div>
        </div>
      </div>
      <section className="form-panel" aria-label="Settings">
        <div className="admin-table-wrap">
          <table className="admin-table" data-testid="system-check">
            <thead>
              <tr>
                <th scope="col">Check</th>
                <th scope="col">Value</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>
                    {r.label}
                    {r.hint && <div className="field-hint">{r.hint}</div>}
                  </td>
                  <td style={{ wordBreak: 'break-all' }}>{r.value}</td>
                  <td>
                    {r.ok == null ? (
                      <span className="status-pill status-draft">Info</span>
                    ) : r.ok ? (
                      <span className="status-pill status-published">OK</span>
                    ) : (
                      <span className="status-pill status-pending">Check</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
