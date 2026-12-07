import { z } from 'zod'

/**
 * Monthly council ratings (SRS v1.3 FR-16, D39). Nine areas from the council functions in the Fourth Schedule of the
 * 1999 Constitution, each 1 to 5 stars or "Not sure". Pure logic, safe in the browser.
 */
export const AREAS = [
  { key: 'infrastructure', label: 'Roads, drainage and streetlights' },
  { key: 'health', label: 'Primary healthcare' },
  { key: 'water', label: 'Water supply' },
  { key: 'education', label: 'Primary education' },
  { key: 'sanitation', label: 'Sanitation and waste collection' },
  { key: 'agriculture', label: 'Support for farming' },
  { key: 'economy', label: 'Markets, motor parks and local trade' },
  { key: 'registration', label: 'Registering births, deaths and marriages' },
  { key: 'governance', label: 'Openness and how the council is run' },
] as const
export type AreaKey = (typeof AREAS)[number]['key']
export const AREA_KEYS = AREAS.map((a) => a.key) as AreaKey[]

/** A citizen rates at least this many areas, so a rating says something. */
export const MIN_AREAS_RATED = 3
/** Most people live and work in one or two councils; this stops one account rating the whole country. */
export const MAX_COUNCILS_PER_MONTH = 3
/** Default: a council's score shows once it has this many ratings in the period (owner may change it in settings). */
export const DEFAULT_RATING_THRESHOLD = 10

const LAGOS_OFFSET_MS = 60 * 60_000

/** "2026-12": the calendar month in Lagos. */
export function lagosMonth(at: Date = new Date()): string {
  return new Date(at.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 7)
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export const isMonth = (s: string | undefined): s is string => !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s)

const score = z
  .union([z.literal(''), z.literal('0'), z.coerce.number().int().min(1).max(5)])
  .nullable()
  .default(null)
  .transform((v) => (v === '' || v === '0' || v == null ? null : v))

export const ratingSchema = z
  .object({
    ...(Object.fromEntries(AREA_KEYS.map((k) => [k, score])) as Record<AreaKey, typeof score>),
    comment: z
      .string()
      .trim()
      .max(500, 'Keep your comment under 500 characters.')
      .default('')
      .transform((v) => (v === '' ? null : v)),
  })
  .superRefine((v, ctx) => {
    const rated = AREA_KEYS.filter((k) => v[k] != null).length
    if (rated < MIN_AREAS_RATED) ctx.addIssue({ code: 'custom', path: ['scores'], message: `Rate at least ${MIN_AREAS_RATED} areas. Choose "Not sure" for the others.` })
  })

export type RatingInput = z.output<typeof ratingSchema>

/** One rating's own average over the areas it rated. */
export function ratingMean(r: Partial<Record<AreaKey, number | null>>): number | null {
  const v = AREA_KEYS.map((k) => r[k]).filter((x): x is number => typeof x === 'number')
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

/** 3.456 → "3.5". */
export const formatScore = (n: number | null | undefined) => (n == null ? '–' : (Math.round(n * 10) / 10).toFixed(1))

/** The time spans scores and rankings are shown for. */
export const PERIODS = [
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
  { key: 'year', label: 'Last 12 months' },
] as const
export type PeriodKey = (typeof PERIODS)[number]['key']
export const isPeriod = (s: unknown): s is PeriodKey => PERIODS.some((p) => p.key === s)

/** The months a period covers, in Lagos time. "year" is this month and the 11 before it. */
export function periodMonths(period: PeriodKey, at: Date = new Date()): string[] {
  const now = lagosMonth(at)
  if (period === 'month') return [now]
  if (period === 'last') return [addMonths(now, -1)]
  return Array.from({ length: 12 }, (_, i) => addMonths(now, -i))
}
