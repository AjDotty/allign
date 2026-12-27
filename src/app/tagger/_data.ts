import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import type { SquadPlayer, TaggerMatch, Venue } from '@/lib/tagger/types'
import type { Template } from '@/lib/tagger/template'
import venuesJson from '@/lib/tagger/venues.json'

const TAGGER_COLS = 'id, date, opponent, home_away, venue_id, home_team, away_team, video_file, second_half_start'
const BASE_COLS = 'id, date, opponent, home_away'

/** Org, matches and venues for the tagger pages (same auth pattern as the rest of the app). */
export async function loadTaggerData() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: member } = await supabase.from('members').select('id').eq('user_id', user.id).single()
  const { data: orgMembership } = member
    ? await supabase.from('organisation_members').select('organisation_id').eq('member_id', member.id).single()
    : { data: null }
  const organisationId = orgMembership?.organisation_id as string | undefined

  let setupError: string | null = null
  if (!organisationId) {
    return { matches: [] as TaggerMatch[], venues: fallbackVenues(), orgName: null, organisationId: null, roster: [] as SquadPlayer[], template: null, features: NO_FEATURES, setupError: 'Your account isn’t linked to an organisation.', role: null as string | null }
  }

  const { data: org } = await supabase.from('organisations').select('name, slug').eq('id', organisationId).single()

  let matches: TaggerMatch[] = []
  const full = await supabase.from('matches').select(TAGGER_COLS).eq('organisation_id', organisationId).order('date', { ascending: false })
  if (full.error) {
    // Tagger columns not added yet: still list matches, and say what's missing.
    setupError = 'The tagger migration hasn’t been applied to this database yet (supabase/migrations/20261130000000_tagger_venues_events.sql), so events can’t be saved to Supabase.'
    const base = await supabase.from('matches').select(BASE_COLS).eq('organisation_id', organisationId).order('date', { ascending: false })
    matches = (base.data ?? []).map(m => ({ ...m, venue_id: null, home_team: null, away_team: null, video_file: null, second_half_start: null }) as TaggerMatch)
  } else {
    matches = (full.data ?? []).map(m => ({ ...m, second_half_start: m.second_half_start === null ? null : Number(m.second_half_start) }) as TaggerMatch)
  }

  // Review hand-over status (workspaces migration); ignored on databases without it.
  const review = await supabase.from('matches').select('id, tagging_status, submitted_at, reviewed_at, submitter:submitted_by(name)').eq('organisation_id', organisationId)
  if (!review.error) {
    const byId = new Map((review.data ?? []).map(r => [r.id as string, r]))
    matches = matches.map(m => {
      const r = byId.get(m.id)
      if (!r) return m
      const s = (Array.isArray(r.submitter) ? r.submitter[0] : r.submitter) as { name: string | null } | null
      return { ...m, tagging_status: r.tagging_status as TaggerMatch['tagging_status'], submitted_at: r.submitted_at as string | null, reviewed_at: r.reviewed_at as string | null, submitted_by_name: s?.name ?? null }
    })
  }
  const { data: roleData } = await supabase.rpc('my_role')
  const role = (roleData as string | null) ?? null

  const { data: venueRows, error: venueErr } = await supabase.from('venues').select('id, name, length_m, width_m, format, confirmed').order('name')
  const venues: Venue[] = venueErr || !venueRows?.length ? fallbackVenues() : (venueRows as Venue[])

  // Club roster (the player picker falls back to it when a match has no lineup).
  const { data: rosterRows } = await supabase.from('players').select('id, name, shirt_number, position_group')
    .eq('home_organisation_id', organisationId).order('shirt_number', { nullsFirst: false })
  const roster: SquadPlayer[] = (rosterRows ?? []).map(p => ({ ...p, team: null, inLineup: false }) as SquadPlayer)

  // Club tagging template + which part-2 migration features exist on this database.
  const tpl = await supabase.from('tagger_templates').select('template').eq('organisation_id', organisationId)
    .order('updated_at', { ascending: false }).limit(1)
  const playerIdProbe = await supabase.from('events').select('player_id').limit(1)
  const veiProbe = await supabase.from('match_events').select('tagger_event_id').limit(1)
  // Player clips: Bala FC only for now, and not for taggers. Needs the private_clips migration.
  const clipProbe = org?.slug === 'bala-fc' && role !== null && role !== 'tagger'
    ? await supabase.from('match_events').select('clip_path').limit(1)
    : null
  const features: TaggerFeatures = {
    templates: !tpl.error,
    playerId: !playerIdProbe.error,
    veiLink: !veiProbe.error,
    clips: !!clipProbe && !clipProbe.error,
  }
  const template = (tpl.data?.[0]?.template as Template | undefined) ?? null

  return { matches, venues, orgName: (org?.name as string) ?? null, organisationId, roster, template, features, setupError, role }
}

/** Parts of the tagger that need the 20261130010000 migration (clips: 20261227010000, Bala FC staff). */
export type TaggerFeatures = { templates: boolean; playerId: boolean; veiLink: boolean; clips: boolean }
const NO_FEATURES: TaggerFeatures = { templates: false, playerId: false, veiLink: false, clips: false }

function fallbackVenues(): Venue[] {
  return Object.entries(venuesJson)
    .filter(([k]) => !k.startsWith('_'))
    .map(([id, v]) => {
      const x = v as { name: string; length_m: number; width_m: number; format?: string; confirmed?: boolean }
      return { id, name: x.name, length_m: x.length_m, width_m: x.width_m, format: x.format ?? null, confirmed: !!x.confirmed }
    })
}
