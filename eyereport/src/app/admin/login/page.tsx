import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/staff-auth'
import { turnstileClient } from '@/lib/turnstile'
import { StaffLoginForm } from './StaffLoginForm'

export const metadata: Metadata = { title: 'Sign in' }

export default async function StaffLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentStaff()) redirect('/admin')
  const { next } = await searchParams
  return (
    <div className="account-card">
      <h1>Staff sign in</h1>
      <p>For Eye Media editors and moderators. Reporters sign in on the main EyeReport site.</p>
      <StaffLoginForm next={typeof next === 'string' ? next : '/admin'} turnstile={turnstileClient()} />
    </div>
  )
}
