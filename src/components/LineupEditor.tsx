'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/**
 * Edit a match's lineup at any time (before, during or after tagging): add squad players,
 * create a new player on the spot, remove players, and set position / minutes / team.
 * Changes save straight away. Removing a player keeps their tags (the name stays on them);
 * they just stop counting in VEI for this match.
 */

const POSITIONS = ['GK', 'DEF', 'MID', 'ATT'] as const

type LineupRow = {
  id: string
  player_id: string
  position_group: string
  team: string | null
  minutes_played: number | null
  name: string
  shirt_number: number | null
}
type RosterPlayer = { id: string; name: string; shirt_number: number | null; position_group: string | null }

export type LineupMatch = {
  id: string
  organisationId: string
  label: string               // "GMFB FC v De Zerbi Ball" / "vs Jericho"
  homeTeam?: string | null    // league fixtures: both teams in one lineup
  awayTeam?: string | null
  durationMinutes?: number | null
  ageGroup?: string | null
}

/** Opens the editor. Without onChanged, it refreshes the (server-rendered) page when closed. */
export function LineupButton({ match, onChanged, style }: { match: LineupMatch; onChanged?: () => void; style?: React.CSSProperties }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} style={style ?? defaultBtn}>Edit lineup</button>
      {open && <LineupEditor match={match} onClose={() => { setOpen(false); if (onChanged) onChanged(); else router.refresh() }} />}
    </>
  )
}

export default function LineupEditor({ match, onClose }: { match: LineupMatch; onClose: () => void }) {
  const supabase = useMemo(() => createClient(), [])
  const teams = match.homeTeam && match.awayTeam ? [match.homeTeam, match.awayTeam] : null
  const [rows, setRows] = useState<LineupRow[] | null>(null)
  const [roster, setRoster] = useState<RosterPlayer[]>([])
  const [tagCounts, setTagCounts] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [addTeam, setAddTeam] = useState<string | null>(teams?.[0] ?? null)
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newShirt, setNewShirt] = useState('')
  const [newPos, setNewPos] = useState<string>('MID')

  const load = useCallback(async () => {
    const [lu, ro, ev] = await Promise.all([
      supabase.from('match_lineups').select('id, player_id, position_group, team, minutes_played, players(name, shirt_number)').eq('match_id', match.id),
      supabase.from('players').select('id, name, shirt_number, position_group').eq('home_organisation_id', match.organisationId).order('name'),
      supabase.from('events').select('player_id').eq('match_id', match.id).not('player_id', 'is', null),
    ])
    if (lu.error) { setError(lu.error.message); setRows([]); return }
    setRows((lu.data ?? []).map(r => {
      const p = (Array.isArray(r.players) ? r.players[0] : r.players) as { name: string; shirt_number: number | null } | null
      return { id: r.id as string, player_id: r.player_id as string, position_group: r.position_group as string, team: (r.team as string) ?? null, minutes_played: r.minutes_played as number | null, name: p?.name ?? 'Unknown', shirt_number: p?.shirt_number ?? null }
    }))
    setRoster((ro.data ?? []) as RosterPlayer[])
    const counts: Record<string, number> = {}
    for (const e of ev.data ?? []) counts[e.player_id as string] = (counts[e.player_id as string] ?? 0) + 1
    setTagCounts(counts)
  }, [supabase, match.id, match.organisationId])

  useEffect(() => { void Promise.resolve().then(load) }, [load])

  // Keys stay inside the editor (so the tagger's shortcuts don't fire); Esc closes it.
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => { rootRef.current?.focus() }, [])

  async function run(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true); setError(null)
    const { error } = await fn()
    if (error) setError(error.message)
    await load()
    setBusy(false)
  }

  const inLineup = new Set((rows ?? []).map(r => r.player_id))
  const q = search.trim().toLowerCase()
  const candidates = roster.filter(p => !inLineup.has(p.id) && (!q || p.name.toLowerCase().includes(q) || String(p.shirt_number ?? '').startsWith(q)))

  function add(p: RosterPlayer) {
    return run(() => supabase.from('match_lineups').insert({
      match_id: match.id, player_id: p.id,
      position_group: p.position_group && (POSITIONS as readonly string[]).includes(p.position_group) ? p.position_group : 'MID',
      minutes_played: match.durationMinutes ?? null, started: true,
      ...(teams ? { team: addTeam ?? teams[0] } : {}),
    }))
  }

  async function createAndAdd(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    setBusy(true); setError(null)
    const shirt = newShirt.trim() ? Number(newShirt) : null
    const { data, error } = await supabase.from('players')
      .insert({ name, shirt_number: Number.isFinite(shirt) ? shirt : null, position_group: newPos, home_organisation_id: match.organisationId, age_group: match.ageGroup ?? null })
      .select('id, name, shirt_number, position_group').single()
    setBusy(false)
    if (error || !data) { setError(error?.message ?? 'Couldn’t create the player'); return }
    setNewName(''); setNewShirt('')
    await add(data as RosterPlayer)
  }

  function update(row: LineupRow, patch: Partial<Pick<LineupRow, 'position_group' | 'team' | 'minutes_played'>>) {
    setRows(rs => rs?.map(r => (r.id === row.id ? { ...r, ...patch } : r)) ?? rs)
    return run(() => supabase.from('match_lineups').update(patch).eq('id', row.id))
  }

  function remove(row: LineupRow) {
    if ((tagCounts[row.player_id] ?? 0) > 0 && confirmRemove !== row.id) { setConfirmRemove(row.id); return }
    setConfirmRemove(null)
    return run(() => supabase.from('match_lineups').delete().eq('id', row.id))
  }

  const groups: { title: string | null; rows: LineupRow[] }[] = teams
    ? [...teams.map(t => ({ title: t, rows: (rows ?? []).filter(r => r.team === t) })), { title: 'No team set', rows: (rows ?? []).filter(r => !r.team || !teams.includes(r.team)) }].filter(g => g.rows.length || g.title !== 'No team set')
    : [{ title: null, rows: rows ?? [] }]
  const byShirt = (a: LineupRow, b: LineupRow) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name)

  return (
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Edit lineup"
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose() } e.stopPropagation() }}
      style={{ outline: 'none', position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(17,17,17,0.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px', overflowY: 'auto', fontFamily: 'Inter, sans-serif' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{ width: 'min(760px, 100%)', background: '#fff', color: '#111', borderRadius: 14, boxShadow: '0 12px 40px rgba(0,0,0,0.25)', padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Lineup</h2>
          <span style={{ fontSize: 14, color: '#6B7280' }}>{match.label}</span>
          <span style={{ flex: 1 }} />
          {busy && <span style={{ fontSize: 12, color: '#9CA3AF' }}>Saving…</span>}
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', fontSize: 22, lineHeight: 1, color: '#9CA3AF', cursor: 'pointer' }}>×</button>
        </div>
        <p style={{ fontSize: 13, color: '#6B7280', margin: '0 0 16px' }}>
          Changes save straight away. Removing a player keeps their tags; they just won’t count in VEI for this match.
        </p>
        {error && <div style={{ background: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA', borderRadius: 8, padding: '8px 12px', fontSize: 13, marginBottom: 12 }}>{error}</div>}

        {rows === null ? <p style={{ fontSize: 13, color: '#9CA3AF' }}>Loading…</p> : (
          <div style={{ display: 'grid', gap: 14, marginBottom: 20 }}>
            {rows.length === 0 && <p style={{ fontSize: 13, color: '#9CA3AF', margin: 0 }}>No players in this lineup yet.</p>}
            {groups.map(g => (
              <div key={g.title ?? 'all'}>
                {g.title && <div style={label}>{g.title} · {g.rows.length}</div>}
                {[...g.rows].sort(byShirt).map(r => (
                  <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid #F3F4F6', fontSize: 14, flexWrap: 'wrap' }}>
                    <span style={{ width: 24, textAlign: 'right', color: '#9CA3AF', fontSize: 12 }}>{r.shirt_number ?? '—'}</span>
                    <span style={{ flex: '1 1 140px', minWidth: 0, fontWeight: 500 }}>
                      {r.name}
                      {tagCounts[r.player_id] ? <span style={{ color: '#9CA3AF', fontWeight: 400, fontSize: 12 }}> · {tagCounts[r.player_id]} tag{tagCounts[r.player_id] === 1 ? '' : 's'}</span> : null}
                    </span>
                    <div style={{ display: 'flex', gap: 3 }}>
                      {POSITIONS.map(p => (
                        <button key={p} type="button" disabled={busy} onClick={() => void update(r, { position_group: p })} style={pill(r.position_group === p)}>{p}</button>
                      ))}
                    </div>
                    {teams && (
                      <select value={r.team ?? ''} disabled={busy} onChange={e => void update(r, { team: e.target.value || null })} style={{ ...input, width: 140, padding: '4px 6px', fontSize: 12 }}>
                        <option value="">No team</option>
                        {teams.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    )}
                    <label style={{ fontSize: 12, color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <input type="number" min={0} max={200} value={r.minutes_played ?? ''} disabled={busy}
                        onChange={e => setRows(rs => rs?.map(x => (x.id === r.id ? { ...x, minutes_played: e.target.value === '' ? null : Number(e.target.value) } : x)) ?? rs)}
                        onBlur={e => void update(r, { minutes_played: e.target.value === '' ? null : Number(e.target.value) })}
                        style={{ ...input, width: 58, padding: '4px 6px', fontSize: 12 }} /> min
                    </label>
                    {confirmRemove === r.id ? (
                      <span style={{ fontSize: 12, color: '#92400E' }}>
                        Has {tagCounts[r.player_id]} tag{tagCounts[r.player_id] === 1 ? '' : 's'}.{' '}
                        <button type="button" onClick={() => void remove(r)} style={{ ...linkBtn, color: '#B91C1C' }}>Remove anyway</button>{' · '}
                        <button type="button" onClick={() => setConfirmRemove(null)} style={linkBtn}>Keep</button>
                      </span>
                    ) : (
                      <button type="button" disabled={busy} onClick={() => void remove(r)} aria-label={`Remove ${r.name}`} title="Remove from this match"
                        style={{ background: 'none', border: 'none', color: '#9CA3AF', fontSize: 18, lineHeight: 1, cursor: 'pointer', padding: '0 4px' }}>×</button>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        <div style={{ borderTop: '1px solid #E5E7EB', paddingTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
            <div style={{ ...label, marginBottom: 0 }}>Add players</div>
            {teams && (
              <span style={{ display: 'inline-flex', gap: 4, marginLeft: 'auto', alignItems: 'center', fontSize: 12, color: '#6B7280' }}>
                to
                {teams.map(t => <button key={t} type="button" onClick={() => setAddTeam(t)} style={pill(addTeam === t)}>{t}</button>)}
              </span>
            )}
          </div>
          <input placeholder="Search the squad by name or shirt number" value={search} onChange={e => setSearch(e.target.value)} style={{ ...input, width: '100%', marginBottom: 8 }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 150, overflowY: 'auto', marginBottom: 14 }}>
            {candidates.length === 0
              ? <span style={{ fontSize: 13, color: '#9CA3AF' }}>{roster.length ? 'Everyone in the squad is already in this lineup.' : 'No players in this workspace yet. Create one below.'}</span>
              : candidates.slice(0, 60).map(p => (
                <button key={p.id} type="button" disabled={busy} onClick={() => void add(p)} style={{ border: '1px solid #E5E7EB', background: '#fff', borderRadius: 9999, padding: '4px 10px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', color: '#111' }}>
                  + {p.shirt_number != null && <span style={{ color: '#9CA3AF' }}>{p.shirt_number} </span>}{p.name}
                </button>
              ))}
          </div>

          <form onSubmit={createAndAdd} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: '#6B7280' }}>New player:</span>
            <input required placeholder="Name" value={newName} onChange={e => setNewName(e.target.value)} style={{ ...input, flex: '2 1 160px' }} />
            <input placeholder="Shirt #" inputMode="numeric" value={newShirt} onChange={e => setNewShirt(e.target.value.replace(/\D/g, ''))} style={{ ...input, width: 70 }} />
            <div style={{ display: 'flex', gap: 3 }}>
              {POSITIONS.map(p => <button key={p} type="button" onClick={() => setNewPos(p)} style={pill(newPos === p)}>{p}</button>)}
            </div>
            <button type="submit" disabled={busy || !newName.trim()} style={primary(busy || !newName.trim())}>Create & add</button>
          </form>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" onClick={onClose} style={primary(false)}>Done</button>
        </div>
      </div>
    </div>
  )
}

const label: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }
const input: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 8, padding: '7px 10px', fontSize: 14, fontFamily: 'inherit', background: '#fff', color: '#111', boxSizing: 'border-box' }
const linkBtn: React.CSSProperties = { background: 'none', border: 'none', padding: 0, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit', color: 'inherit' }
const defaultBtn: React.CSSProperties = { background: '#fff', color: '#111', border: '1px solid #E5E7EB', borderRadius: 8, padding: '7px 12px', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }
function pill(on: boolean): React.CSSProperties {
  return { padding: '3px 9px', borderRadius: 9999, fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid #E5E7EB', background: on ? '#111' : '#fff', color: on ? '#fff' : '#111' }
}
function primary(disabled: boolean): React.CSSProperties {
  return { background: disabled ? '#9CA3AF' : '#111', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 16px', fontSize: 14, fontWeight: 500, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }
}
