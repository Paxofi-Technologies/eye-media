import type { Metadata } from 'next'
import Link from 'next/link'
import { ReportMap } from '@/components/ReportMap'
import { mapPoints } from '@/lib/public-reports'

export const metadata: Metadata = { title: 'Map of reports', description: 'Where people are reporting across Nigeria.' }

export default async function MapPage() {
  const points = await mapPoints()
  return (
    <div className="wrap section-pad">
      <div className="dash-head" style={{ paddingTop: 0 }}>
        <div>
          <p className="kicker">EyeReport</p>
          <h1>Map of reports</h1>
          <p>Each dot shows the area of a published report (to about 1 km), never the exact spot. Reports sent without a precise location are only in the list.</p>
        </div>
        <Link className="btn btn-ghost btn-sm" href="/feed">
          See the list
        </Link>
      </div>
      <ReportMap points={points} label="Map of published reports in Nigeria" />
    </div>
  )
}
