import type { Metadata } from 'next'
import { ROLE_HELP, ROLE_LABELS } from '@/lib/rbac'
import { requireStaff } from '@/lib/staff-auth'
import { PasswordForm } from './PasswordForm'

export const metadata: Metadata = { title: 'Your account' }

export default async function AccountPage() {
  const me = await requireStaff('queue.view', '/admin/account')
  return (
    <div className="account-card">
      <h1>{me.mustChangePassword ? 'Choose your password' : 'Your account'}</h1>
      {me.mustChangePassword ? (
        <div className="alert alert-info">You signed in with a one-time password. Choose your own before you continue.</div>
      ) : (
        <p>
          {me.name} · {me.email}
          <br />
          {ROLE_LABELS[me.role]}: {ROLE_HELP[me.role]}
        </p>
      )}
      <PasswordForm first={me.mustChangePassword} />
    </div>
  )
}
