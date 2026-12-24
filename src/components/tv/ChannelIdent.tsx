import { EyeGlyph } from '@/components/Logo'

/** The Eye TV station card, shown wherever the channel has no picture of its own. */
export function ChannelIdent() {
  return (
    <div className="ident" aria-hidden="true">
      <span className="ident-mark">
        <EyeGlyph />
      </span>
    </div>
  )
}
