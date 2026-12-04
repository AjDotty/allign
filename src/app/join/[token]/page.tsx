'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Invite = { organisation_name: string; email: string; role: string; accepted: boolean }

const ROLE_LABEL: Record<string, string> = { tagger: 'Tagger', analyst: 'Analyst', coach: 'Coach', admin: 'Admin' }

/**
 * Invite link: /join/<token>. Shows which workspace it's for, then lets the invitee create an
 * account (email confirmation brings them back here) or sign in, and joins them to the workspace.
 */
export default function JoinPage() {
  const params = useParams()
  const token = typeof params?.token === 'string' ? params.token : ''
  const supabase = useMemo(() => createClient(), [])

  const [invite, setInvite] = useState<Invite | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [signedInAs, setSignedInAs] = useState<string | null | undefined>(undefined)
  const [mode, setMode] = useState<'signup' | 'signin'>('signup')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkEmail, setCheckEmail] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [{ data, error }, { data: { user } }] = await Promise.all([
        supabase.rpc('invite_info', { p_token: token }),
        supabase.auth.getUser(),
      ])
      if (cancelled) return
      const row = (data as Invite[] | null)?.[0]
      if (error || !row) setLoadError('This invite link isn’t valid. Ask for a new one.')
      else setInvite(row)
      const fromLink = new URLSearchParams(window.location.search).get('error') // e.g. an expired confirmation link
      if (fromLink) setError(fromLink)
      setSignedInAs(user?.email ?? null)
    })()
    return () => { cancelled = true }
  }, [supabase, token])

  const join = useCallback(async () => {
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('accept_invite', { p_token: token })
    if (error) { setError(error.message); setBusy(false); return }
    window.location.assign(invite?.role === 'tagger' ? '/tagger' : '/')
  }, [supabase, token, invite])

  async function signUp(e: React.FormEvent) {
    e.preventDefault()
    if (!invite) return
    setBusy(true); setError(null)
    const { data, error } = await supabase.auth.signUp({
      email: invite.email,
      password,
      options: {
        data: { name: name.trim() },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(`/join/${token}`)}`,
      },
    })
    if (error) { setError(error.message); setBusy(false); return }
    if (data.session) { await join(); return } // email confirmation is off
    setCheckEmail(true); setBusy(false)
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault()
    if (!invite) return
    setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: invite.email, password })
    if (error) { setError(error.message); setBusy(false); return }
    await join()
  }

  async function signOut() {
    await supabase.auth.signOut()
    setSignedInAs(null)
  }

  const sameEmail = !!invite && !!signedInAs && signedInAs.toLowerCase() === invite.email.toLowerCase()

  return (
    <div style={{ minHeight: '100vh', background: '#FFFFFF', fontFamily: 'Inter, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, color: '#111' }}>
      <div style={{ width: '100%', maxWidth: 400 }}>
        <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.5px', marginBottom: 32 }}>Allign</div>

        {loadError && <p style={{ fontSize: 14, color: '#991B1B' }}>{loadError}</p>}
        {!invite && !loadError && <p style={{ fontSize: 14, color: '#9CA3AF' }}>Loading invite…</p>}

        {invite && (
          <>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>Join {invite.organisation_name}</h1>
            <p style={{ fontSize: 14, color: '#6B7280', margin: '0 0 24px' }}>
              You’ve been invited as <strong style={{ color: '#111' }}>{ROLE_LABEL[invite.role] ?? invite.role}</strong> with {invite.email}.
              {invite.role === 'tagger' && ' You’ll be able to see matches and players, tag matches and send them for review.'}
            </p>

            {error && <div style={note('error')}>{error}</div>}

            {signedInAs === undefined ? null : sameEmail ? (
              <button type="button" disabled={busy} onClick={() => void join()} style={primary(busy)}>
                {busy ? 'Joining…' : `Join ${invite.organisation_name}`}
              </button>
            ) : signedInAs ? (
              <div style={note('warn')}>
                You’re signed in as {signedInAs}, but this invite is for {invite.email}.{' '}
                <button type="button" onClick={() => void signOut()} style={linkBtn}>Sign out</button> and continue.
              </div>
            ) : checkEmail ? (
              <div style={note('ok')}>
                Nearly there. We’ve sent a confirmation link to <strong>{invite.email}</strong>. Open it on this device and you’ll come straight back here to finish joining.
              </div>
            ) : (
              <form onSubmit={mode === 'signup' ? signUp : signIn}>
                {mode === 'signup' && (
                  <label style={lbl}>Your name
                    <input required value={name} onChange={e => setName(e.target.value)} style={input} autoComplete="name" />
                  </label>
                )}
                <label style={lbl}>Email
                  <input value={invite.email} readOnly style={{ ...input, background: '#F9FAFB', color: '#6B7280' }} />
                </label>
                <label style={lbl}>{mode === 'signup' ? 'Choose a password' : 'Password'}
                  <input required type="password" minLength={mode === 'signup' ? 8 : undefined} value={password} onChange={e => setPassword(e.target.value)} style={input}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
                </label>
                <button type="submit" disabled={busy} style={primary(busy)}>
                  {busy ? 'One moment…' : mode === 'signup' ? 'Create account and join' : 'Sign in and join'}
                </button>
                <p style={{ fontSize: 13, color: '#6B7280', marginTop: 16 }}>
                  {mode === 'signup' ? 'Already have an Allign account? ' : 'New to Allign? '}
                  <button type="button" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(null) }} style={linkBtn}>
                    {mode === 'signup' ? 'Sign in instead' : 'Create an account'}
                  </button>
                </p>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}

const lbl: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 500, color: '#374151', marginBottom: 14 }
const input: React.CSSProperties = { display: 'block', width: '100%', marginTop: 6, padding: '10px 12px', border: '1px solid #E5E7EB', borderRadius: 8, fontSize: 14, color: '#111', background: '#fff', fontFamily: 'inherit', boxSizing: 'border-box' }
const linkBtn: React.CSSProperties = { background: 'none', border: 'none', padding: 0, color: '#111', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }
function primary(disabled: boolean): React.CSSProperties {
  return { width: '100%', padding: '11px 16px', border: 'none', borderRadius: 8, background: disabled ? '#9CA3AF' : '#111', color: '#fff', fontSize: 14, fontWeight: 500, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }
}
function note(tone: 'error' | 'warn' | 'ok'): React.CSSProperties {
  const c = { error: ['#FEF2F2', '#991B1B', '#FECACA'], warn: ['#FFFBEB', '#92400E', '#FDE68A'], ok: ['#F0FDF4', '#166534', '#BBF7D0'] }[tone]
  return { background: c[0], color: c[1], border: `1px solid ${c[2]}`, borderRadius: 8, padding: '10px 12px', fontSize: 13, marginBottom: 16, lineHeight: 1.5 }
}
