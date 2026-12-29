import type { DayBlock } from '@/lib/timetable'

/** The whole TV day at a glance, one colour per programme. The list below says the same in words. */
export function DayStrip({ blocks }: { blocks: DayBlock[] }) {
  return (
    <div className="tt-strip" aria-hidden="true">
      <div>
        {blocks.map((b) => (
          <i key={b.id} title={b.name} style={{ flexGrow: (b.endsAt.getTime() - b.startsAt.getTime()) / 60_000, background: b.programme?.colour ?? 'var(--border-strong)' }} />
        ))}
      </div>
      <p>
        {['06:00', '12:00', '18:00', '00:00', '06:00'].map((h, i) => (
          <span key={i}>{h}</span>
        ))}
      </p>
    </div>
  )
}
