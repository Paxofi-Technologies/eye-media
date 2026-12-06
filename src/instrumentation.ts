/**
 * Runs once when the server starts. Background jobs that would otherwise need cron (not available on cPanel):
 * - the EyeReport callback outbox, every minute;
 * - the rejected-video clean-up (D22), 5 minutes after start and then every 6 hours.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const g = globalThis as { __eyeReportTimer?: NodeJS.Timeout; __eyeRetentionTimer?: NodeJS.Timeout }
  if (g.__eyeReportTimer) return
  const { processOutbox } = await import('./lib/eye-report-callback')
  g.__eyeReportTimer = setInterval(() => void processOutbox().catch(() => undefined), 60_000)
  g.__eyeReportTimer.unref()

  const { runRejectedRetention } = await import('./lib/retention-server')
  const retention = () => void runRejectedRetention().catch((e) => console.error('[retention] failed', e instanceof Error ? e.message : e))
  const first = Number(process.env.RETENTION_FIRST_RUN_MS ?? 5 * 60_000)
  setTimeout(retention, first).unref()
  g.__eyeRetentionTimer = setInterval(retention, 6 * 60 * 60_000)
  g.__eyeRetentionTimer.unref()
}
