import type { Metadata } from 'next'
import Link from 'next/link'
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS } from '@/lib/council-facts'
import { requireStaff } from '@/lib/staff-auth'
import { ImportForm } from '../Forms'

export const metadata: Metadata = { title: 'Import council figures' }

export default async function ImportPage() {
  await requireStaff('directory.edit', '/admin/councils/import')
  return (
    <>
      <p style={{ margin: '0 0 12px' }}>
        <Link className="back-link" href="/admin/councils">← Council figures</Link>
      </p>
      <h1>Import council figures</h1>
      <p className="lead">
        For many figures at once, e.g. a month&apos;s FAAC allocations for every local government. Every row is checked first: if any row is wrong,
        nothing is imported and the wrong lines are listed. Up to {MAX_IMPORT_ROWS} rows per file.
      </p>
      <div className="mod-grid">
        <div className="panel">
          <h2>File</h2>
          <ImportForm />
        </div>
        <div>
          <h2 className="related-head">Columns</h2>
          <p className="mono" style={{ overflowWrap: 'anywhere' }}>
            {IMPORT_COLUMNS.join(',')}
          </p>
          <ul className="lead" style={{ paddingLeft: 18 }}>
            <li>
              <strong>state</strong>, <strong>council</strong>: names as on the site (e.g. <em>Lagos, Surulere</em>; <em>FCT (Abuja), Bwari</em>). The{' '}
              <a href="/admin/councils/template" download>
                template
              </a>{' '}
              already lists every local government.
            </li>
            <li>
              <strong>kind</strong>: chairman, population or allocation.
            </li>
            <li>
              <strong>value</strong>: a name, or a number (commas and ₦ are fine).
            </li>
            <li>
              <strong>period</strong>: for allocations only, the month as YYYY-MM.
            </li>
            <li>
              <strong>as_of</strong>: the date it was true or published, YYYY-MM-DD.
            </li>
            <li>
              <strong>source</strong> (required) and <strong>source_url</strong> (optional).
            </li>
          </ul>
          <p className="lead">Rows with an empty value are not allowed: delete the rows you are not filling in.</p>
        </div>
      </div>
    </>
  )
}
