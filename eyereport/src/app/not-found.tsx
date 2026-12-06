import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="wrap" style={{ padding: '80px 24px', textAlign: 'center' }}>
      <h1 style={{ fontWeight: 800 }}>Page not found</h1>
      <p style={{ color: 'var(--fg-lo)' }}>The page you are looking for does not exist.</p>
      <Link className="btn btn-primary" href="/">
        Go to EyeReport
      </Link>
    </div>
  )
}
