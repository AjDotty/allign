import { RATING_COLUMNS, matchRating } from '@/lib/vei/rating'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import ParentPreview from '../_components/ParentPreview'
import type { RadarDimension } from '@/app/performance/players/[id]/_components/RadarChart'

// ── Focus-to-event-type mapping ───────────────────────────────────────────────
const FOCUS_TO_EVENT: Record<string, string> = {
  finisher: 'shot',
  creator: 'pass',
  progressor: 'carry',
  disruptor: 'defensive_action',
  security: 'pass',
}

// ── Age group → tone tier ─────────────────────────────────────────────────────
// Handles both "U12" style and "Y9" style age groups.
// Y3–Y5 / U5–U10 → young; Y6–Y8 / U11–U14 → mid; Y9+ / U15+ → senior
function toneTier(ageGroup: string | null): 'young' | 'mid' | 'senior' {
  if (!ageGroup) return 'mid'
  const g = ageGroup.toLowerCase()
  const uMatch = g.match(/u(\d+)/)
  if (uMatch) {
    const n = parseInt(uMatch[1], 10)
    if (n <= 10) return 'young'
    if (n <= 14) return 'mid'
    return 'senior'
  }
  const yMatch = g.match(/y(\d+)/)
  if (yMatch) {
    const n = parseInt(yMatch[1], 10)
    if (n <= 5) return 'young'
    if (n <= 8) return 'mid'
    return 'senior'  // Y9 and above
  }
  return 'mid'
}

function toneInstruction(tier: 'young' | 'mid' | 'senior'): string {
  if (tier === 'young') return 'This is a young player (age 5–10). Use playful, simple language. Short sentences. Focus on fun and effort. Avoid football jargon entirely.'
  if (tier === 'mid') return 'This is a junior player (age 11–14). Use friendly but direct language. Short paragraphs. Mention specific skills but keep it accessible.'
  return 'This is an older youth player (age 15+). Use clear, honest language. You can reference specific tactical areas but still write for a parent, not a coach.'
}

export default async function ParentPreviewPage({
  params,
}: {
  params: Promise<{ playerId: string }>
}) {
  const { playerId } = await params

  // ── Auth ──────────────────────────────────────────────────────────────────────
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: member } = await supabase
    .from('members')
    .select('id')
    .eq('user_id', user.id)
    .single()

  const { data: orgMembership } = member
    ? await supabase
        .from('organisation_members')
        .select('organisation_id')
        .eq('member_id', member.id)
        .single()
    : { data: null }

  if (!orgMembership?.organisation_id) redirect('/reporting')
  const organisationId = orgMembership.organisation_id

  // ── Fetch data in parallel ────────────────────────────────────────────────────
  const [
    { data: player },
    { data: veiData },
    { data: profileRow },
    { data: allProfiles },
  ] = await Promise.all([
    supabase
      .from('players')
      .select('id, name, position_group, age_group')
      .eq('id', playerId)
      .single(),

    supabase
      .from('player_match_vei')
      .select(`match_id, vei_index, is_valid, ${RATING_COLUMNS}, matches(opponent, date)`)
      .eq('player_id', playerId),

    supabase
      .from('player_profiles')
      .select('finisher, creator, progressor, disruptor, security')
      .eq('player_id', playerId)
      .eq('organisation_id', organisationId)
      .maybeSingle(),

    supabase
      .from('player_profiles')
      .select('finisher, creator, progressor, disruptor, security, players(position_group)')
      .eq('organisation_id', organisationId),
  ])

  if (!player) redirect('/reporting')

  // ── Derive match data ─────────────────────────────────────────────────────────
  const sortedVei = [...(veiData ?? [])]
    .filter(r => r.is_valid && r.vei_index !== null)
    .sort((a, b) => {
      const aDate = ((Array.isArray(a.matches) ? a.matches[0] : a.matches) as any)?.date ?? ''
      const bDate = ((Array.isArray(b.matches) ? b.matches[0] : b.matches) as any)?.date ?? ''
      return bDate.localeCompare(aDate)
    })

  const lastMatch = sortedVei[0] ?? null
  const prevMatch = sortedVei[1] ?? null
  const veiChange = lastMatch && prevMatch
    ? matchRating(lastMatch) - matchRating(prevMatch)
    : null

  // ── Profile & org avg ─────────────────────────────────────────────────────────
  type DimKey = 'finisher' | 'creator' | 'progressor' | 'disruptor' | 'security'
  const DIMS: DimKey[] = ['finisher', 'creator', 'progressor', 'disruptor', 'security']
  const DIM_LABELS: Record<DimKey, string> = {
    finisher: 'Finisher', creator: 'Creator', progressor: 'Progressor',
    disruptor: 'Disruptor', security: 'Security',
  }

  const profile = profileRow ? (profileRow as Record<DimKey, number | null>) : null

  const positionGroup = player.position_group
  const samePositionProfiles = (allProfiles ?? []).filter(p => {
    const pg = ((Array.isArray(p.players) ? p.players[0] : p.players) as any)?.position_group
    return pg === positionGroup
  })

  let orgAvg: Record<DimKey, number> | null = null
  if (samePositionProfiles.length > 0) {
    const sums = DIMS.reduce((acc, dim) => {
      const vals = samePositionProfiles.map(p => p[dim]).filter((v): v is number => v !== null && v !== undefined)
      acc[dim] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
      return acc
    }, {} as Record<DimKey, number>)
    orgAvg = sums
  }

  let focusDim: DimKey | null = null
  let strongestDim: DimKey | null = null

  if (profile && orgAvg) {
    let minDiff = Infinity
    let maxDiff = -Infinity
    for (const dim of DIMS) {
      const pVal = profile[dim]
      if (pVal === null || pVal === undefined) continue
      const diff = pVal - orgAvg[dim]
      if (diff < minDiff) { minDiff = diff; focusDim = dim }
      if (diff > maxDiff) { maxDiff = diff; strongestDim = dim }
    }
    if (minDiff >= 0) focusDim = null
    if (maxDiff <= 0) strongestDim = null
  }

  // ── Radar data ────────────────────────────────────────────────────────────────
  const radarData: RadarDimension[] = profile
    ? DIMS.map(dim => ({
        dimension: DIM_LABELS[dim],
        value: Math.round((profile[dim] ?? 0) * 10),
        avg: Math.round((orgAvg?.[dim] ?? 0) * 10),
      }))
    : []

  // ── Match label ───────────────────────────────────────────────────────────────
  const lastMatchMeta = lastMatch
    ? ((Array.isArray(lastMatch.matches) ? lastMatch.matches[0] : lastMatch.matches) as any)
    : null

  const matchLabel = lastMatchMeta
    ? (() => {
        const d = new Date(lastMatchMeta.date + 'T00:00:00')
        const day = d.getDate()
        const month = d.toLocaleDateString('en-GB', { month: 'short' })
        return `vs ${lastMatchMeta.opponent} · ${day} ${month}`
      })()
    : 'No recent match'

  // ── Events for last match (clips + summary) ───────────────────────────────────
  interface EventRow {
    id: string
    event_type: string
    grade: number
    clip_url: string | null
    timestamp_seconds: number | null
  }

  let matchEvents: EventRow[] = []
  let eventSummary = 'No event data'

  if (lastMatch) {
    const { data: events } = await supabase
      .from('match_events')
      .select('id, event_type, grade, clip_url, timestamp_seconds')
      .eq('player_id', playerId)
      .eq('match_id', lastMatch.match_id)

    if (events && events.length > 0) {
      matchEvents = events as EventRow[]

      const byType: Record<string, number[]> = {}
      for (const ev of events) {
        if (!ev.event_type) continue
        if (!byType[ev.event_type]) byType[ev.event_type] = []
        if (ev.grade !== null && ev.grade !== undefined) byType[ev.event_type].push(ev.grade as number)
      }
      const parts = Object.entries(byType).map(([type, grades]) => {
        const count = grades.length
        const avg = count > 0 ? grades.reduce((a, b) => a + b, 0) / count : 0
        const sign = avg >= 0 ? '+' : ''
        return `${count} ${type}${count !== 1 ? 's' : ''} (avg grade ${sign}${avg.toFixed(1)})`
      })
      if (parts.length > 0) eventSummary = parts.join(', ')
    }
  }

  // ── Pick clips ────────────────────────────────────────────────────────────────
  interface ClipInfo {
    id: string
    clipUrl: string
    eventType: string
    grade: number
  }

  const eventsWithClip = matchEvents.filter(e => e.clip_url)

  // wellClip: highest grade event with a clip
  let wellClip: ClipInfo | null = null
  if (eventsWithClip.length > 0) {
    const best = eventsWithClip.reduce((a, b) => a.grade >= b.grade ? a : b)
    wellClip = { id: best.id, clipUrl: best.clip_url!, eventType: best.event_type, grade: best.grade }
  }

  // workOnClip: event matching focusDim event type, different from wellClip
  let workOnClip: ClipInfo | null = null
  if (focusDim) {
    const targetType = FOCUS_TO_EVENT[focusDim]
    const candidates = eventsWithClip.filter(e => e.event_type === targetType && e.id !== wellClip?.id)
    if (candidates.length > 0) {
      const best = candidates.reduce((a, b) => a.grade >= b.grade ? a : b)
      workOnClip = { id: best.id, clipUrl: best.clip_url!, eventType: best.event_type, grade: best.grade }
    }
  }

  // ── Derive allowed video host (for clip URL override validation) ─────────────
  // Use the hostname of any known clip so the coach can only paste URLs from the same host.
  let allowedVideoHost: string | null = null
  const firstClipUrl = wellClip?.clipUrl ?? workOnClip?.clipUrl ?? null
  if (firstClipUrl) {
    try { allowedVideoHost = new URL(firstClipUrl).hostname } catch {}
  }

  // ── Check cache (24h TTL) ─────────────────────────────────────────────────────
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  const { data: cachedReport } = await supabase
    .from('reports')
    .select('id, descriptions')
    .eq('player_id', playerId)
    .eq('organisation_id', organisationId)
    .order('generated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const cachedDraft = (cachedReport?.descriptions as any)?.parentDraft ?? null
  const cacheHit =
    cachedDraft &&
    cachedDraft.generatedAt &&
    new Date(cachedDraft.generatedAt) > new Date(oneDayAgo)

  const isApproved = !!(cachedReport?.descriptions as any)?.parentApproved

  // Load saved draft (coach's manual edits)
  const parentDraftSaved = (cachedReport?.descriptions as any)?.parentDraftSaved ?? null
  const savedDraft: { summary: string; wentWell: string; workOn: string; homeIdea: string } | null =
    parentDraftSaved
      ? {
          summary: parentDraftSaved.summary ?? '',
          wentWell: parentDraftSaved.wentWell ?? '',
          workOn: parentDraftSaved.workOn ?? '',
          homeIdea: parentDraftSaved.homeIdea ?? '',
        }
      : null

  let draft: { summary: string; wentWell: string; workOn: string; homeIdea: string } | null = null

  if (cacheHit) {
    draft = {
      summary: cachedDraft.summary,
      wentWell: cachedDraft.wentWell,
      workOn: cachedDraft.workOn,
      homeIdea: cachedDraft.homeIdea,
    }
  } else {
    // ── AI call ─────────────────────────────────────────────────────────────────
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (apiKey && lastMatch) {
      const vei = matchRating(lastMatch)
      let changeSuffix = ''
      if (veiChange !== null) {
        if (veiChange > 0.5) changeSuffix = ' (up from last game)'
        else if (veiChange < -0.5) changeSuffix = ' (down from last game)'
      }

      const tier = toneTier(player.age_group)
      const toneText = toneInstruction(tier)

      const userMessage = `Player: ${player.name}, ${player.position_group ?? 'Unknown position'}, ${player.age_group ?? 'Unknown'}
Last match: vs ${lastMatchMeta?.opponent ?? 'Unknown'} on ${lastMatchMeta?.date ?? 'unknown date'}
Performance score: ${vei.toFixed(1)}/10${changeSuffix}
Strongest area: ${strongestDim ?? 'not yet determined'}
Development area: ${focusDim ?? 'not yet determined'}
Events in this match: ${eventSummary}

Write four short sections:
- "summary": 2–3 warm sentences about how the player did in this match overall. Mention the opponent and approximate date (just say "recently" if unsure). No numbers.
- "wentWell": 2–3 sentences about what went particularly well. Be specific to their strongest area.
- "workOn": 2–3 sentences about one thing to develop, tied to their development area. Frame as an opportunity.
- "homeIdea": 1–2 sentences with a simple, fun activity to do at home related to the development area.

Return ONLY valid JSON, no markdown:
{"summary":"...","wentWell":"...","workOn":"...","homeIdea":"..."}`

      try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: 'claude-sonnet-4-6',
            max_tokens: 800,
            system: `You are a youth football coach writing a parent performance report after a match.

TONE: ${toneText} Write warmly and in plain English. Imagine writing to a parent who loves their child but may know nothing about football. No jargon, no technical terms, no statistics or numbers. Tell the story of how their child played.

NO-COMPARISON RULE: Never compare this player to other players, to squad rankings, or to any benchmark. Never say "better than", "above average", or any phrase that references other children. Focus only on this player's own performance and personal progress.`,
            messages: [{ role: 'user', content: userMessage }],
          }),
        })

        if (res.ok) {
          const data = await res.json()
          const text = (data.content as Array<{ type: string; text: string }>)
            .filter(b => b.type === 'text')
            .map(b => b.text)
            .join('')
          const clean = text.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim()
          const parsed = JSON.parse(clean)

          if (parsed.summary && parsed.wentWell && parsed.workOn && parsed.homeIdea) {
            draft = {
              summary: parsed.summary,
              wentWell: parsed.wentWell,
              workOn: parsed.workOn,
              homeIdea: parsed.homeIdea,
            }

            const parentDraft = { ...draft, generatedAt: new Date().toISOString() }

            if (cachedReport) {
              await supabase
                .from('reports')
                .update({
                  descriptions: { ...(cachedReport.descriptions as object), parentDraft },
                  generated_at: new Date().toISOString(),
                })
                .eq('id', cachedReport.id)
            } else {
              await supabase.from('reports').insert({
                player_id: playerId,
                organisation_id: organisationId,
                descriptions: { parentDraft },
                generated_at: new Date().toISOString(),
              })
            }
          }
        }
      } catch {
        draft = null
      }
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <div style={{ background: '#FFFFFF', minHeight: '100vh', fontFamily: 'Inter, sans-serif', padding: 'var(--page-pad, 32px)' }}>
      <div style={{ maxWidth: '680px', margin: '0 auto' }}>
        <div style={{ marginBottom: '24px' }}>
          <Link href={`/reporting/${playerId}`} style={{ fontSize: '13px', color: '#6B7280', textDecoration: 'none' }}>← Back to report</Link>
        </div>
        <div style={{ marginBottom: '28px' }}>
          <h1 style={{ fontSize: '22px', fontWeight: 700, color: '#111111', margin: '0 0 6px' }}>
            Parent report preview
          </h1>
          <div style={{ fontSize: '13px', color: '#6B7280' }}>
            {player.name} · {matchLabel}
          </div>
        </div>
        <ParentPreview
          playerName={player.name}
          matchLabel={matchLabel}
          playerId={playerId}
          organisationId={organisationId}
          draft={draft}
          savedDraft={savedDraft}
          vei={lastMatch ? matchRating(lastMatch) : null}
          veiChange={veiChange}
          radarData={radarData}
          wellClip={wellClip}
          workOnClip={workOnClip}
          isApproved={isApproved}
          allowedVideoHost={allowedVideoHost}
        />
      </div>
    </div>
  )
}
