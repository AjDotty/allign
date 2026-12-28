import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { RATING_COLUMNS, matchRating } from '@/lib/vei/rating'
import { matchLabel } from '@/lib/tagger/types'
import HighlightRequests, { type RequestMatch } from './HighlightRequests'

export const metadata = { title: 'Highlight requests' }

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
type MatchJoin = { id: string; date: string; opponent: string | null; home_team: string | null; away_team: string | null; second_half_start: number | string | null; video_file: string | null }

/** Bala FC staff: open the match video and every requested highlight reel is made from it. */
export default async function HighlightsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: member } = await supabase.from('members').select('id').eq('user_id', user.id).single()
  const { data: orgMembership } = member
    ? await supabase.from('organisation_members').select('organisation_id').eq('member_id', member.id).single()
    : { data: null }
  if (!orgMembership) redirect('/')
  const organisationId = orgMembership.organisation_id as string

  const [{ data: org }, { data: role }] = await Promise.all([
    supabase.from('organisations').select('slug').eq('id', organisationId).single(),
    supabase.rpc('my_role'),
  ])
  if (org?.slug !== 'bala-fc' || !role || role === 'tagger') redirect('/')

  const { data: rows, error } = await supabase.from('highlight_requests')
    .select('id, player_id, formats, actions, quality, key_moments, note, status, created_at, players(name), matches(id, date, opponent, home_team, away_team, second_half_start, video_file)')
    .eq('organisation_id', organisationId).order('created_at', { ascending: true })
  if (error) throw new Error(`Couldn’t load highlight requests: ${error.message}`)

  const matchIds = [...new Set((rows ?? []).flatMap(r => one(r.matches as unknown as MatchJoin)?.id ?? []))]
  const { data: vei } = matchIds.length
    ? await supabase.from('player_match_vei').select(`player_id, match_id, ${RATING_COLUMNS}`)
        .eq('organisation_id', organisationId).in('match_id', matchIds).in('player_id', [...new Set((rows ?? []).map(r => r.player_id as string))])
    : { data: [] }
  const ratings = new Map((vei ?? []).map(v => [`${v.match_id} ${v.player_id}`, matchRating(v).toFixed(1)]))

  const matches = new Map<string, RequestMatch>()
  for (const r of rows ?? []) {
    const m = one(r.matches as unknown as MatchJoin | MatchJoin[] | null)
    if (!m) continue
    const entry = matches.get(m.id) ?? {
      id: m.id, date: m.date, label: matchLabel(m), videoFile: m.video_file,
      secondHalfStart: m.second_half_start === null ? null : Number(m.second_half_start), requests: [],
    }
    entry.requests.push({
      id: r.id, playerId: r.player_id, playerName: one(r.players as unknown as { name: string } | { name: string }[] | null)?.name ?? 'Player',
      rating: ratings.get(`${m.id} ${r.player_id}`) ?? null,
      formats: r.formats, filters: { actions: r.actions, quality: r.quality, keyMoments: r.key_moments },
      note: r.note, ready: r.status === 'ready',
    })
    matches.set(m.id, entry)
  }

  return <HighlightRequests organisationId={organisationId} matches={[...matches.values()].sort((a, b) => b.date.localeCompare(a.date))} />
}
