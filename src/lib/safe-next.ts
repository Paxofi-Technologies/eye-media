/** Where to go after signing in: only same-site admin paths. Blocks open redirects like //evil.com or /\evil.com. */
export function safeNext(value: unknown): string {
  const next = typeof value === 'string' ? value : ''
  return /^\/admin(\/[A-Za-z0-9/_?=&.-]*)?$/.test(next) && !next.includes('//') ? next : '/admin'
}
