'use client'

import { useActionState, useState } from 'react'
import { Field } from '@/components/Field'
import { FACT_HELP, FACT_LABELS, type FactKind } from '@/lib/council-facts'
import { importCsv, saveFact, type FactFormState, type ImportState } from './actions'

export function FactForm({ stateSlug, council, today }: { stateSlug: string; council: string; today: string }) {
  const [state, action, pending] = useActionState<FactFormState, FormData>(saveFact, { error: null, fields: {}, values: {} })
  const v = state.values
  const f = state.fields
  const [kind, setKind] = useState<FactKind>((v.kind as FactKind) || 'chairman')
  return (
    <form action={action} key={state.saved ?? 'form'} data-testid="fact-form" noValidate>
      <input type="hidden" name="stateSlug" value={stateSlug} />
      <input type="hidden" name="council" value={council} />
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}
      {state.saved && (
        <div className="alert alert-success" role="status" data-testid="fact-saved">
          Saved. It shows on the public page now.
        </div>
      )}
      <Field id="kind" label="What is it?" error={f.kind}>
        {(p) => (
          <select {...p} className="input" name="kind" value={kind} onChange={(e) => setKind(e.target.value as FactKind)}>
            {(Object.keys(FACT_LABELS) as FactKind[]).map((k) => (
              <option key={k} value={k}>
                {FACT_LABELS[k]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field id="value" label={kind === 'chairman' ? 'Name' : kind === 'population' ? 'Number of people' : 'Amount in naira'} hint={FACT_HELP[kind]} error={f.value}>
        {(p) => <input {...p} name="value" required maxLength={200} defaultValue={v.value ?? ''} inputMode={kind === 'chairman' ? 'text' : 'numeric'} />}
      </Field>
      {kind === 'allocation' && (
        <Field id="period" label="Month allocated" error={f.period}>
          {(p) => <input {...p} name="period" type="month" required max={today.slice(0, 7)} defaultValue={v.period ?? ''} />}
        </Field>
      )}
      <Field id="asOf" label={kind === 'allocation' ? 'Date published' : 'True as of (date)'} error={f.asOf}>
        {(p) => <input {...p} name="asOf" type="date" required max={today} defaultValue={v.asOf ?? today} />}
      </Field>
      <Field id="source" label="Source" hint="Official where possible, e.g. “FAAC report, October 2026”, “LASIEC results, July 2025”, “NPC projection for 2022”." error={f.source}>
        {(p) => <input {...p} name="source" required maxLength={300} defaultValue={v.source ?? ''} />}
      </Field>
      <Field id="sourceUrl" label="Link to the source (optional)" error={f.sourceUrl}>
        {(p) => <input {...p} name="sourceUrl" type="url" maxLength={500} defaultValue={v.sourceUrl ?? ''} placeholder="https://" />}
      </Field>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Add figure'}
      </button>
    </form>
  )
}

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, { errors: [] })
  return (
    <form action={action} data-testid="import-form">
      {state.errors.length > 0 && (
        <div className="alert alert-error" role="alert" data-testid="import-errors">
          <strong>Nothing was imported.</strong> Fix these lines and try again:
          <ul>
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {state.imported != null && (
        <div className="alert alert-success" role="status" data-testid="import-done">
          Imported {state.imported} figure{state.imported === 1 ? '' : 's'} for {state.councils} local government{state.councils === 1 ? '' : 's'}.
        </div>
      )}
      <div className="field">
        <label htmlFor="file">CSV file</label>
        <input id="file" name="file" type="file" accept=".csv,text/csv" required />
      </div>
      <button className="btn btn-primary" type="submit" disabled={pending} style={{ width: 'auto' }}>
        {pending ? 'Checking…' : 'Check and import'}
      </button>
    </form>
  )
}
