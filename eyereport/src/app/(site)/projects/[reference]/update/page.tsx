import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { requireCitizen } from '@/lib/citizen-auth'
import { publicProject } from '@/lib/project-data'
import { PROGRESS_LABELS, PROJECT_REF } from '@/lib/projects'
import { MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, MAX_PHOTOS, toLagosLocal } from '@/lib/report-validation'
import { projectsVisible } from '@/lib/settings'
import { photoStorageReady } from '@/lib/storage'
import { videosEnabled } from '@/lib/mux'
import { UpdateForm } from '../../ProjectForms'

export const metadata: Metadata = { title: 'Send an update on a project', robots: { index: false, follow: false } }

export default async function UpdatePage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params
  if (!PROJECT_REF.test(reference) || !(await projectsVisible())) notFound()
  const found = await publicProject(reference)
  if (!found) notFound()
  if ('mergedInto' in found) redirect(`/projects/${found.mergedInto}/update`)
  await requireCitizen(`/projects/${reference}/update`)
  const { project } = found
  return (
    <div className="wrap narrow section-pad">
      <p style={{ margin: '0 0 16px' }}>
        <Link className="back-link" href={`/projects/${reference}`}>← {project.title}</Link>
      </p>
      <h1 style={{ fontWeight: 800, margin: '0 0 6px' }}>Send an update</h1>
      <p className="page-intro">
        What does {project.title} look like now? {project.progress && <>The last checked evidence says: {PROGRESS_LABELS[project.progress]}.</>} Our team checks
        each update before it appears.
      </p>
      <UpdateForm reference={reference} now={toLagosLocal(new Date())} maxPhotos={MAX_PHOTOS} photosEnabled={photoStorageReady()} video={{ enabled: videosEnabled(), maxBytes: MAX_VIDEO_BYTES, maxMinutes: MAX_VIDEO_SECONDS / 60 }} />
    </div>
  )
}
