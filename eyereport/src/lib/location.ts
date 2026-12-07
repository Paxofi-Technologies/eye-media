/**
 * How good a phone location is. A phone with GPS reports tens of metres; a laptop or a phone with location services
 * off guesses from the network and can be tens of kilometres out. Such a guess must not be treated as the spot
 * (no map pin, no street-level link): it only tells roughly which area.
 */
export const PRECISE_LOCATION_M = 1000

export function isPreciseLocation(accuracyM: number | null | undefined): boolean {
  return typeof accuracyM === 'number' && accuracyM > 0 && accuracyM <= PRECISE_LOCATION_M
}

/** "30 m", "1.5 km", "50 km". */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.max(1, Math.round(m))} m`
  const km = m / 1000
  return `${km < 10 ? Math.round(km * 10) / 10 : Math.round(km)} km`
}

/** Zoom for an OpenStreetMap link that shows the whole area the location could be in. */
export function mapZoomFor(accuracyM: number | null | undefined): number {
  if (isPreciseLocation(accuracyM)) return 17
  const m = accuracyM ?? 50_000
  if (m <= 5_000) return 13
  if (m <= 20_000) return 11
  return 9
}
