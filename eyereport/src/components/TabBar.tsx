import { NavLink } from '@/components/NavLink'

const ICONS = {
  reports: 'M4 5h16v14H4zM8 9h8M8 13h8M8 16h4',
  map: 'M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  send: 'M12 5v14M5 12h14',
  councils: 'M4 21V9l8-6 8 6v12M9 21v-7h6v7M3 21h18',
  me: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
}

function Tab({ href, also, icon, label, send }: { href: string; also?: string; icon: keyof typeof ICONS; label: string; send?: boolean }) {
  return (
    <NavLink href={href} also={also} className={send ? 'tab-send' : undefined}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      <span>{label}</span>
    </NavLink>
  )
}

/** Phones: the main places, always within reach of a thumb. Bigger screens use the menu in the header. */
export function TabBar({ signedIn }: { signedIn: boolean }) {
  return (
    <nav className="tab-bar" aria-label="Quick menu">
      <Tab href="/feed" also="/r" icon="reports" label="Reports" />
      <Tab href="/map" icon="map" label="Map" />
      <Tab href="/new" icon="send" label="Send" send />
      <Tab href="/councils" icon="councils" label="Councils" />
      {signedIn ? <Tab href="/dashboard" also="/reports" icon="me" label="Mine" /> : <Tab href="/login" also="/join" icon="me" label="Sign in" />}
    </nav>
  )
}
