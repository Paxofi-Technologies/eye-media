'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { recordAudit } from '@/lib/audit'
import { FACT_LABELS, factSchema, formatFact, readImport } from '@/lib/council-facts'
import { addFact, importFacts, withdrawFact } from '@/lib/council-facts-data'
import { councilPath, findCouncil, stateBySlug } from '@/lib/councils'
import { authorize, NotAllowed } from '@/lib/staff-auth'

async function editor() {
  try {
    return await authorize('directory.edit')
  } catch (e) {
    if (e instanceof NotAllowed) redirect('/admin?denied=1')
    throw e
  }
}

function councilFrom(form: FormData) {
  const s = stateBySlug(String(form.get('stateSlug') ?? ''))
  return s ? findCouncil(s.state, String(form.get('council') ?? '')) : null
}

export type FactFormState = { error: string | null; fields: Record<string, string>; values: Record<string, string>; saved?: number }

/** An editor adds one figure for a council, with its source and date (D41). */
export async function saveFact(_prev: FactFormState, form: FormData): Promise<FactFormState> {
  const me = await editor()
  const values = Object.fromEntries(['kind', 'value', 'period', 'asOf', 'source', 'sourceUrl'].map((k) => [k, String(form.get(k) ?? '').slice(0, 600)]))
  const c = councilFrom(form)
  if (!c) return { error: 'That local government was not found.', fields: {}, values }
  const parsed = factSchema().safeParse(values)
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const i of parsed.error.issues) fields[String(i.path[0])] ??= i.message
    return { error: 'Please check the highlighted fields.', fields, values }
  }
  const v = parsed.data
  await addFact(me, c.state, c.slug, v)
  await recordAudit(
    me,
    'directory.fact_added',
    { type: 'council', id: `${c.state}/${c.slug}`, label: `${c.name}, ${c.state}` },
    `${FACT_LABELS[v.kind]}${v.period ? ` (${v.period})` : ''}: ${formatFact(v.kind, v.value)} · as of ${v.asOf} · ${v.source}`,
  )
  revalidatePath(councilPath(c))
  return { error: null, fields: {}, values: { kind: v.kind }, saved: Date.now() }
}

/** Withdraws a wrong figure; it stays in the history with the reason. */
export async function withdraw(form: FormData) {
  const me = await editor()
  const c = councilFrom(form)
  if (!c) redirect('/admin/councils')
  const back = (msg: string): never => redirect(`/admin/councils/${c!.stateSlug}/${c!.slug}?msg=${msg}`)
  const reason = String(form.get('reason') ?? '').trim().slice(0, 300)
  if (!reason) back('missing_reason')
  const row = await withdrawFact(String(form.get('id') ?? '').slice(0, 40), reason)
  if (!row || row.state !== c!.state || row.council !== c!.slug) back('gone')
  await recordAudit(
    me,
    'directory.fact_withdrawn',
    { type: 'council', id: `${c!.state}/${c!.slug}`, label: `${c!.name}, ${c!.state}` },
    `${FACT_LABELS[row!.kind]}${row!.period ? ` (${row!.period})` : ''}: ${formatFact(row!.kind, row!.value)} · ${reason}`,
  )
  back('withdrawn')
}

export type ImportState = { errors: string[]; imported?: number; councils?: number }

const MAX_BYTES = 2 * 1024 * 1024

/** Imports a CSV of figures. Every row is checked first; if any is wrong, nothing is saved. */
export async function importCsv(_prev: ImportState, form: FormData): Promise<ImportState> {
  const me = await editor()
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) return { errors: ['Choose a CSV file.'] }
  if (file.size > MAX_BYTES) return { errors: ['The file is larger than 2 MB. Split it into smaller files.'] }
  const { rows, errors } = readImport(await file.text())
  if (errors.length) return { errors }
  await importFacts(me, rows)
  const councils = new Set(rows.map((r) => `${r.state}/${r.council}`)).size
  await recordAudit(me, 'directory.imported', { type: 'council', id: null, label: file.name.slice(0, 150) }, `${rows.length} figure(s) for ${councils} local government(s)`)
  revalidatePath('/councils', 'layout')
  return { errors: [], imported: rows.length, councils }
}
