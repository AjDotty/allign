import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })

  const { playerId, organisationId, sections } = await req.json()

  // Verify the caller belongs to the stated organisation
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
  if (!member || orgMembership?.organisation_id !== organisationId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { data: existing } = await supabase
    .from('reports')
    .select('id, descriptions')
    .eq('player_id', playerId)
    .eq('organisation_id', organisationId)
    .order('generated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  // Keep the existing shareToken so already-sent links keep working.
  // Only generate a new one on first approval.
  const existingToken = (existing?.descriptions as any)?.parentApproved?.shareToken ?? null
  const shareToken: string = existingToken ?? crypto.randomUUID()

  const approved = { ...sections, approvedAt: new Date().toISOString(), shareToken }

  if (existing) {
    await supabase
      .from('reports')
      .update({
        descriptions: { ...(existing.descriptions as object), parentApproved: approved },
        generated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
  } else {
    await supabase.from('reports').insert({
      player_id: playerId,
      organisation_id: organisationId,
      descriptions: { parentApproved: approved },
      generated_at: new Date().toISOString(),
    })
  }

  return NextResponse.json({ ok: true, shareToken })
}
