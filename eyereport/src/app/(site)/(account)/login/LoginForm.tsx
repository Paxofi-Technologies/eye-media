'use client'

import { useActionState } from 'react'
import { login, type LoginState } from '@/app/actions'

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null, phone: '' })
  return (
    <form action={action}>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label htmlFor="phone">Phone number</label>
        <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} defaultValue={state.phone} />
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Sending code…' : 'Email me a code'}
      </button>
    </form>
  )
}
