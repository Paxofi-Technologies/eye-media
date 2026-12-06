import type { Metadata } from 'next'
import Link from 'next/link'
import { desc } from 'drizzle-orm'
import { db, schema } from '@/db'
import { AUDIT_LABELS } from '@/lib/audit'
import { formatLagos } from '@/lib/format'
import { requireStaff } from '@/lib/staff-auth'

export const metadata: Metadata = { title: 'Activity log' }
const PAGE = 100

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireStaff('audit.view', '/admin/audit')
  const page = Math.min(Math.max(1, Number((await searchParams).page) || 1), 1000)
  const rows = await db
    .select()
    .from(schema.auditLog)
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE)
  const more = rows.length > PAGE
  return (
    <>
      <h1>Activity log</h1>
      <p className="lead">Every staff action, newest first. Kept indefinitely.</p>
      <div className="table-wrap">
        <table className="data" data-testid="audit">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>On</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, PAGE).map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{formatLagos(r.createdAt)}</td>
                <td>{r.actorName}</td>
                <td>
                  {AUDIT_LABELS[r.action] ?? r.action}
                  {r.notes && <div className="sub">{r.notes}</div>}
                </td>
                <td>
                  {r.targetType === 'report' && r.targetLabel ? (
                    <Link href={`/admin/reports/${r.targetLabel.split(' ')[0]}`}>{r.targetLabel}</Link>
                  ) : (
                    r.targetLabel
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(page > 1 || more) && (
        <nav className="pager" aria-label="Pages">
          {page > 1 && (
            <Link className="pager-btn" href={`/admin/audit?page=${page - 1}`}>
              Newer
            </Link>
          )}
          <span className="pager-num">Page {page}</span>
          {more && (
            <Link className="pager-btn" href={`/admin/audit?page=${page + 1}`}>
              Older
            </Link>
          )}
        </nav>
      )}
    </>
  )
}
