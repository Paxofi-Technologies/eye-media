import { z } from 'zod'
import { FACT_KINDS } from '@/db/schema'
import { findCouncil, slugify, STATES } from './councils'
import { addMonths, lagosMonth, monthLabel } from './ratings'

/**
 * Council directory figures (SRS v1.3 FR-15, decision D41): chairman, population and monthly federal allocation.
 * Every figure has a source and an as-of date; old figures are shown as dated. Pure rules, safe in the browser.
 */
export type FactKind = (typeof FACT_KINDS)[number]

export const FACT_LABELS: Record<FactKind, string> = {
  chairman: 'Chairman',
  population: 'Population',
  allocation: 'Federal allocation (FAAC)',
}

export const FACT_HELP: Record<FactKind, string> = {
  chairman: 'Full name of the elected (or caretaker) chairman. Say “caretaker” in the name if so.',
  population: 'A whole number, e.g. a National Population Commission projection. Say which year in the source.',
  allocation: 'Gross amount in naira for one month, e.g. from the monthly FAAC report. Kobo are dropped.',
}

/** After this many days a figure is shown as possibly out of date. Allocations go by month instead. */
const STALE_DAYS: Record<Exclude<FactKind, 'allocation'>, number> = { chairman: 365, population: 3 * 365 }
const STALE_ALLOCATION_MONTHS = 3

const today = (now: Date) => new Date(now.getTime() + 60 * 60_000).toISOString().slice(0, 10)

/** Whether a figure is old enough to say so next to it. */
export function isDated(kind: FactKind, f: { asOf: string; period: string | null }, now = new Date()): boolean {
  if (kind === 'allocation') return !f.period || f.period < addMonths(lagosMonth(now), -STALE_ALLOCATION_MONTHS)
  const age = (Date.parse(today(now)) - Date.parse(f.asOf)) / 86_400_000
  return age > STALE_DAYS[kind]
}

/** 1234567890 → "₦1.23 billion"; 45600000 → "₦45.6 million". */
export function formatNaira(value: string | number): string {
  const n = Number(value)
  if (!Number.isFinite(n)) return String(value)
  const fmt = (x: number) => x.toLocaleString('en-NG', { maximumFractionDigits: 2 })
  if (n >= 1e9) return `₦${fmt(n / 1e9)} billion`
  if (n >= 1e6) return `₦${fmt(n / 1e6)} million`
  return `₦${Math.round(n).toLocaleString('en-NG')}`
}

export function formatFact(kind: FactKind, value: string): string {
  if (kind === 'population') return Number(value).toLocaleString('en-NG')
  if (kind === 'allocation') return formatNaira(value)
  return value
}

export function formatDate(asOf: string): string {
  const d = new Date(`${asOf}T12:00:00Z`)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export const describePeriod = (period: string | null) => (period ? monthLabel(period) : '')

const number = (max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/[₦,\s]|NGN/gi, ''))
    .refine((v) => /^\d+(\.\d+)?$/.test(v), `${label}: enter a number.`)
    .transform((v) => String(Math.round(Number(v))))
    .refine((v) => Number(v) <= max, `${label}: that number is too large.`)

/** One figure as typed by an editor or read from an import row. */
export function factSchema(now = new Date()) {
  const thisMonth = lagosMonth(now)
  return z
    .object({
      kind: z.enum(FACT_KINDS, { error: 'Choose what this figure is.' }),
      value: z.string().trim().min(1, 'Enter the figure.').max(200, 'Keep it under 200 characters.'),
      period: z.string().trim().default(''),
      asOf: z
        .string()
        .trim()
        .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v >= '1990-01-01', 'Enter the date as YYYY-MM-DD.')
        .refine((v) => v <= today(now), 'The date cannot be in the future.'),
      source: z.string().trim().min(3, 'Say where this comes from.').max(300, 'Keep the source under 300 characters.'),
      sourceUrl: z
        .string()
        .trim()
        .max(500)
        .default('')
        .refine((v) => v === '' || /^https?:\/\/[^\s]+$/.test(v), 'The link must start with http:// or https://.')
        .transform((v) => (v === '' ? null : v)),
    })
    .transform((v, ctx) => {
      let value = v.value
      if (v.kind === 'chairman') {
        if (value.length < 3) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter the full name.' })
      } else {
        const r = number(v.kind === 'population' ? 20_000_000 : 100_000_000_000, FACT_LABELS[v.kind]).safeParse(value)
        if (!r.success) {
          ctx.addIssue({ code: 'custom', path: ['value'], message: r.error.issues[0]!.message })
          return z.NEVER
        }
        value = r.data
      }
      let period: string | null = null
      if (v.kind === 'allocation') {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.period) || v.period > thisMonth) {
          ctx.addIssue({ code: 'custom', path: ['period'], message: 'Enter the month the allocation is for (YYYY-MM), not in the future.' })
          return z.NEVER
        }
        period = v.period
      }
      return { ...v, value, period }
    })
}

export type FactInput = z.output<ReturnType<typeof factSchema>>

/* --------------------------------- CSV import --------------------------------- */

export const IMPORT_COLUMNS = ['state', 'council', 'kind', 'value', 'period', 'as_of', 'source', 'source_url'] as const
export const MAX_IMPORT_ROWS = 3000

/** A small CSV reader: commas, double quotes with "" inside, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const s = text.replace(/^﻿/, '')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

export type ImportRow = FactInput & { state: string; council: string; line: number }

/** Reads an import file. Either every row is good, or nothing is imported and each problem is listed by line. */
export function readImport(text: string, now = new Date()): { rows: ImportRow[]; errors: string[] } {
  const all = parseCsv(text)
  const header = (all[0] ?? []).map((h) => h.trim().toLowerCase())
  const missing = IMPORT_COLUMNS.filter((c) => c !== 'source_url' && c !== 'period' && !header.includes(c))
  if (missing.length) return { rows: [], errors: [`The first line must name the columns: ${IMPORT_COLUMNS.join(', ')}. Missing: ${missing.join(', ')}.`] }
  const body = all.slice(1)
  if (!body.length) return { rows: [], errors: ['The file has no rows under the column names.'] }
  if (body.length > MAX_IMPORT_ROWS) return { rows: [], errors: [`At most ${MAX_IMPORT_ROWS} rows at a time; this file has ${body.length}.`] }
  const col = (r: string[], name: string) => (header.indexOf(name) >= 0 ? (r[header.indexOf(name)] ?? '').trim() : '')
  const schema = factSchema(now)
  const rows: ImportRow[] = []
  const errors: string[] = []
  body.forEach((r, i) => {
    const line = i + 2
    const stateIn = col(r, 'state')
    const st = STATES.find((s) => s.state.toLowerCase() === stateIn.toLowerCase() || s.slug === slugify(stateIn))
    const council = st ? findCouncil(st.state, slugify(col(r, 'council'))) : null
    if (!st) return void errors.push(`Line ${line}: unknown state “${stateIn}”.`)
    if (!council) return void errors.push(`Line ${line}: no local government “${col(r, 'council')}” in ${st.state}.`)
    const parsed = schema.safeParse({
      kind: col(r, 'kind').toLowerCase(),
      value: col(r, 'value'),
      period: col(r, 'period'),
      asOf: col(r, 'as_of'),
      source: col(r, 'source'),
      sourceUrl: col(r, 'source_url'),
    })
    if (!parsed.success) return void errors.push(`Line ${line}: ${parsed.error.issues.map((x) => x.message).join(' ')}`)
    rows.push({ ...parsed.data, state: council.state, council: council.slug, line })
  })
  return errors.length ? { rows: [], errors: errors.slice(0, 50).concat(errors.length > 50 ? [`…and ${errors.length - 50} more.`] : []) } : { rows, errors }
}
