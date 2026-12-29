import { EyeGlyph } from '@/components/Logo'

/** The drawing on each programme's card. News, and programmes added by staff, get the Eye symbol on their own colour. */
const ART: Record<string, React.ReactNode> = {
  'morning-focus': (
    <>
      <circle cx="215" cy="142" r="118" fill="#ffd98a" opacity=".18"/>
      <circle cx="215" cy="142" r="86" fill="#ffd98a" opacity=".3"/>
      <circle cx="215" cy="142" r="56" fill="#ffe9b8"/>
      <path d="M0 142Q80 118 170 140T320 132V180H0Z" fill="#4a1802"/>
      <path d="M0 158Q110 140 200 160T320 154V180H0Z" fill="#2b0d00"/>
    </>
  ),
  'business-360': (
    <>
      <rect x="132" y="132" width="20" height="90" rx="3" fill="#fff" opacity="0.2"/>
      <rect x="162" y="106" width="20" height="90" rx="3" fill="#fff" opacity="0.31"/>
      <rect x="192" y="98" width="20" height="90" rx="3" fill="#fff" opacity="0.42"/>
      <rect x="222" y="72" width="20" height="90" rx="3" fill="#fff" opacity="0.53"/>
      <rect x="252" y="64" width="20" height="90" rx="3" fill="#fff" opacity="0.64"/>
      <rect x="282" y="38" width="20" height="90" rx="3" fill="#fff" opacity="0.75"/>
      <path d="M118 122L172 98L214 104L306 32" fill="none" stroke="#ffd34d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M284 30L308 29L305 53" fill="none" stroke="#ffd34d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/>
    </>
  ),
  'eye-sports': (
    <>
      <path d="M-20 0H18L-64 180H-116Z" fill="#fff" opacity=".06"/>
      <path d="M56 0H94L28 180H-24Z" fill="#fff" opacity=".06"/>
      <path d="M132 0H170L120 180H68Z" fill="#fff" opacity=".06"/>
      <path d="M208 0H246L212 180H160Z" fill="#fff" opacity=".06"/>
      <path d="M284 0H322L304 180H252Z" fill="#fff" opacity=".06"/>
      <circle cx="226" cy="92" r="62" fill="#fff"/>
      <path d="M226 64l27 20-10 31h-34l-10-31z" fill="#10241a"/>
      <path d="M226 64V31M253 84l31-10M243 115l19 27M209 115l-19 27M199 84l-31-10" stroke="#10241a" strokeWidth="5"/>
      <path d="M164 92a62 62 0 0 0 62 62 62 62 0 0 0 52-28 74 74 0 0 1-114-34z" fill="#0a3513" opacity=".22"/>
    </>
  ),
  'eye-entertainment': (
    <>
      <path d="M96 -10L150 190H290L130 -10Z" fill="#fff" opacity=".13"/>
      <path d="M300 -10L170 190H40L266 -10Z" fill="#fff" opacity=".1"/>
      <path d="M222 34l17 37 40 5-30 28 8 40-35-20-35 20 8-40-30-28 40-5z" fill="#ffd34d"/>
      <path d="M222 34l17 37 40 5-30 28 8 40-35-20z" fill="#f0a91c"/>
      <ellipse cx="222" cy="170" rx="96" ry="13" fill="#fff" opacity=".2"/>
    </>
  ),
  'young-and-connected': (
    <>
      <path d="M140 34h100a16 16 0 0 1 16 16v44a16 16 0 0 1-16 16h-62l-26 24v-24h-12a16 16 0 0 1-16-16V50a16 16 0 0 1 16-16z" fill="#fff"/>
      <path d="M206 82h78a14 14 0 0 1 14 14v36a14 14 0 0 1-14 14h-6v20l-22-20h-50a14 14 0 0 1-14-14V96a14 14 0 0 1 14-14z" fill="#22e0c2"/>
      <g fill="#5d4bf0">
      <circle cx="156" cy="66" r="7"/>
      <circle cx="180" cy="66" r="7"/>
      <circle cx="204" cy="66" r="7"/></g>
      <path d="M212 104h64M212 122h42" stroke="#0a4a44" strokeWidth="7" strokeLinecap="round"/>
    </>
  ),
  'world-discovery': (
    <>
      <circle cx="226" cy="90" r="68" fill="#8fd0ff"/>
      <path d="M176 52c18 2 20 18 38 14s8-22 24-26c26 6 44 24 52 44-20 4-30-8-42 4s6 26-10 34-26 34-40 28 2-28-14-38-22-14-24-26c2-14 8-26 16-34z" fill="#2f9a54"/>
      <path d="M226 22a68 68 0 0 1 0 136 90 90 0 0 0 0-136z" fill="#062a52" opacity=".28"/>
      <ellipse cx="226" cy="90" rx="100" ry="26" fill="none" stroke="#fff" strokeWidth="3" opacity=".75" transform="rotate(-18 226 90)"/>
    </>
  ),
  'eye-special': (
    <>
      <path d="M210 78L-10 150V210H60Z" fill="#fff" opacity=".07"/>
      <circle cx="222" cy="78" r="50" fill="#0c0d11" stroke="#fff" strokeWidth="9"/>
      <path d="M259 115l42 44" stroke="#fff" strokeWidth="16" strokeLinecap="round"/>
      <circle cx="222" cy="78" r="19" fill="#e10600"/>
      <path d="M190 66a36 36 0 0 1 24-22" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity=".7"/>
    </>
  ),
  'knowledge-hub': (
    <>
      <path d="M222 146C200 128 166 124 136 130V50C166 44 200 48 222 66Z" fill="#fff"/>
      <path d="M222 146c22-18 56-22 86-16V50c-30-6-64-2-86 16Z" fill="#c9eef4"/>
      <path d="M152 72c18-2 36 0 52 8M152 92c18-2 36 0 52 8M240 80c16-8 34-10 52-8M240 100c16-8 34-10 52-8" stroke="#0a6473" strokeWidth="5" strokeLinecap="round" fill="none"/>
      <circle cx="222" cy="26" r="12" fill="#ffd34d"/>
    </>
  ),
  'beyond-limits': (
    <>
      <circle cx="270" cy="46" r="20" fill="#ffd9a0"/>
      <path d="M60 180L148 74L190 118L236 40L330 180Z" fill="#6b220c"/>
      <path d="M236 40L330 180H222L250 104Z" fill="#451204"/>
      <path d="M236 40l-22 38 14-6 10 12 12-10 10 6z" fill="#fff"/>
      <path d="M236 40V12l24 8-24 9" fill="#e10600" stroke="#fff" strokeWidth="3" strokeLinejoin="round"/>
    </>
  ),
  'the-climate': (
    <>
      <path d="M160 134C140 70 190 26 292 24c4 88-40 130-112 118z" fill="#b9f0a5"/>
      <path d="M160 134C190 96 226 66 292 24c4 88-40 130-112 118z" fill="#7fd08a"/>
      <path d="M146 166C170 116 212 76 262 50" stroke="#0d3a35" strokeWidth="6" fill="none" strokeLinecap="round"/>
      <path d="M0 162q40-16 80 0t80 0 80 0 80 0v20H0z" fill="#0b4f63"/>
    </>
  ),
  'trending-today': (
    <>
      <path d="M64 150Q160 150 210 72" fill="none" stroke="#fff" strokeWidth="5" opacity="0.12" strokeLinecap="round"/>
      <path d="M84 142Q160 126 218 64" fill="none" stroke="#fff" strokeWidth="5" opacity="0.2" strokeLinecap="round"/>
      <path d="M104 134Q160 102 226 56" fill="none" stroke="#fff" strokeWidth="5" opacity="0.28" strokeLinecap="round"/>
      <path d="M124 126Q160 78 234 48" fill="none" stroke="#fff" strokeWidth="5" opacity="0.36" strokeLinecap="round"/>
      <path d="M120 152Q214 140 262 60" stroke="#fff" strokeWidth="17" fill="none" strokeLinecap="round"/>
      <path d="M220 58L280 28L284 96Z" fill="#fff" stroke="#fff" strokeWidth="8" strokeLinejoin="round"/>
    </>
  ),
  'around-the-world': (
    <>
      <g stroke="#fff" fill="none" strokeWidth="2.4" opacity=".55">
      <circle cx="222" cy="96" r="70"/>
      <ellipse cx="222" cy="96" rx="34" ry="70"/>
      <path d="M152 96h140M162 60h120M162 132h120M222 26v140"/></g>
      <path d="M112 146Q170 20 296 48" stroke="#ffd34d" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" fill="none"/>
      <path d="M300 50l-30-16 8 15-12 13z" fill="#ffd34d"/>
      <circle cx="112" cy="146" r="9" fill="#e10600" stroke="#fff" strokeWidth="3"/>
    </>
  ),
}

export function ProgrammeArt({ programme, className = '' }: { programme: { slug: string; colour: string }; className?: string }) {
  const art = ART[programme.slug]
  return (
    <span className={`programme-art${className ? ` ${className}` : ''}`} style={{ '--c': programme.colour } as React.CSSProperties} aria-hidden="true">
      {art ? (
        <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">
          {art}
        </svg>
      ) : (
        <span className="programme-art-eye">
          <EyeGlyph />
        </span>
      )}
    </span>
  )
}
