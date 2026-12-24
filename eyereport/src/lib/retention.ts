/**
 * How long EyeReport keeps things (D48). Owner decision, 24 Dec 2026: reports staff decided not to publish
 * (status Rejected) are deleted one year after that decision, with their photos, videos and messages. Everything
 * else is kept until the owner sets a period for it (D32).
 */
export const REJECTED_RETENTION_DAYS = 365

const DAY = 24 * 60 * 60_000

/** When a report rejected at this moment is deleted. */
export function rejectedDeleteAfter(decidedAt: Date): Date {
  return new Date(decidedAt.getTime() + REJECTED_RETENTION_DAYS * DAY)
}

/** Rejected reports decided before this moment are due for deletion. */
export function rejectedCutoff(now = new Date()): Date {
  return new Date(now.getTime() - REJECTED_RETENTION_DAYS * DAY)
}
