import { NextResponse, type NextRequest } from 'next/server'
import { isHttps } from '@/lib/site'

const CITIZEN_COOKIES = ['eye_citizen', '__Host-eye_citizen']
const STAFF_COOKIES = ['eye_staff', '__Host-eye_staff']

// Read at runtime so one build serves staging and production.
// Only upgrade sub-resources / send HSTS when the site is actually served over HTTPS.
const HTTPS = isHttps()
// Search engines may index the site only when explicitly enabled (production). Staging stays hidden.
const INDEXING = process.env.SITE_INDEXING?.trim() === 'true'
// Tests point Mux at a local stand-in; uploads then go there.
// Tests point Turnstile at a local stand-in too.
const TURNSTILE_TEST_ORIGIN = process.env.TURNSTILE_SCRIPT_URL?.trim() ? ` ${new URL(process.env.TURNSTILE_SCRIPT_URL.trim()).origin}` : ''
const MUX_TEST_ORIGIN = process.env.MUX_API_BASE?.trim() ? ` ${new URL(process.env.MUX_API_BASE.trim()).origin}` : ''

function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV === 'development'
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // Inline style attributes cannot carry a nonce; style injection is low-risk compared to script.
    `style-src 'self' 'unsafe-inline'`,
    // The public map's tiles, fonts and icons come from OpenFreeMap (D29).
    // Video thumbnails (Mux), D42.
    `img-src 'self' data: blob: https://tiles.openfreemap.org https://image.mux.com`,
    `font-src 'self'`,
    // Mux: video segments (stream.mux.com) and the direct-upload target (Google Cloud Storage), D42.
    `connect-src 'self' https://tiles.openfreemap.org https://*.mux.com https://storage.googleapis.com${MUX_TEST_ORIGIN}${dev ? ' ws:' : ''}`,
    // Cloudflare Turnstile's check runs in a frame from challenges.cloudflare.com (D45); its script is added by our own
    // nonce-carrying code, which 'strict-dynamic' allows.
    `frame-src https://challenges.cloudflare.com${TURNSTILE_TEST_ORIGIN}`,
    `media-src 'self' blob: https://*.mux.com`,
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    HTTPS ? 'upgrade-insecure-requests' : '',
  ]
    .filter(Boolean)
    .join('; ')
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // Optimistic gate for account pages: every page still checks the session against the database.
  if (['/dashboard', '/new', '/reports'].some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    if (!CITIZEN_COOKIES.some((name) => request.cookies.has(name))) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = `?next=${encodeURIComponent(pathname + search)}`
      return NextResponse.redirect(url)
    }
  }

  // Same for the staff area: no staff cookie, straight to the staff sign-in.
  if ((pathname === '/admin' || pathname.startsWith('/admin/')) && pathname !== '/admin/login') {
    if (!STAFF_COOKIES.some((name) => request.cookies.has(name))) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/login'
      url.search = `?next=${encodeURIComponent(pathname + search)}`
      return NextResponse.redirect(url)
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const csp = contentSecurityPolicy(nonce)
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', csp)
  if (HTTPS) response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
  if (!INDEXING || ['/dashboard', '/new', '/reports', '/admin'].some((p) => pathname.startsWith(p))) response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return response
}

export const config = {
  matcher: [
    {
      source: '/((?!api|_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
}
