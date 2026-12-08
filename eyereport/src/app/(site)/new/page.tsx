import type { Metadata } from 'next'
import { asc, eq } from 'drizzle-orm'
import { db, schema } from '@/db'
import { requireCitizen } from '@/lib/citizen-auth'
import { MAX_PHOTOS, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, NG_STATES, toLagosLocal } from '@/lib/report-validation'
import { videosEnabled } from '@/lib/mux'
import { photoStorageReady } from '@/lib/storage'
import { ReportForm } from './ReportForm'

export const metadata: Metadata = { title: 'Send a report', robots: { index: false, follow: false } }

export default async function NewReport() {
  await requireCitizen('/new')
  const categories = await db
    .select({ slug: schema.reportCategories.slug, name: schema.reportCategories.name, group: schema.reportCategories.groupKey })
    .from(schema.reportCategories)
    .where(eq(schema.reportCategories.active, true))
    .orderBy(asc(schema.reportCategories.sortOrder))
  return (
    <div className="wrap narrow section-pad">
      <h1 style={{ fontWeight: 800, margin: '0 0 6px' }}>Send a report</h1>
      <p className="page-intro">
        Tell us what you saw. Stay safe: never put yourself or others in danger to take a photo. Our editors check every report before it is
        published.
      </p>
      <ReportForm categories={categories} states={[...NG_STATES]} now={toLagosLocal(new Date())} maxPhotos={MAX_PHOTOS} photosEnabled={photoStorageReady()} video={{ enabled: videosEnabled(), maxBytes: MAX_VIDEO_BYTES, maxMinutes: MAX_VIDEO_SECONDS / 60 }} />
    </div>
  )
}
