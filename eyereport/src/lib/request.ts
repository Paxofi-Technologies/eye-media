import 'server-only'
import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { pickClientIp } from './client-ip'

/** The visitor's address, for rate limits only (see client-ip.ts for which headers are trusted). */
export async function clientIp(): Promise<string> {
  const h = await headers()
  return pickClientIp((n) => h.get(n), process.env.TRUSTED_IP_HEADER).ip
}

/** Addresses are only ever kept hashed with a server secret. */
export function hashIp(ip: string) {
  return createHash('sha256').update(`${process.env.IP_HASH_SECRET ?? ''}:${ip}`).digest('hex')
}
