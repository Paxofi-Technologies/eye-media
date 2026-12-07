import { LAGOS_LCDAS, STATE_COUNCILS, type Zone } from './councils-data'

/**
 * Local councils: the 774 LGAs and Lagos's LCDAs (SRS v1.3 FR-15, decision D38). A council is identified by its state
 * and a slug, e.g. Ogun + "ifo"; reports store that slug. Pure data, safe in the browser (the report form uses it).
 */
export type CouncilKind = 'lga' | 'lcda'
export type Council = { state: string; stateSlug: string; zone: Zone; slug: string; name: string; kind: CouncilKind; parent: string | null }

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export const COUNCILS: readonly Council[] = STATE_COUNCILS.flatMap((s) => {
  const stateSlug = slugify(s.state)
  const lgas = s.lgas.map((name): Council => ({ state: s.state, stateSlug, zone: s.zone, slug: slugify(name), name, kind: 'lga', parent: null }))
  const lcdas =
    s.state === 'Lagos'
      ? LAGOS_LCDAS.map(([name, parent]): Council => ({ state: s.state, stateSlug, zone: s.zone, slug: slugify(name), name, kind: 'lcda', parent: slugify(parent) }))
      : []
  return [...lgas, ...lcdas].sort((a, b) => a.name.localeCompare(b.name))
})

export const STATES = STATE_COUNCILS.map((s) => ({ state: s.state, slug: slugify(s.state), zone: s.zone }))

const byKey = new Map(COUNCILS.map((c) => [`${c.state}|${c.slug}`, c]))

export function councilsIn(state: string): Council[] {
  return COUNCILS.filter((c) => c.state === state)
}

export function findCouncil(state: string, slug: string | null | undefined): Council | null {
  return slug ? (byKey.get(`${state}|${slug}`) ?? null) : null
}

export function stateBySlug(slug: string) {
  return STATES.find((s) => s.slug === slug) ?? null
}

/** The LCDAs created from an LGA (Lagos only). */
export function lcdasOf(c: Council): Council[] {
  return c.kind === 'lga' ? COUNCILS.filter((x) => x.state === c.state && x.parent === c.slug) : []
}

/** "Ikosi-Isheri LCDA (Kosofe)", "Ifo LGA". */
export function councilLabel(c: Council): string {
  if (c.kind === 'lga') return `${c.name} LGA`
  const parent = findCouncil(c.state, c.parent)
  return `${c.name} LCDA${parent ? ` (${parent.name})` : ''}`
}

export function councilPath(c: Pick<Council, 'stateSlug' | 'slug'>): string {
  return `/councils/${c.stateSlug}/${c.slug}`
}

/**
 * The council a free-text area names, for reports sent before the council list existed ("IFO", "Eti Osa", "Ifo LGA").
 * Null when it names none, or more than one.
 */
export function matchCouncil(state: string, area: string | null | undefined): Council | null {
  if (!area) return null
  const key = slugify(area.replace(/\b(lga|lcda|local government( area)?|local council development area)\b/gi, ''))
  if (!key) return null
  return findCouncil(state, key)
}
