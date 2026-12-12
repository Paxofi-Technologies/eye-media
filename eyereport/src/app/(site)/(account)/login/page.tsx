import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { safeReportNext } from '@/lib/citizen-validation'
import { turnstileClient } from '@/lib/turnstile'
import { LoginForm } from './LoginForm'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentCitizen()) redirect('/dashboard')
  const { next } = await searchParams
  return (
    <div className="account-card">
      <h1>Sign in</h1>
      <p>Enter the phone number on your account. We will email you a 6-digit code.</p>
      <LoginForm next={safeReportNext(next)} turnstile={turnstileClient()} />
      <p className="switch">
        New to EyeReport? <Link href="/join">Create an account</Link>
      </p>
    </div>
  )
}
