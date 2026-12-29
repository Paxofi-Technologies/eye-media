'use client'

import { useState, useTransition } from 'react'

/** A form that keeps what was typed when the server refuses it. The action redirects when it succeeds. */
export function KeepForm({ action, className, children }: { action: (form: FormData) => Promise<{ error: string }>; className?: string; children: React.ReactNode }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  return (
    <form
      className={className}
      onSubmit={(ev) => {
        ev.preventDefault()
        const data = new FormData(ev.currentTarget)
        start(async () => {
          const result = await action(data)
          setError(result?.error ?? null)
        })
      }}
    >
      <fieldset disabled={pending} className="keep-form">
        {children}
        {error && (
          <div className="alert alert-error" role="alert" style={{ marginTop: 14 }}>
            {error}
          </div>
        )}
      </fieldset>
    </form>
  )
}
