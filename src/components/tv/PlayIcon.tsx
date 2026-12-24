export function PlayIcon({ size = 46 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#fff" />
      <path d="M26 20.5v23a1.6 1.6 0 002.5 1.3l17-11.5a1.6 1.6 0 000-2.6l-17-11.5a1.6 1.6 0 00-2.5 1.3z" fill="#0c0c10" />
    </svg>
  )
}
