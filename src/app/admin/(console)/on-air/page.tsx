import type { Metadata } from 'next'
import Link from 'next/link'
import { BrandUpload } from '@/components/admin/BrandUpload'
import { LogoForm } from '@/components/admin/LogoForm'
import { OnAirPanel } from '@/components/admin/OnAirPanel'
import { Restricted } from '@/components/admin/Restricted'
import { requireStaff } from '@/lib/auth'
import { getBrand } from '@/lib/brand'
import { getChannel } from '@/lib/channel'
import { CHANNEL_SCOPE } from '@/lib/on-air'
import { canBurnLogo, listGraphics, logoOf } from '@/lib/on-air-server'
import { can } from '@/lib/rbac'

export const metadata: Metadata = { title: 'On-air graphics' }

export default async function OnAirPage() {
  const user = await requireStaff()
  if (!can(user.role, 'channel.manage')) {
    return <Restricted title="Not available for your role">Ask an editor or media manager to manage on-air graphics.</Restricted>
  }
  const [channel, brand, graphics] = await Promise.all([getChannel(), getBrand(), listGraphics(CHANNEL_SCOPE)])
  const { logoOn, logoLook, logoCorner, logoSize, logoOpacity, autoNowNext, burnLogo } = channel

  return (
    <>
      <div className="admin-topbar">
        <div>
          <h1>On-air graphics</h1>
          <div className="sub">Lower thirds for the Eye TV channel, and the logo on every broadcast. Lower thirds for a live event are on that event&apos;s own page.</div>
        </div>
        <Link className="btn btn-ghost" href="/tv/channel" target="_blank">
          View channel ↗
        </Link>
      </div>
      <div className="two-col">
        <OnAirPanel scope={CHANNEL_SCOPE} isEvent={false} live graphics={graphics} logo={logoOf(channel, brand.logo)} />
        <div>
          <LogoForm initial={{ logoOn, logoLook, logoCorner, logoSize, logoOpacity, autoNowNext, burnLogo }} canBurn={canBurnLogo()} image={brand.logo} />
          <BrandUpload brand={brand} />
        </div>
      </div>
    </>
  )
}
