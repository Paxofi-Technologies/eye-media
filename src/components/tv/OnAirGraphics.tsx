import { EyeGlyph } from '@/components/Logo'
import { logoWidthPerSize, tickerItems, type LogoSettings } from '@/lib/on-air'

/** The Eye TV logo in the corner of the picture. */
export function LogoBug({ logo, live, raised }: { logo: LogoSettings; live: boolean; raised?: boolean }) {
  return (
    <div className="oa-bug" data-look={logo.look} data-corner={logo.corner} data-raised={raised || undefined} style={{ '--oa-size': logo.size / 10, opacity: logo.opacity / 100 } as React.CSSProperties} data-testid="oa-logo">
      {logo.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo.image.url} alt="" style={{ width: `${logoWidthPerSize(logo.image) * 10}em` }} />
      ) : (
        <>
          <span className="oa-tile">
            <EyeGlyph />
          </span>
          <b>
            EYE <i>TV</i>
          </b>
        </>
      )}
      {live && <span className="oa-live">LIVE</span>}
    </div>
  )
}

export type Lower = { kicker: string; line1: string; line2: string | null; news: boolean }

/** A lower third in the approved "Studio" style. `on` false plays the leaving movement. */
export function LowerThird({ graphic, on, narrow }: { graphic: Lower; on: boolean; narrow?: boolean }) {
  const items = graphic.news ? tickerItems(graphic.line2) : []
  return (
    <div className={`oa-lower${on ? '' : ' oa-off'}${items.length ? ' oa-has-tick' : ''}${narrow ? ' oa-narrow' : ''}`} aria-hidden={!on} data-testid="oa-lower">
      <div className="oa-box">
        <div className="oa-side">
          <EyeGlyph />
        </div>
        <div className="oa-text">
          <div className="oa-kicker">{graphic.kicker}</div>
          <div className="oa-line1">{graphic.line1}</div>
          {!graphic.news && graphic.line2 && <div className="oa-line2">{graphic.line2}</div>}
        </div>
      </div>
      {items.length > 0 && (
        <div className="oa-tick">
          <b>Eye TV</b>
          {/* Two identical halves, so the movement repeats without a jump. Read out once. */}
          <div className="oa-tick-run" style={{ animationDuration: `${Math.max(18, items.join('').length * 0.32)}s` }}>
            {[0, 1].map((half) => (
              <span key={half} aria-hidden={half === 1}>
                {items.map((t, i) => (
                  <span key={i}>{t}</span>
                ))}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
