import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/site'
import { loadProgrammes } from '@/lib/programmes'
import { getSitemapEntries } from '@/lib/tv'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl()
  const [videos, programmes] = await Promise.all([getSitemapEntries(), loadProgrammes()])
  return [
    { url: `${base}/tv`, changeFrequency: 'hourly', priority: 1 },
    { url: `${base}/tv/live`, changeFrequency: 'hourly', priority: 0.8 },
    { url: `${base}/tv/channel`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/tv/schedule`, changeFrequency: 'hourly', priority: 0.8 },
    { url: `${base}/tv/programmes`, changeFrequency: 'weekly', priority: 0.8 },
    ...programmes.filter((p) => p.active).map((p) => ({ url: `${base}/tv/programmes/${p.slug}`, changeFrequency: 'daily' as const, priority: 0.7 })),
    { url: `${base}/tv/archive`, changeFrequency: 'daily', priority: 0.6 },
    { url: `${base}/tv/editorial-policy`, changeFrequency: 'monthly', priority: 0.3 },
    ...videos.map((v) => ({ url: `${base}/tv/${v.slug}`, lastModified: v.updatedAt, changeFrequency: 'weekly' as const, priority: 0.7 })),
  ]
}
