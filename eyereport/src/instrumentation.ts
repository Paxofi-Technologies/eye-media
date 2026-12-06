/** Runs once when the server starts. Background jobs that would otherwise need cron (not available on cPanel). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const g = globalThis as { __eyeReportCleanup?: NodeJS.Timeout }
  if (g.__eyeReportCleanup) return
  const { removeAbandonedUploads } = await import('./lib/cleanup-server')
  const run = () => void removeAbandonedUploads().catch((e) => console.error('[cleanup] failed', e instanceof Error ? e.message : e))
  setTimeout(run, 2 * 60_000).unref()
  g.__eyeReportCleanup = setInterval(run, 60 * 60_000)
  g.__eyeReportCleanup.unref()
}
