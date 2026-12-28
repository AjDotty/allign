'use client'

import { usePathname } from 'next/navigation'

const HIDDEN_PREFIXES = ['/login', '/signup', '/reporting/parents/', '/join/', '/auth/']

export default function MainWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const noSidebar = HIDDEN_PREFIXES.some(p =>
    p.endsWith('/') ? pathname.startsWith(p) : pathname === p
  )

  return (
    <main className={noSidebar ? 'app-main no-sidebar' : 'app-main'}>
      {children}
    </main>
  )
}
