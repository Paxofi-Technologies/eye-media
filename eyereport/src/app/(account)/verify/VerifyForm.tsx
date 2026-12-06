'use client'

import { useActionState } from 'react'
import { resend, verify, type VerifyState } from '../../actions'

const initial: VerifyState = { error: null, notice: null, expired: false }

export function VerifyForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(verify, initial)
  const [sent, resendAction, resending] = useActionState(resend, initial)
  return (
    <>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <form action={action}>
        <input type="hidden" name="next" value={next} />
        <div className="field">
          <label htmlFor="code">6-digit code</label>
          <input
            id="code"
            name="code"
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={9}
            required
            autoFocus
          />
        </div>
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? 'Checking…' : 'Continue'}
        </button>
      </form>
      <form action={resendAction} style={{ marginTop: 14 }}>
        {(sent.error || sent.notice) && (
          <p className={sent.error ? 'field-error' : 'field-hint'} role="status" style={{ margin: '0 0 8px' }}>
            {sent.error ?? sent.notice}
          </p>
        )}
        <button className="link-button" type="submit" disabled={resending}>
          {resending ? 'Sending…' : 'Send me a new code'}
        </button>
      </form>
    </>
  )
}
