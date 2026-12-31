import { createClient } from '@/lib/supabase/server'
import { derive } from '@/lib/tagger/derive'
import { EVENT_COLUMNS, normaliseEvent, type TagEvent } from '@/lib/tagger/types'

const PAGE = 1000

/** Assists, passing pairs and possessions, worked out from the tags. */
export default async function PassingCard({ matchId }: { matchId: string }) {
  const supabase = await createClient()

  const events: TagEvent[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from('events').select(EVENT_COLUMNS.join(', '))
      .eq('match_id', matchId).order('t').order('id').range(from, from + PAGE - 1)
    if (error || !data) return null
    events.push(...(data as unknown as Record<string, unknown>[]).map(normaliseEvent))
    if (data.length < PAGE) break
  }
  if (events.length === 0) return null

  const d = derive(events)
  const names = new Map<string, string>()
  for (const e of events) if (e.player_id && e.player) names.set(e.player_id, e.player)
  const name = (id: string) => names.get(id) ?? id
  const total = d.possessions.reduce((n, p) => n + p.count, 0)

  const heading = { fontSize: '11px', color: '#9CA3AF', textTransform: 'uppercase' as const, letterSpacing: '0.07em', margin: '16px 0 6px' }
  const row = { display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '14px', color: '#111111', padding: '4px 0' }
  const list = (title: string, rows: { key: string; label: string; value: string }[]) => rows.length > 0 && (
    <>
      <div style={heading}>{title}</div>
      {rows.map(r => <div key={r.key} style={row}><span>{r.label}</span><span>{r.value}</span></div>)}
    </>
  )

  return (
    <div style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: 'var(--card-pad, 24px)', background: '#FFFFFF', marginTop: '16px' }}>
      <div style={{ fontSize: '16px', fontWeight: 600, color: '#111111' }}>Passing and possession</div>
      <div style={{ fontSize: '13px', color: '#6B7280', marginTop: '4px' }}>
        Estimated from the tags. A receiver was found for {d.passesWithReceiver} of {d.completedPasses} completed passes.
      </div>
      {list('Share of possessions', d.possessions.map(p => ({ key: p.team, label: p.team, value: `${Math.round(100 * p.count / total)}%` })))}
      {list('Assists', d.assists.map(a => ({ key: `${a.team}|${a.player}`, label: `${name(a.player)} (${a.team})`, value: String(a.count) })))}
      {list('Top passing pairs', d.links.slice(0, 8).map(l => ({ key: `${l.team}|${l.from}|${l.to}`, label: `${name(l.from)} → ${name(l.to)} (${l.team})`, value: String(l.count) })))}
    </div>
  )
}
