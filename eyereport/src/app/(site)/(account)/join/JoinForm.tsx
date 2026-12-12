'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { Field } from '@/components/Field'
import { join, type JoinState } from '@/app/actions'
import { Turnstile } from '@/components/Turnstile'
import type { TurnstileClient } from '@/lib/turnstile'

const initial: JoinState = { error: null, fields: {}, values: { name: '', phone: '', email: '' } }

export function JoinForm({ turnstile }: { turnstile: TurnstileClient }) {
  const [state, action, pending] = useActionState(join, initial)
  const [edited, setEdited] = useState<{ for: JoinState; names: Set<string> }>({ for: state, names: new Set() })
  const fixed = edited.for === state ? edited.names : new Set<string>()
  const f = Object.fromEntries(Object.entries(state.fields).filter(([k]) => !fixed.has(k))) as JoinState['fields']
  const onEdit = (e: React.FormEvent<HTMLFormElement>) => {
    const name = (e.target as HTMLInputElement).name as keyof JoinState['fields']
    if (name && state.fields[name] && !fixed.has(name)) setEdited({ for: state, names: new Set([...fixed, name]) })
  }
  return (
    <form action={action} noValidate onInput={onEdit} onChange={onEdit}>
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      <Field id="name" label="Full name" error={f.name}>
        {(p) => <input {...p} name="name" autoComplete="name" required maxLength={120} defaultValue={state.values.name} />}
      </Field>
      <Field id="phone" label="Phone number" hint="You sign in with this number, e.g. 0803 123 4567." error={f.phone}>
        {(p) => <input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={30} defaultValue={state.values.phone} />}
      </Field>
      <Field id="email" label="Email" hint="We send your sign-in codes here." error={f.email}>
        {(p) => <input {...p} name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state.values.email} />}
      </Field>
      <div className="field">
        <label className="check" htmlFor="terms">
          <input id="terms" name="terms" type="checkbox" required aria-invalid={f.terms ? true : undefined} aria-describedby={f.terms ? 'terms-error' : undefined} />
          <span>
            I agree to the <Link href="/terms" target="_blank">EyeReport terms and privacy notice</Link>.
          </span>
        </label>
        {f.terms && (
          <div className="field-error" id="terms-error">
            {f.terms}
          </div>
        )}
      </div>
      <Turnstile config={turnstile} action="join" attempt={state} />
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Creating your account…' : 'Create account'}
      </button>
    </form>
  )
}
