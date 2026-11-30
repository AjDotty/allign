'use client'

import { useRouter } from 'next/navigation'

export default function ShareButton({ playerId }: { playerId: string }) {
  const router = useRouter()
  return (
    <button
      type="button"
      onClick={() => router.push(`/reporting/${playerId}/parent-preview`)}
      style={{
        background: '#FFFFFF', color: '#111111',
        border: '1px solid #E5E7EB',
        borderRadius: '8px', padding: '8px 14px',
        fontSize: '13px', fontWeight: 500,
        cursor: 'pointer', fontFamily: 'inherit', outline: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      Send to parent
    </button>
  )
}
