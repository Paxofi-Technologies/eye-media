import type { Metadata, Viewport } from 'next'
import { Montserrat } from 'next/font/google'
import '@/styles/tokens.css'
import '@/styles/base.css'
import '@/styles/public.css'
import '@/styles/report.css'
import { siteUrl } from '@/lib/site'

const montserrat = Montserrat({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], display: 'swap', variable: '--font-montserrat' })

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'EyeReport — Report what you see', template: '%s · EyeReport' },
  description:
    'EyeReport by Eye Media Group: report what is happening in your community, from accidents, flooding and crime to failed public services and elections. Every report is reviewed by our editors before it is published.',
  applicationName: 'EyeReport',
  openGraph: { siteName: 'EyeReport', type: 'website', locale: 'en_NG' },
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = { themeColor: '#0B0B0B', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export const dynamic = 'force-dynamic'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={montserrat.variable}>
      <body>{children}</body>
    </html>
  )
}
