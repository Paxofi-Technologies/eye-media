import 'server-only'
import { revalidatePath as nextRevalidatePath } from 'next/cache'
import { invalidatePublicData } from './data-cache'

/**
 * Next.js's revalidatePath, plus clearing the shared data cache. Every staff change and Mux webhook goes through
 * this, so the public site never shows cached data older than the change that was just made.
 */
export function revalidatePath(...args: Parameters<typeof nextRevalidatePath>) {
  invalidatePublicData()
  nextRevalidatePath(...args)
}
