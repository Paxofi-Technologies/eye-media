'use client'

import { useActionState } from 'react'
import { AREAS } from '@/lib/ratings'
import { rateCouncil, type RateFormState } from './actions'

const STARS = [
  ['1', '1 · Very poor'],
  ['2', '2 · Poor'],
  ['3', '3 · Fair'],
  ['4', '4 · Good'],
  ['5', '5 · Very good'],
  ['0', 'Not sure'],
] as const

export function RateForm({ stateSlug, council, initial, updating }: { stateSlug: string; council: string; initial: Record<string, string>; updating: boolean }) {
  const [state, action, pending] = useActionState<RateFormState, FormData>(rateCouncil, { error: null, values: initial })
  const v = state.values
  return (
    <form action={action} className="rate-form" data-testid="rate-form">
      <input type="hidden" name="stateSlug" value={stateSlug} />
      <input type="hidden" name="council" value={council} />
      {state.error && (
        <div className="alert alert-error" role="alert" data-testid="rate-error">
          {state.error}
        </div>
      )}
      {AREAS.map((a) => (
        <fieldset key={a.key} className="rate-row">
          <legend>{a.label}</legend>
          <div className="rate-choices">
            {STARS.map(([value, label]) => (
              <label key={value} className={value === '0' ? 'rate-choice rate-unsure' : 'rate-choice'}>
                <input type="radio" name={a.key} value={value} defaultChecked={(v[a.key] || '0') === value} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="field">
        <label htmlFor="comment">Comment (optional)</label>
        <textarea id="comment" name="comment" maxLength={500} rows={4} defaultValue={v.comment ?? ''} aria-describedby="comment-hint" />
        <div className="field-hint" id="comment-hint">
          Shown without your name once our team has checked it. Do not include anyone&apos;s phone number or address.
        </div>
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending} data-testid="rate-submit">
        {pending ? 'Saving…' : updating ? 'Update my rating' : 'Save my rating'}
      </button>
    </form>
  )
}
