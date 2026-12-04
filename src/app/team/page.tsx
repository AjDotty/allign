import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import TeamClient, { type TeamInvite, type TeamMember } from './TeamClient'

export const metadata = { title: 'Team · Allign' }

type Workspace = { id: string; name: string; type: string | null; role: string; active: boolean }

/** Who's in the active workspace, and invite links for new people (e.g. a tagger for Bala FC). */
export default async function TeamPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: ws, error } = await supabase.rpc('my_workspaces')
  const active = (ws as Workspace[] | null)?.find(w => w.active)
  if (error || !active) {
    return <div style={{ padding: 32, fontFamily: 'Inter, sans-serif', color: '#6B7280' }}>Team management needs the workspaces migration (20261204000000) on this database.</div>
  }
  if (active.role !== 'owner' && active.role !== 'admin') redirect('/')

  const [{ data: memberRows }, { data: inviteRows }] = await Promise.all([
    supabase.from('organisation_members').select('id, role, created_at, members(id, name, email, user_id)').eq('organisation_id', active.id).order('created_at'),
    supabase.from('workspace_invites').select('id, email, role, token, created_at, accepted_at').eq('organisation_id', active.id).order('created_at', { ascending: false }),
  ])

  const members: TeamMember[] = (memberRows ?? []).flatMap(r => {
    const m = (Array.isArray(r.members) ? r.members[0] : r.members) as { id: string; name: string | null; email: string | null; user_id: string | null } | null
    return m ? [{ id: r.id as string, role: r.role as string, name: m.name, email: m.email, isYou: m.user_id === user.id }] : []
  })

  return <TeamClient workspaceId={active.id} workspaceName={active.name} members={members} invites={(inviteRows ?? []) as TeamInvite[]} />
}
