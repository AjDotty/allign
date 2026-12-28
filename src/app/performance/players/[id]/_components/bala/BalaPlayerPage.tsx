import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { RATING_COLUMNS, matchRating } from '@/lib/vei/rating'
import { REEL_BUCKET, reelPath } from '@/lib/clips/reel'
import { matchLabel } from '@/lib/tagger/types'
import BalaDashboard, { type BalaEvent, type BalaMatch, type BalaProfile, type ReelRequest } from './BalaDashboard'

/** How long a clip can be watched before the page needs reloading. */
const CLIP_LINK_SECONDS = 4 * 60 * 60

// The player page for the Bala FC workspace. It is written for the players themselves; every
// other workspace keeps the coach / player / young player views in ../../page.tsx.

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
const numOrNull = (v: unknown) => (v == null ? null : Number(v))

type MatchJoin = { id: string; date: string; opponent: string | null; home_team: string | null; away_team: string | null; second_half_start: number | string | null }

export default async function BalaPlayerPage({ playerId, organisationId, orgName }: { playerId: string; organisationId: string; orgName: string }) {
  const supabase = await createClient()

  const { data: player } = await supabase
    .from('players')
    .select('id, name, age_group, position_group, shirt_number')
    .eq('id', playerId)
    .eq('home_organisation_id', organisationId)
    .maybeSingle()
  if (!player) redirect('/performance/players')

  const [veiRes, eventsRes, profilesRes, lineupRes, requestsRes, clipsRes] = await Promise.all([
    supabase.from('player_match_vei')
      .select(`match_id, volume_score, efficiency_score, impact_score, is_valid, ${RATING_COLUMNS}, matches(id, date, opponent, home_team, away_team, second_half_start)`)
      .eq('player_id', playerId).eq('organisation_id', organisationId),
    supabase.from('match_events')
      .select('id, match_id, event_type, event_sub_category, difficulty_weight, grade, completed, is_goal, is_big_chance, is_hv_def, timestamp_seconds, clip_url')
      .eq('player_id', playerId).eq('organisation_id', organisationId)
      .order('timestamp_seconds', { ascending: true, nullsFirst: false }),
    supabase.from('player_profiles')
      .select('player_id, finisher, creator, progressor, disruptor, security, players(position_group)')
      .eq('organisation_id', organisationId),
    supabase.from('match_lineups').select('match_id, team').eq('player_id', playerId),
    // Errors (null data) until the highlight_requests migration has been applied.
    supabase.from('highlight_requests')
      .select('id, match_id, formats, status, created_at')
      .eq('player_id', playerId).order('created_at', { ascending: false }),
    // Separate query for the same reason: without the private_clips migration only this one fails.
    supabase.from('match_events')
      .select('id, clip_path')
      .eq('player_id', playerId).eq('organisation_id', organisationId)
      .not('clip_path', 'is', null).eq('clip_hidden', false),
  ])

  const failed = veiRes.error ?? eventsRes.error
  if (failed) throw new Error(`Couldn't load this player's matches: ${failed.message}`)

  // Private clips: temporary links, made here so hidden clips never reach the browser.
  const clipRows = clipsRes.data ?? []
  const clipUrls = new Map<string, string>()
  if (clipRows.length) {
    const { data: signed } = await supabase.storage.from('player-clips')
      .createSignedUrls(clipRows.map(c => c.clip_path as string), CLIP_LINK_SECONDS)
    const urlByPath = new Map((signed ?? []).filter(s => !s.error && s.signedUrl).map(s => [s.path, s.signedUrl]))
    for (const c of clipRows) {
      const url = urlByPath.get(c.clip_path as string)
      if (url) clipUrls.set(c.id as string, url)
    }
  }

  const teamByMatch = new Map((lineupRes.data ?? []).map(l => [l.match_id as string, l.team as string | null]))

  const matches: BalaMatch[] = (veiRes.data ?? []).flatMap(row => {
    const m = one(row.matches as unknown as MatchJoin | MatchJoin[] | null)
    if (!m) return []
    return [{
      id: m.id,
      date: m.date,
      label: matchLabel(m),
      team: teamByMatch.get(m.id) ?? null,
      secondHalfStart: numOrNull(m.second_half_start),
      rating: matchRating(row),
      volume: numOrNull(row.volume_score),
      efficiency: numOrNull(row.efficiency_score),
      impact: numOrNull(row.impact_score),
      isValid: !!row.is_valid,
      minutes: numOrNull(row.minutes_played),
    }]
  }).sort((a, b) => b.date.localeCompare(a.date))

  const events: BalaEvent[] = (eventsRes.data ?? []).map(e => ({
    id: e.id,
    matchId: e.match_id,
    eventType: e.event_type,
    subCategory: e.event_sub_category ?? null,
    difficultyWeight: Number(e.difficulty_weight ?? 0),
    grade: Number(e.grade ?? 0),
    completed: e.completed ?? null,
    isGoal: e.is_goal ?? null,
    isBigChance: e.is_big_chance ?? null,
    isHvDef: e.is_hv_def ?? null,
    timestampSeconds: numOrNull(e.timestamp_seconds),
    clipUrl: clipUrls.get(e.id) ?? e.clip_url ?? null,
  }))

  const keys = ['finisher', 'creator', 'progressor', 'disruptor', 'security'] as const
  const pick = (rows: Record<string, unknown>[]): BalaProfile =>
    Object.fromEntries(keys.map(k => [k, rows.reduce((s, r) => s + Number(r[k] ?? 0), 0) / rows.length])) as BalaProfile
  const profiles = profilesRes.data ?? []
  const own = profiles.filter(p => p.player_id === playerId)
  const samePosition = profiles.filter(p =>
    one(p.players as unknown as { position_group: string | null } | { position_group: string | null }[] | null)?.position_group === player.position_group)

  const requests: ReelRequest[] = await Promise.all((requestsRes.data ?? []).map(async r => ({
    id: r.id, matchId: r.match_id, formats: r.formats, createdAt: r.created_at,
    downloads: r.status !== 'ready' ? [] : (await Promise.all((r.formats as string[]).map(async format => {
      const name = `${player.name} highlights ${format.replace(':', 'x')}.mp4`.replace(/[^\w .-]+/g, '')
      const { data } = await supabase.storage.from(REEL_BUCKET)
        .createSignedUrl(reelPath(organisationId, r.id, format), CLIP_LINK_SECONDS, { download: name })
      return data ? [{ format, url: data.signedUrl }] : []
    }))).flat(),
  })))

  return (
    <BalaDashboard
      player={{ id: player.id, name: player.name, shirtNumber: player.shirt_number, position: player.position_group, ageGroup: player.age_group }}
      orgName={orgName}
      matches={matches}
      events={events}
      profile={own.length ? pick(own) : null}
      positionAverage={samePosition.length ? pick(samePosition) : null}
      requests={requests}
    />
  )
}
