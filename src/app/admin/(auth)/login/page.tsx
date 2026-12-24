import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import '@/styles/admin.css'
import { BrandProvider, Logo } from '@/components/Logo'
import { getBrand } from '@/lib/brand'
import { getCurrentUser } from '@/lib/auth'
import { safeNext } from '@/lib/safe-next'
import { LoginForm } from './LoginForm'

export const metadata: Metadata = { title: 'Staff sign-in', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentUser()) redirect('/admin')
  const { next } = await searchParams
  return (
    <div className="login-wrap">
      <div className="login-side">
        <BrandProvider value={await getBrand()}>
          <Logo href="/tv" sub="TV Studio" label="Eye TV home" />
        </BrandProvider>
        <p>The control room for Eye TV.</p>
      </div>
      <div className="login-card">
        <h1>Staff sign-in</h1>
        <p>For Eye Media editors, moderators and producers.</p>
        <LoginForm next={safeNext(next)} />
        <p style={{ marginTop: 18, marginBottom: 0 }}>
          <Link href="/tv" className="link-btn">
            ← Back to Eye TV
          </Link>
        </p>
      </div>
    </div>
  )
}
