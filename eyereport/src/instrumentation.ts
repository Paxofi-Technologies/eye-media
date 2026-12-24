/** Runs once when the server starts. Background jobs that would otherwise need cron (not available on cPanel). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const g = globalThis as { __eyeReportCleanup?: NodeJS.Timeout }
  if (g.__eyeReportCleanup) return
  const { removeAbandonedUploads, removeExpiredRejectedReports } = await import('./lib/cleanup-server')
  const run = () =>
    void removeAbandonedUploads()
      .then(() => removeExpiredRejectedReports())
      .catch((e) => console.error('[cleanup] failed', e instanceof Error ? e.message : e))
  // CLEANUP_JOB_INTERVAL_MS is for the tests only.
  const cleanupEvery = Number(process.env.CLEANUP_JOB_INTERVAL_MS) || 60 * 60_000
  setTimeout(run, Math.min(2 * 60_000, cleanupEvery)).unref()
  g.__eyeReportCleanup = setInterval(run, cleanupEvery)
  g.__eyeReportCleanup.unref()

  // Eye TV hand-off (D47): sends published report videos and retries. Does nothing until it is set up.
  const { runHandoffs } = await import('./lib/eyetv-handoff')
  const every = Number(process.env.EYETV_JOB_INTERVAL_MS) || 30_000
  const handoffs = () => void runHandoffs().catch((e) => console.error('[eyetv] run failed', e instanceof Error ? e.message : e))
  setTimeout(handoffs, Math.min(every, 20_000)).unref()
  setInterval(handoffs, every).unref()
}
