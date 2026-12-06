'use client'

import { useActionState } from 'react'
import { createStaff, updateStaff, type StaffFormState } from '../actions'

type RoleOption = { value: string; label: string; help: string }

function OneTimePassword({ email, password }: { email: string; password: string }) {
  return (
    <div className="alert alert-success" role="status" data-testid="temp-password">
      One-time password for <strong>{email}</strong>:
      <br />
      <span className="temp-password">{password}</span>
      <br />
      It is shown only now. They must choose their own password when they first sign in at /admin/login.
    </div>
  )
}

export function NewStaffForm({ roles }: { roles: RoleOption[] }) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(createStaff, {})
  const v = state.values ?? {}
  return (
    <form action={action}>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      {state.created && <OneTimePassword {...state.created} />}
      <div className="field">
        <label htmlFor="name">Name</label>
        <input id="name" name="name" required maxLength={120} defaultValue={v.name ?? ''} key={`n${v.name}`} />
      </div>
      <div className="field">
        <label htmlFor="staff-email">Work email</label>
        <input id="staff-email" name="email" type="email" required maxLength={254} defaultValue={v.email ?? ''} key={`e${v.email}`} />
      </div>
      <div className="field">
        <label htmlFor="role">Role</label>
        <select id="role" name="role" required defaultValue={v.role ?? 'moderator'}>
          {roles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}: {r.help}
            </option>
          ))}
        </select>
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Adding…' : 'Add staff member'}
      </button>
    </form>
  )
}

export function StaffRowActions({ id, active, role, roles }: { id: string; active: boolean; role: string; roles: RoleOption[] }) {
  const [state, action, pending] = useActionState<StaffFormState, FormData>(updateStaff, {})
  return (
    <div>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      {state.created && <OneTimePassword {...state.created} />}
      <div className="row-actions">
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="op" value="role" />
          <select name="role" defaultValue={role} aria-label="Role">
            {roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <button className="btn btn-ghost btn-sm" type="submit" disabled={pending}>
            Save role
          </button>
        </form>
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="op" value="reset" />
          <button className="btn btn-ghost btn-sm" type="submit" disabled={pending}>
            New one-time password
          </button>
        </form>
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="op" value={active ? 'deactivate' : 'reactivate'} />
          <button className={`btn btn-sm ${active ? 'btn-flag' : 'btn-ghost'}`} type="submit" disabled={pending}>
            {active ? 'Deactivate' : 'Reactivate'}
          </button>
        </form>
      </div>
    </div>
  )
}
