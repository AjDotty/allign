'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export type TeamMember = { id: string; role: string; name: string | null; email: string | null; isYou: boolean }
export type TeamInvite = { id: string; email: string; role: string; token: string; created_at: string; accepted_at: string | null }

const ROLES: { value: string; label: string; help: string }[] = [
  { value: 'tagger', label: 'Tagger', help: 'Matches, players and the tagger only. Tags and marks success / fail, then submits for review. No grades.' },
  { value: 'analyst', label: 'Analyst', help: 'Everything in this workspace, including grading and VEI. Gets review notifications.' },
  { value: 'coach', label: 'Coach', help: 'Everything in this workspace.' },
  { value: 'admin', label: 'Admin', help: 'Everything, and can invite people.' },
]
const ROLE_LABEL = Object.fromEntries(ROLES.map(r => [r.value, r.label])) as Record<string, string>

export default function TeamClient({ workspaceId, workspaceName, members, invites }: { workspaceId: string; workspaceName: string; members: TeamMember[]; invites: TeamInvite[] }) {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('tagger')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const link = (token: string) => `${typeof window === 'undefined' ? '' : window.location.origin}/join/${token}`

  async function createInvite(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const supabase = createClient()
    const { data, error } = await supabase.from('workspace_invites')
      .insert({ organisation_id: workspaceId, email: email.trim().toLowerCase(), role })
      .select('token').single()
    setBusy(false)
    if (error) { setError(error.message); return }
    setEmail('')
    await copy(data.token as string)
    router.refresh()
  }

  async function copy(token: string) {
    try { await navigator.clipboard.writeText(link(token)); setCopied(token) } catch { setCopied(null) }
  }

  async function revoke(id: string) {
    const supabase = createClient()
    const { error } = await supabase.from('workspace_invites').delete().eq('id', id)
    if (error) setError(error.message)
    router.refresh()
  }

  const pending = invites.filter(i => !i.accepted_at)

  return (
    <div style={{ background: '#FFFFFF', minHeight: '100vh', padding: 'var(--page-pad, 32px)', fontFamily: 'Inter, sans-serif', color: '#111' }}>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 4px' }}>Team</h1>
        <p style={{ fontSize: 14, color: '#6B7280', margin: '0 0 24px' }}>People in <strong style={{ color: '#111' }}>{workspaceName}</strong>. Invite links only work for the email address they’re made for.</p>

        <form onSubmit={createInvite} style={card}>
          <div style={label}>Invite someone</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input type="email" required placeholder="their@email.com" value={email} onChange={e => setEmail(e.target.value)} style={{ ...input, flex: '2 1 220px' }} />
            <select value={role} onChange={e => setRole(e.target.value)} style={{ ...input, flex: '1 1 140px' }}>
              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <button type="submit" disabled={busy} style={primary(busy)}>{busy ? 'Creating…' : 'Create invite link'}</button>
          </div>
          <p style={{ fontSize: 12, color: '#6B7280', margin: '8px 0 0' }}>{ROLES.find(r => r.value === role)?.help}</p>
          {error && <p style={{ fontSize: 13, color: '#991B1B', margin: '8px 0 0' }}>{error}</p>}
          <p style={{ fontSize: 12, color: '#9CA3AF', margin: '8px 0 0' }}>The link is copied for you to send (WhatsApp, text, email). They create a password, confirm their email, and land in {workspaceName}.</p>
        </form>

        {pending.length > 0 && (
          <div style={card}>
            <div style={label}>Waiting to join</div>
            {pending.map(i => (
              <div key={i.id} style={row}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{i.email} <span style={{ color: '#9CA3AF' }}>· {ROLE_LABEL[i.role] ?? i.role}</span></span>
                <button type="button" onClick={() => void copy(i.token)} style={ghost}>{copied === i.token ? 'Copied ✓' : 'Copy link'}</button>
                <button type="button" onClick={() => void revoke(i.id)} style={{ ...ghost, color: '#EF4444' }}>Revoke</button>
              </div>
            ))}
          </div>
        )}

        <div style={card}>
          <div style={label}>Members</div>
          {members.map(m => (
            <div key={m.id} style={row}>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <strong>{m.name ?? m.email ?? 'Unknown'}</strong>{m.isYou ? ' (you)' : ''}
                {m.email && m.name ? <span style={{ color: '#9CA3AF' }}> · {m.email}</span> : null}
              </span>
              <span style={{ fontSize: 12, background: m.role === 'tagger' ? '#EFF6FF' : '#F3F4F6', color: m.role === 'tagger' ? '#1E40AF' : '#374151', borderRadius: 9999, padding: '2px 10px' }}>
                {ROLE_LABEL[m.role] ?? m.role.replace('_', ' ')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const card: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 10, padding: 20, marginBottom: 16, background: '#fff' }
const label: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }
const input: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 8, padding: '9px 10px', fontSize: 14, fontFamily: 'inherit', background: '#fff', color: '#111' }
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid #F3F4F6', fontSize: 14 }
const ghost: React.CSSProperties = { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 8, padding: '5px 10px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }
function primary(disabled: boolean): React.CSSProperties {
  return { background: disabled ? '#9CA3AF' : '#111', color: '#fff', border: 'none', borderRadius: 8, padding: '9px 16px', fontSize: 14, fontWeight: 500, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }
}
