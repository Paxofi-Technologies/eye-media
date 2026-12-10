import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { turnstileClient } from '@/lib/turnstile'
import { JoinForm } from './JoinForm'

export const metadata: Metadata = { title: 'Create your account' }

export default async function JoinPage() {
  if (await getCurrentCitizen()) redirect('/dashboard')
  return (
    <div className="account-card">
      <h1>Create your account</h1>
      <p>You need an account to send a report, so you can follow it and we can contact you if we need more details. Your phone number and email are never published.</p>
      <JoinForm turnstile={turnstileClient()} />
      <p className="switch">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </div>
  )
}
