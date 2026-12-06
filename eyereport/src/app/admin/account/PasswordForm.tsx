'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { changePassword, type PasswordState } from '../actions'
import { MIN_PASSWORD } from '@/lib/password-rules'

export function PasswordForm({ first }: { first: boolean }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {})
  if (state.done) {
    return (
      <div className="alert alert-success" role="status" data-testid="password-done">
        Your password is changed. You have been signed out on other devices. <Link href="/admin">Go to the review queue</Link>
      </div>
    )
  }
  return (
    <form action={action}>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <div className="field">
        <label htmlFor="current">{first ? 'One-time password' : 'Current password'}</label>
        <input id="current" name="current" type="password" autoComplete="current-password" required />
      </div>
      <div className="field">
        <label htmlFor="password">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required aria-describedby="password-hint" />
        <div className="field-hint" id="password-hint">
          At least {MIN_PASSWORD} characters. A short sentence is easy to remember and hard to guess.
        </div>
      </div>
      <div className="field">
        <label htmlFor="confirm">New password again</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save password'}
      </button>
    </form>
  )
}
