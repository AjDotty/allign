'use client'

import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'

export type ViewType = 'coach' | 'player' | 'young'

export default function ViewSelector({
  playerId,
  current,
}: {
  playerId: string
  current: ViewType
}) {
  const router = useRouter()
  const pathname = usePathname()

  function setView(v: ViewType) {
    // Always explicit: in the Bala FC workspace the plain URL is the players' own page.
    router.push(`${pathname}?view=${v}`)
  }

  const pills: { id: ViewType; label: string }[] = [
    { id: 'coach',  label: 'Coach' },
    { id: 'player', label: 'Player' },
    { id: 'young',  label: 'Young player' },
  ]

  return (
    <div style={{ display: 'flex', gap: '6px', marginBottom: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '11px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.05em', marginRight: '2px' }}>
        View
      </span>
      {pills.map(p => (
        <button
          key={p.id}
          type="button"
          onClick={() => setView(p.id)}
          style={{
            padding: '4px 12px', borderRadius: '9999px',
            border: `1px solid ${current === p.id ? '#111111' : '#E5E7EB'}`,
            background: current === p.id ? '#111111' : '#FFFFFF',
            color: current === p.id ? '#FFFFFF' : '#6B7280',
            fontSize: '12px', fontWeight: 500,
            cursor: 'pointer', fontFamily: 'inherit',
            transition: 'all 0.1s',
          }}
        >
          {p.label}
        </button>
      ))}
      <Link
        href={`/performance/players/${playerId}/parent`}
        style={{
          padding: '4px 12px', borderRadius: '9999px',
          border: '1px solid #E5E7EB',
          background: '#FFFFFF', color: '#6B7280',
          fontSize: '12px', fontWeight: 500,
          textDecoration: 'none',
        }}
      >
        Parent report →
      </Link>
    </div>
  )
}
