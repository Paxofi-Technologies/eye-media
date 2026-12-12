'use client'

import { useActionState } from 'react'
import { staffLogin, type LoginState } from '../actions'
import { Turnstile } from '@/components/Turnstile'
import type { TurnstileClient } from '@/lib/turnstile'

export function StaffLoginForm({ next, turnstile }: { next: string; turnstile: TurnstileClient }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(staffLogin, {})
  return (
    <form action={action}>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state.email ?? ''} key={state.email} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <Turnstile config={turnstile} action="staff-login" attempt={state} />
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  )
}
