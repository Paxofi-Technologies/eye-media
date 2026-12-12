'use client'

import { useActionState } from 'react'
import { login, type LoginState } from '@/app/actions'
import { Turnstile } from '@/components/Turnstile'
import type { TurnstileClient } from '@/lib/turnstile'

export function LoginForm({ next, turnstile }: { next: string; turnstile: TurnstileClient }) {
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
      <Turnstile config={turnstile} action="login" attempt={state} />
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Sending code…' : 'Email me a code'}
      </button>
    </form>
  )
}
