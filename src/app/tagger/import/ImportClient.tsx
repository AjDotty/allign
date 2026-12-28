'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { convertFile, ERROR_WINDOW, teamFromFileName, toDbRow, type ImportResult } from '@/lib/tagger/livetag'
import { fmtTime, matchLabel, type TaggerMatch, type Venue } from '@/lib/tagger/types'

type Props = { matches: TaggerMatch[]; venues: Venue[]; orgName: string | null; initialMatchId: string | null; setupError: string | null }

/** One dropped file. `team` fills events that have no team in the file (e.g. a bibs / non-bibs split). */
type Upload = { key: string; name: string; text: string; team: string }

export default function ImportClient({ matches, venues, orgName, initialMatchId, setupError }: Props) {
  const supabase = useMemo(() => createClient(), [])
  const [uploads, setUploads] = useState<Upload[]>([])
  const [matchId, setMatchId] = useState(initialMatchId ?? '')
  const match = matches.find(m => m.id === matchId) ?? null
  const [venueId, setVenueId] = useState(match?.venue_id ?? '')
  const [windowS, setWindowS] = useState(ERROR_WINDOW)
  const [existing, setExisting] = useState<number | null>(null)
  const [replace, setReplace] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)

  // How many events the match already has (import replaces them, after confirmation).
  useEffect(() => {
    if (!matchId) return
    let cancelled = false
    supabase.from('events').select('id', { count: 'exact', head: true }).eq('match_id', matchId)
      .then(({ count, error }) => { if (!cancelled) setExisting(error ? null : (count ?? 0)) })
    return () => { cancelled = true }
  }, [matchId, supabase, done])

  const result = useMemo(() => mergeUploads(uploads, windowS), [uploads, windowS])

  async function pick(list: FileList | File[]) {
    const files = Array.from(list).filter(f => /\.(csv|xml)$/i.test(f.name))
    if (!files.length) { setError('Choose LiveTag CSV or XML files.'); return }
    setDone(null); setError(null)
    const added = await Promise.all(files.map(async f => ({ key: `${f.name}-${f.size}-${f.lastModified}`, name: f.name, text: await f.text(), team: teamFromFileName(f.name) })))
    setUploads(prev => [...prev.filter(p => !added.some(a => a.key === p.key)), ...added])
  }

  const teamOptions = [...new Set([match?.home_team, match?.away_team, orgName, match?.opponent].filter((t): t is string => !!t))]

  async function confirm() {
    if (!result || 'error' in result || !matchId) return
    setBusy(true); setError(null)
    const { data, error } = await supabase.rpc('import_match_events', {
      p_match_id: matchId,
      p_events: result.events.map(toDbRow),
      p_venue_id: venueId || null,
      p_replace: replace,
    })
    setBusy(false)
    if (error) { setError(error.message); return }
    setDone(Number(data))
  }

  const venue = venues.find(v => v.id === venueId) ?? null
  const ok = result && !('error' in result) ? result : null
  const needsReplace = (existing ?? 0) > 0
  const canImport = !!ok && ok.events.length > 0 && !!matchId && (!needsReplace || replace) && !busy && done === null

  return (
    <div style={{ background: '#FFFFFF', minHeight: '100vh', padding: 'var(--page-pad, 32px)', fontFamily: 'Inter, sans-serif', color: '#111' }}>
      <div style={{ maxWidth: 960, margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 20 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>Import tags</h1>
          <Link href={`/tagger${matchId ? `?match=${matchId}` : ''}`} style={{ fontSize: 13, color: '#6B7280' }}>← Back to tagger</Link>
        </div>

        {setupError && <Note tone="error">{setupError}</Note>}

        <div style={card}>
          <div style={label}>1 · Files (LiveTag CSV, or XML from LiveTag, Sportscode, Metrica, Nacsport)</div>
          <label
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); void pick(e.dataTransfer.files) }}
            style={{
              display: 'block', border: `2px dashed ${dragging ? '#111' : uploads.length ? '#22C55E' : '#E5E7EB'}`, borderRadius: 10,
              padding: '22px 16px', textAlign: 'center', cursor: 'pointer', fontSize: 13, color: '#6B7280',
            }}
          >
            <input type="file" multiple accept=".csv,.xml,text/csv,application/xml,text/xml" style={{ display: 'none' }} onChange={e => { if (e.target.files) void pick(e.target.files); e.target.value = '' }} />
            Drop one or more files here or <u style={{ color: '#111' }}>browse</u>. One file per team works too (e.g. bibs.xml + nonbibs.xml).
          </label>
          {uploads.length > 0 && (
            <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
              {uploads.map(u => (
                <div key={u.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, flexWrap: 'wrap' }}>
                  <span style={{ color: '#22C55E' }}>✓</span>
                  <span style={{ flex: '1 1 140px', minWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={u.name}>{u.name}</span>
                  <span style={{ color: '#9CA3AF', fontSize: 12 }}>Team for tags without one</span>
                  <input
                    list="import-teams"
                    value={u.team}
                    placeholder="none"
                    onChange={e => setUploads(us => us.map(x => (x.key === u.key ? { ...x, team: e.target.value } : x)))}
                    style={{ ...input, width: 180, padding: '5px 8px', fontSize: 13 }}
                  />
                  <button type="button" onClick={() => setUploads(us => us.filter(x => x.key !== u.key))} style={{ ...ghost, padding: '4px 8px', color: '#EF4444' }}>Remove</button>
                </div>
              ))}
              <datalist id="import-teams">{teamOptions.map(t => <option key={t} value={t} />)}</datalist>
            </div>
          )}

          <div className="one-col" style={{ display: 'grid', gridTemplateColumns: '2fr 2fr 1fr', gap: 12, marginTop: 16 }}>
            <div>
              <div style={label}>2 · Match</div>
              <select value={matchId} onChange={e => {
                const id = e.target.value
                setMatchId(id); setExisting(null); setReplace(false); setDone(null)
                setVenueId(matches.find(m => m.id === id)?.venue_id ?? '')
              }} style={input}>
                <option value="">Choose a match…</option>
                {matches.map(m => <option key={m.id} value={m.id}>{m.date ?? '—'} · {matchLabel(m)}</option>)}
              </select>
            </div>
            <div>
              <div style={label}>3 · Venue</div>
              <select value={venueId} onChange={e => setVenueId(e.target.value)} style={input}>
                <option value="">Keep the match’s venue</option>
                {venues.map(v => <option key={v.id} value={v.id}>{v.name} · {Number(v.length_m)}×{Number(v.width_m)} m{v.confirmed ? '' : ' (placeholder)'}</option>)}
              </select>
            </div>
            <div>
              <div style={label}>Error window (s)</div>
              <input type="number" min={0} step={0.5} value={windowS} onChange={e => setWindowS(Math.max(0, Number(e.target.value)))} style={input} />
            </div>
          </div>
          {venue && !venue.confirmed && (
            <p style={{ fontSize: 12, color: '#92400E', margin: '8px 0 0' }}>{venue.name} is a placeholder size until measured. Positions are stored on the 0–100 scale either way, so they don’t depend on it.</p>
          )}
        </div>

        {result && 'error' in result && <Note tone="error">{result.error}</Note>}

        {ok && (
          <div style={card}>
            <div style={label}>Preview</div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
              <Stat n={ok.stats.tags} label={`tags in ${uploads.length} file${uploads.length === 1 ? '' : 's'}`} />
              <Stat n={ok.stats.events} label="events to import" dark />
              <Stat n={ok.stats.errorsLinked} label="actions marked failed by an Error tag" />
              <Stat n={ok.stats.standaloneErrors} label="Errors kept on their own" warn={ok.stats.standaloneErrors > 0} />
              <Stat n={ok.stats.missingTeam} label="events with no team" warn={ok.stats.missingTeam > 0} />
              {ok.stats.skipped > 0 && <Stat n={ok.stats.skipped} label="rows skipped (no time)" warn />}
            </div>

            {ok.stats.missingTeam > 0 && (
              <Note tone="warn">Some tags have no team. Set a team for their file above, or import them as they are and set the team while reviewing (they’re flagged in the tagger).</Note>
            )}

            {ok.warnings.length > 0 && (
              <details style={{ marginBottom: 12 }} open={ok.warnings.length <= 15}>
                <summary style={{ fontSize: 13, cursor: 'pointer', color: '#92400E' }}>{ok.warnings.length} warning{ok.warnings.length === 1 ? '' : 's'} to review</summary>
                <ul style={{ fontSize: 12, color: '#6B7280', margin: '6px 0 0', paddingLeft: 18 }}>
                  {ok.warnings.map((w, i) => <li key={i}>{w.message}</li>)}
                </ul>
              </details>
            )}

            <div style={{ maxHeight: '45vh', overflowY: 'auto', border: '1px solid #E5E7EB', borderRadius: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr>
                    {['#', 'Time', 'Clip', 'Action', 'Team', 'Player', 'Result', 'Grade', 'Labels', 'Position', 'Notes'].map(h => (
                      <th key={h} style={{ position: 'sticky', top: 0, background: '#F9FAFB', textAlign: 'left', padding: '8px 10px', color: '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', fontSize: 10, letterSpacing: '0.05em', borderBottom: '1px solid #E5E7EB' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(showAll ? ok.events : ok.events.slice(0, 200)).map(e => (
                    <tr key={`${e._file}-${e._row}`} style={{ borderBottom: '1px solid #F3F4F6', background: e._standaloneError ? '#FEF2F2' : 'transparent' }}>
                      <td style={{ ...td, color: '#9CA3AF' }} title={e._file}>{uploads.length > 1 ? `${e._file?.replace(/\.[^.]+$/, '')} ` : ''}{e._row}</td>
                      <td style={{ ...td, fontVariantNumeric: 'tabular-nums' }}>{fmtTime(e.t)}</td>
                      <td style={{ ...td, color: '#9CA3AF', fontVariantNumeric: 'tabular-nums' }}>{e.clip_start}–{e.clip_end ?? ''}</td>
                      <td style={{ ...td, fontWeight: 600 }}>{e.action}</td>
                      <td style={{ ...td, color: e.team ? '#111' : '#EF4444' }}>{e.team ?? 'none'}</td>
                      <td style={td}>{e.player ?? ''}</td>
                      <td style={{ ...td, color: e.success === true ? '#22C55E' : e.success === false ? '#EF4444' : '#D1D5DB' }}>{e.success === true ? '✓' : e.success === false ? '✗' : '·'}</td>
                      <td style={td}>{e.grade ?? ''}</td>
                      <td style={td}>{e.labels.join(', ')}</td>
                      <td style={{ ...td, color: '#6B7280', fontVariantNumeric: 'tabular-nums' }}>{e.x !== null ? `${e.x}, ${e.y}` : ''}{e.end_x !== null ? ` → ${e.end_x}, ${e.end_y}` : ''}</td>
                      <td style={{ ...td, color: e._standaloneError ? '#B91C1C' : '#92400E' }}>
                        {e._standaloneError ? 'Error with no action before it' : e._linkedErrors ? `Error linked${e._linkedErrors > 1 ? ` ×${e._linkedErrors}` : ''}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!showAll && ok.events.length > 200 && (
                <button type="button" onClick={() => setShowAll(true)} style={{ ...ghost, margin: 10 }}>Show all {ok.events.length} rows</button>
              )}
            </div>
          </div>
        )}

        {ok && (
          <div style={card}>
            {needsReplace && done === null && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginBottom: 14, color: '#92400E' }}>
                <input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} />
                This match already has {existing} event{existing === 1 ? '' : 's'}. Replace them with this import.
              </label>
            )}
            {error && <Note tone="error">{error}</Note>}
            {done !== null ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>✓ Imported {done} events.</span>
                <Link href={`/tagger?match=${matchId}`} style={{ ...primary(false), textDecoration: 'none' }}>Open in tagger</Link>
              </div>
            ) : (
              <button type="button" disabled={!canImport} onClick={confirm} style={primary(!canImport)}>
                {busy ? 'Importing…' : !matchId ? 'Choose a match to import into' : `Import ${ok.events.length} events`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Convert each file on its own (Errors only link within a file, i.e. one team), then merge in time order. */
function mergeUploads(uploads: Upload[], windowS: number): ImportResult | { error: string } | null {
  if (!uploads.length) return null
  const merged: ImportResult = { events: [], warnings: [], stats: { tags: 0, events: 0, errorsLinked: 0, errorTagsFolded: 0, standaloneErrors: 0, skipped: 0, missingTeam: 0 } }
  for (const u of uploads) {
    let r: ImportResult
    try { r = convertFile(u.name, u.text, windowS) } catch (e) { return { error: `${u.name}: ${e instanceof Error ? e.message : String(e)}` } }
    const team = u.team.trim() || null
    for (const e of r.events) { e._file = u.name; if (!e.team && team) e.team = team }
    merged.events.push(...r.events)
    merged.warnings.push(...r.warnings.map(w => (uploads.length > 1 ? { ...w, message: `${u.name}: ${w.message}` } : w)))
    for (const k of Object.keys(merged.stats) as (keyof ImportResult['stats'])[]) merged.stats[k] += r.stats[k]
  }
  merged.events.sort((a, b) => a.t - b.t)
  merged.stats.missingTeam = merged.events.filter(e => !e.team).length
  return merged
}

function Stat({ n, label, dark, warn }: { n: number; label: string; dark?: boolean; warn?: boolean }) {
  return (
    <div style={{ border: '1px solid #E5E7EB', borderRadius: 10, padding: '10px 14px', minWidth: 120, background: dark ? '#111' : warn ? '#FFFBEB' : '#fff', color: dark ? '#fff' : '#111' }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>{n}</div>
      <div style={{ fontSize: 12, color: dark ? '#D1D5DB' : '#6B7280' }}>{label}</div>
    </div>
  )
}

function Note({ tone, children }: { tone: 'error' | 'warn'; children: React.ReactNode }) {
  return (
    <div style={{
      background: tone === 'error' ? '#FEF2F2' : '#FFFBEB', color: tone === 'error' ? '#991B1B' : '#92400E',
      border: `1px solid ${tone === 'error' ? '#FECACA' : '#FDE68A'}`, borderRadius: 8, padding: '8px 12px', fontSize: 13, marginBottom: 12,
    }}>{children}</div>
  )
}

const card: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 10, padding: 24, background: '#fff', marginBottom: 16 }
const label: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }
const input: React.CSSProperties = { width: '100%', border: '1px solid #E5E7EB', borderRadius: 8, padding: '8px 10px', fontSize: 14, fontFamily: 'inherit', background: '#fff' }
const td: React.CSSProperties = { padding: '6px 10px', whiteSpace: 'nowrap' }
const ghost: React.CSSProperties = { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }
function primary(disabled: boolean): React.CSSProperties {
  return { display: 'inline-block', background: disabled ? '#9CA3AF' : '#111', color: '#fff', border: 'none', borderRadius: 8, padding: '11px 24px', fontSize: 14, fontWeight: 500, cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }
}
