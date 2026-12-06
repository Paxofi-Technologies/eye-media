import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { safeReportNext } from '@/lib/citizen-validation'
import { VerifyForm } from './VerifyForm'

export const metadata: Metadata = { title: 'Enter your code' }

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ via?: string; next?: string }> }) {
  if (await getCurrentCitizen()) redirect('/dashboard')
  const { via, next } = await searchParams
  const joining = via === 'join'
  return (
    <div className="account-card">
      <h1>{joining ? 'Confirm your email' : 'Check your email'}</h1>
      <p>
        {joining
          ? 'We have emailed a 6-digit code to the address you entered. Enter it below to finish creating your account.'
          : 'If an account uses this phone number, we have emailed a 6-digit code to its email address.'}{' '}
        The code works for 10 minutes. Check your spam folder if you cannot find it.
      </p>
      <VerifyForm next={safeReportNext(next)} />
      <p className="switch">
        {joining ? <Link href="/join">Change your details</Link> : <Link href="/login">Use a different number</Link>}
        {!joining && (
          <>
            {' · '}
            <Link href="/join">Create an account</Link>
          </>
        )}
      </p>
    </div>
  )
}
