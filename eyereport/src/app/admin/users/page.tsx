import type { Metadata } from 'next'
import { asc } from 'drizzle-orm'
import { db, schema } from '@/db'
import { formatLagos } from '@/lib/format'
import { ROLE_HELP, ROLE_LABELS } from '@/lib/rbac'
import { requireStaff } from '@/lib/staff-auth'
import { STAFF_ROLES } from '@/db/schema'
import { NewStaffForm, StaffRowActions } from './StaffForms'

export const metadata: Metadata = { title: 'Staff' }

export default async function StaffPage() {
  const me = await requireStaff('users.manage', '/admin/users')
  const staff = await db
    .select({
      id: schema.staffUsers.id,
      name: schema.staffUsers.name,
      email: schema.staffUsers.email,
      role: schema.staffUsers.role,
      active: schema.staffUsers.active,
      mustChangePassword: schema.staffUsers.mustChangePassword,
      lastLoginAt: schema.staffUsers.lastLoginAt,
    })
    .from(schema.staffUsers)
    .orderBy(asc(schema.staffUsers.name))
  const roles = STAFF_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r], help: ROLE_HELP[r] }))

  return (
    <>
      <h1>Staff</h1>
      <p className="lead">EyeReport&apos;s own staff accounts (separate from Eye TV). New accounts get a one-time password to pass on in person or by phone, never by email.</p>
      <div className="mod-grid">
        <div className="table-wrap">
          <table className="data" data-testid="staff">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Last sign-in</th>
                <th>Manage</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <tr key={s.id} className={s.active ? undefined : 'inactive'}>
                  <td>
                    <strong>{s.name}</strong>
                    <div className="sub">{s.email}</div>
                    {!s.active && <div className="sub">Deactivated</div>}
                    {s.active && s.mustChangePassword && <div className="sub">Has not chosen a password yet</div>}
                  </td>
                  <td>{ROLE_LABELS[s.role]}</td>
                  <td>{s.lastLoginAt ? formatLagos(s.lastLoginAt) : 'Never'}</td>
                  <td>{s.id === me.id ? <span className="sub">You</span> : <StaffRowActions id={s.id} active={s.active} role={s.role} roles={roles} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel">
          <h2>Add a staff member</h2>
          <NewStaffForm roles={roles} />
        </div>
      </div>
    </>
  )
}
