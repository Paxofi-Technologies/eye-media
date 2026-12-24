const LAGOS = 'Africa/Lagos'

/** "7 Dec 2026, 14:30" in Lagos time. */
export function formatLagos(at: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(at)
}

/** "24 December 2027", in Lagos time. */
export function formatLagosDate(at: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: LAGOS, day: 'numeric', month: 'long', year: 'numeric' }).format(at)
}
