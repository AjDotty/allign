import { RATING_COLUMNS, matchRating } from '@/lib/vei/rating'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import ParentReport from '../_components/ParentReport'

function mean(arr: number[]): number {
  if (arr.length === 0) return 0
  return arr.reduce((a, b) => a + b, 0) / arr.length
}

function formatMatchLabel(opponent: string, date: string): string {
  const d = new Date(date + 'T00:00:00')
  const day = d.getDate()
  const month = d.toLocaleDateString('en-GB', { month: 'short' })
  return `vs ${opponent} · ${day} ${month}`
}

function veiSentence(firstName: string, vei: number): string {
  // 3–10 match rating: 6.0 is a neutral game.
  if (vei >= 8)   return `Excellent game from ${firstName} — one of their best performances this season.`
  if (vei >= 7)   return `Good game from ${firstName} — involved in plenty of positive moments.`
  if (vei >= 6)   return `Solid game from ${firstName} — a decent contribution with some good moments.`
  if (vei >= 5)   return `${firstName} had a decent game with some encouraging moments throughout.`
  return `A quieter game for ${firstName} — these happen and there's plenty to build on.`
}

function changeLine(change: number): string {
  if (change > 1)    return `A step up from last time — real progress.`
  if (change > 0.3)  return `Better than last game.`
  if (change > -0.3) return `Similar level to last time.`
  if (change > -1)   return `Slightly down from last game — nothing to worry about.`
  return `Down from last time — ups and downs are a normal part of development.`
}

const HOME_IDEAS: Record<string, { title: string; text: string }> = {
  Finisher:   { title: 'Sharpen finishing',        text: 'Take turns as goalkeeper and shooter — 10 minutes, both feet.' },
  Creator:    { title: 'Read the game',             text: 'Watch a match together and spot the passes that led to chances.' },
  Progressor: { title: 'Carry with confidence',     text: 'Try keep-ball in a small space, focusing on moving forwards.' },
  Disruptor:  { title: 'Win the ball back',         text: 'Be patient when defending — stay on your feet and wait for the right moment.' },
  Security:   { title: 'Keep the ball',             text: 'Pass against a wall with both feet — clean and controlled every time.' },
}

const FOCUS_TO_EVENT: Record<string, string> = {
  Finisher:   'shot',
  Creator:    'pass',
  Progressor: 'carry',
  Disruptor:  'defensive_action',
  Security:   'pass',
}

const EVENT_FRIENDLY: Record<string, string> = {
  pass:             'passing',
  shot:             'shooting',
  carry:            'ball carrying',
  dribble:          'dribbling',
  defensive_action: 'defensive work',
}

export default async function ParentReportPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: playerId } = await params
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: member } = await supabase
    .from('members').select('id').eq('user_id', user.id).single()

  const { data: orgMembership } = member
    ? await supabase.from('organisation_members')
        .select('organisation_id').eq('member_id', member.id).single()
    : { data: null }

  if (!orgMembership?.organisation_id) redirect('/performance/players')
  const organisationId = orgMembership.organisation_id

  const { data: player } = await supabase
    .from('players')
    .select('id, name, position_group')
    .eq('id', playerId)
    .single()

  if (!player) redirect('/performance/players')

  const { data: veiData } = await supabase
    .from('player_match_vei')
    .select(`match_id, vei_index, is_valid, ${RATING_COLUMNS}, matches(opponent, date)`)
    .eq('player_id', playerId)

  const { data: profileRow } = await supabase
    .from('player_profiles')
    .select('finisher, creator, progressor, disruptor, security')
    .eq('player_id', playerId)
    .eq('organisation_id', organisationId)
    .single()

  const { data: allProfilesData } = await supabase
    .from('player_profiles')
    .select('finisher, creator, progressor, disruptor, security, players(position_group)')
    .eq('organisation_id', organisationId)

  // Sort valid VEI rows by date descending
  const veiRows = (veiData ?? []).flatMap(row => {
    const mArr = Array.isArray(row.matches) ? row.matches : row.matches ? [row.matches] : []
    const m = (mArr[0] as any) ?? null
    if (!m || !row.is_valid || row.vei_index === null) return []
    return [{ matchId: row.match_id as string, vei: matchRating(row), opponent: m.opponent as string, date: m.date as string }]
  }).sort((a, b) => b.date.localeCompare(a.date))

  const lastMatch = veiRows[0] ?? null
  const prevMatch = veiRows[1] ?? null

  // Fetch events for last complete match only
  const { data: eventsData } = lastMatch ? await supabase
    .from('match_events')
    .select('id, event_type, grade, clip_url')
    .eq('player_id', playerId)
    .eq('match_id', lastMatch.matchId)
    : { data: null }

  // Profile
  const profile = profileRow
    ? { finisher: profileRow.finisher ?? 0, creator: profileRow.creator ?? 0, progressor: profileRow.progressor ?? 0, disruptor: profileRow.disruptor ?? 0, security: profileRow.security ?? 0 }
    : null

  // Org avg for position group
  const posGroupProfiles = (allProfilesData ?? []).filter(p => {
    const arr = Array.isArray(p.players) ? p.players : p.players ? [p.players] : []
    return (arr[0] as any)?.position_group === player.position_group
  })
  const orgAvg = posGroupProfiles.length > 0
    ? {
        finisher:   mean(posGroupProfiles.map(p => p.finisher ?? 0)),
        creator:    mean(posGroupProfiles.map(p => p.creator ?? 0)),
        progressor: mean(posGroupProfiles.map(p => p.progressor ?? 0)),
        disruptor:  mean(posGroupProfiles.map(p => p.disruptor ?? 0)),
        security:   mean(posGroupProfiles.map(p => p.security ?? 0)),
      }
    : null

  // Radar data
  const radarData = profile && orgAvg ? [
    { dimension: 'Finisher',   value: profile.finisher,   avg: orgAvg.finisher },
    { dimension: 'Creator',    value: profile.creator,    avg: orgAvg.creator },
    { dimension: 'Progressor', value: profile.progressor, avg: orgAvg.progressor },
    { dimension: 'Disruptor',  value: profile.disruptor,  avg: orgAvg.disruptor },
    { dimension: 'Security',   value: profile.security,   avg: orgAvg.security },
  ] : []

  // Focus dimension: most negative diff vs avg
  let focusDimension: string | null = null
  if (profile && orgAvg) {
    const diffs = [
      { name: 'Finisher',   diff: profile.finisher   - orgAvg.finisher },
      { name: 'Creator',    diff: profile.creator    - orgAvg.creator },
      { name: 'Progressor', diff: profile.progressor - orgAvg.progressor },
      { name: 'Disruptor',  diff: profile.disruptor  - orgAvg.disruptor },
      { name: 'Security',   diff: profile.security   - orgAvg.security },
    ]
    const worst = diffs.reduce((b, c) => c.diff < b.diff ? c : b)
    if (worst.diff < 0) focusDimension = worst.name
  }

  // Clips
  const eventsWithClips = (eventsData ?? [])
    .filter(e => !!(e as any).clip_url)
    .sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0))

  const wellEventRaw = eventsWithClips[0] ?? null
  const wellClip = wellEventRaw
    ? {
        url: (wellEventRaw as any).clip_url as string,
        label: (() => {
          const g = wellEventRaw.grade ?? 0
          const ft = EVENT_FRIENDLY[wellEventRaw.event_type] ?? wellEventRaw.event_type
          return g >= 2 ? `Excellent ${ft}` : `Good ${ft}`
        })(),
      }
    : null

  // Work on: clip matching focus dimension's event type
  const focusEventType = focusDimension ? FOCUS_TO_EVENT[focusDimension] : null
  const workOnEventRaw = focusEventType
    ? eventsWithClips.find(e => e.event_type === focusEventType && e.id !== wellEventRaw?.id) ?? null
    : null
  const workOnClip = workOnEventRaw
    ? {
        url: (workOnEventRaw as any).clip_url as string,
        label: `${EVENT_FRIENDLY[workOnEventRaw.event_type] ?? workOnEventRaw.event_type} — a moment to work on`,
      }
    : null

  const homeIdea = focusDimension ? HOME_IDEAS[focusDimension] ?? null : null
  const firstName = player.name.split(' ')[0]

  return (
    <ParentReport
      playerName={player.name}
      veiSentence={lastMatch ? veiSentence(firstName, lastMatch.vei) : `Here is ${firstName}'s latest report.`}
      changeLine={lastMatch && prevMatch ? changeLine(lastMatch.vei - prevMatch.vei) : null}
      radarData={radarData}
      focusDimension={focusDimension}
      homeIdea={homeIdea}
      wellClip={wellClip}
      workOnClip={workOnClip}
      matchLabel={lastMatch ? formatMatchLabel(lastMatch.opponent, lastMatch.date) : 'Latest match'}
      playerId={playerId}
    />
  )
}
