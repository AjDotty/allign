'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  LayoutGrid,
  CalendarDays,
  BookOpen,
  Trophy,
  Users,
  FileText,
  Home,
  Tags,
  Bell,
  UserPlus,
  Clapperboard,
  Menu,
  X,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

// ─── Types ────────────────────────────────────────────────────────────────────

type NavItem = {
  label: string
  href: string
  icon: React.ReactNode
  disabled?: boolean
}

type NavSection = {
  heading?: string
  items: NavItem[]
  disabled?: boolean
}

type Workspace = { id: string; name: string; type: string | null; role: string; active: boolean }

type Notice = { id: string; kind: string; organisation_id: string; match_id: string | null; title: string; body: string | null; created_at: string }

/** What a tagger sees: matches, players and the tagger. */
const TAGGER_HREFS = new Set(['/performance/matches', '/performance/players', '/tagger'])

// ─── Nav config ───────────────────────────────────────────────────────────────

const iconSize = 16

const NAV: NavSection[] = [
  {
    items: [
      { label: 'Dashboard', href: '/',                    icon: <LayoutGrid size={iconSize} /> },
    ],
  },
  {
    heading: 'Training',
    items: [
      { label: 'Sessions',         href: '/training/sessions',  icon: <CalendarDays size={iconSize} /> },
      { label: 'Exercise Library', href: '/training/exercises', icon: <BookOpen size={iconSize} /> },
    ],
  },
  {
    heading: 'Performance',
    items: [
      { label: 'Matches', href: '/performance/matches', icon: <Trophy size={iconSize} /> },
      { label: 'Players', href: '/performance/players', icon: <Users size={iconSize} /> },
      { label: 'Tagger',  href: '/tagger',              icon: <Tags size={iconSize} /> },
    ],
  },
  {
    heading: 'Reporting',
    items: [
      { label: 'Reports',       href: '/reporting',         icon: <FileText size={iconSize} /> },
      { label: 'Parent Portal', href: '/reporting/parents', icon: <Home size={iconSize} />    },
    ],
  },
]

// ─── Auth pages that should not show the sidebar ─────────────────────────────

const HIDDEN_PATHS = ['/login', '/signup']
const HIDDEN_PREFIXES = ['/reporting/parents/', '/join/', '/auth/']

const iconButton: React.CSSProperties = { width: 44, height: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center', padding: 0, border: 'none', background: 'none', color: '#111111', cursor: 'pointer' }

// ─── Component ────────────────────────────────────────────────────────────────

export default function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()

  const [orgName, setOrgName] = useState<string | null>(null)
  const [userName, setUserName] = useState<string | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [switching, setSwitching] = useState(false)
  const [hasHighlights, setHasHighlights] = useState(false) // highlight requests: Bala FC only
  const [notices, setNotices] = useState<Notice[]>([])
  const [bellOpen, setBellOpen] = useState(false)
  // Phones only: the page the slide-out menu was opened on, so going to another page closes it.
  const [menuOn, setMenuOn] = useState<string | null>(null)
  const menuOpen = menuOn === pathname
  const active = workspaces.find(w => w.active) ?? null
  const role = active?.role ?? null
  const isTagger = role === 'tagger'
  const canManageTeam = role === 'owner' || role === 'admin'
  // The sidebar stays mounted across the login page, so load again once signed in.
  const signedOut = HIDDEN_PATHS.includes(pathname)

  useEffect(() => {
    if (signedOut) return
    async function fetchUser() {
      const supabase = createClient()

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      setUserName(user.email ?? null)

      const { data: member } = await supabase
        .from('members')
        .select('id, name')
        .eq('user_id', user.id)
        .single()

      if (member?.name) setUserName(member.name)

      // Workspaces (Ambition, Bala FC, …). Falls back to the single-organisation lookup
      // on databases without the workspaces migration.
      const { data: ws, error: wsErr } = await supabase.rpc('my_workspaces')
      if (!wsErr && ws?.length) {
        setWorkspaces(ws as Workspace[])
        const current = (ws as Workspace[]).find(w => w.active)
        setOrgName(current?.name ?? null)
        if (current) {
          const { data: org } = await supabase.from('organisations').select('slug').eq('id', current.id).maybeSingle()
          setHasHighlights(org?.slug === 'bala-fc')
        }
        return
      }

      if (member) {
        const { data: orgMembership } = await supabase
          .from('organisation_members')
          .select('organisation_id')
          .eq('member_id', member.id)
          .single()

        if (orgMembership?.organisation_id) {
          const { data: org } = await supabase
            .from('organisations')
            .select('name')
            .eq('id', orgMembership.organisation_id)
            .single()

          setOrgName(org?.name ?? null)
        }
      }
    }

    fetchUser()
  }, [signedOut])

  // Notifications (e.g. a tagger submitted a match): on load, every minute and when the tab regains focus.
  useEffect(() => {
    if (signedOut) return
    const supabase = createClient()
    let cancelled = false
    async function load() {
      const { data, error } = await supabase.from('notifications')
        .select('id, kind, organisation_id, match_id, title, body, created_at')
        .is('read_at', null).order('created_at', { ascending: false }).limit(20)
      if (!cancelled && !error) setNotices((data ?? []) as Notice[])
    }
    void load()
    const timer = setInterval(load, 60_000)
    window.addEventListener('focus', load)
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener('focus', load) }
  }, [signedOut])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOn(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  async function switchTo(id: string, then?: string) {
    if (switching) return
    setSwitching(true)
    const supabase = createClient()
    const target = workspaces.find(w => w.id === id)
    if (!target?.active) {
      const { error } = await supabase.rpc('switch_workspace', { p_organisation_id: id })
      if (error) { setSwitching(false); alert(error.message); return }
    }
    // Full reload: every server page re-reads data for the new workspace.
    window.location.assign(then ?? (target?.role === 'tagger' ? '/tagger' : '/'))
  }

  async function openNotice(n: Notice) {
    const supabase = createClient()
    await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id)
    const href = n.kind === 'highlight_requested' ? '/performance/highlights'
      : n.kind === 'highlight_ready' ? '/performance/players'
      : n.match_id ? `/tagger?match=${n.match_id}&tab=review` : '/'
    if (n.organisation_id !== active?.id) await switchTo(n.organisation_id, href)
    else { setNotices(ns => ns.filter(x => x.id !== n.id)); setBellOpen(false); router.push(href) }
  }

  // Hide on auth pages and public routes
  if (signedOut) return null
  if (HIDDEN_PREFIXES.some(p => pathname.startsWith(p))) return null

  async function handleSignOut() {
    setSigningOut(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    window.location.assign('/login') // full reload, so nothing of this account is left on screen
  }

  // Active: exact match for /, prefix match for everything else
  function isActive(href: string): boolean {
    if (href === '/') return pathname === '/'
    return pathname === href || pathname.startsWith(href + '/')
  }

  return (
    <>
    <header className="app-topbar">
      <button type="button" aria-label={`Open menu${notices.length && !isTagger ? ` (${notices.length} unread)` : ''}`} aria-expanded={menuOpen} onClick={() => setMenuOn(pathname)} style={{ ...iconButton, display: 'flex', position: 'relative' }}>
        <Menu size={22} />
        {notices.length > 0 && !isTagger && <span aria-hidden style={{ position: 'absolute', top: 9, right: 9, width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />}
      </button>
      <span style={{ fontSize: 17, fontWeight: 700, color: '#111111' }}>Allign</span>
    </header>
    <button type="button" aria-label="Close menu" tabIndex={-1} className={menuOpen ? 'app-backdrop open' : 'app-backdrop'} onClick={() => setMenuOn(null)} />
    <div className={menuOpen ? 'app-sidebar open' : 'app-sidebar'} style={{
      position: 'fixed', top: 0, left: 0, bottom: 0,
      width: '240px', zIndex: 40,
      background: '#FFFFFF',
      borderRight: '1px solid #E5E7EB',
      display: 'flex', flexDirection: 'column',
      fontFamily: 'Inter, sans-serif',
      overflowY: 'auto',
    }}>

      {/* Brand */}
      <div style={{ padding: '20px 20px 18px', borderBottom: '1px solid #E5E7EB', flexShrink: 0, position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '18px', fontWeight: 700, color: '#111111', lineHeight: 1.1 }}>Allign</div>
            <div style={{ fontSize: '12px', color: '#9CA3AF', marginTop: '3px' }}>by Dottedline</div>
          </div>
          {!isTagger && (
            <button
              type="button"
              aria-label={`Notifications${notices.length ? ` (${notices.length} unread)` : ''}`}
              onClick={() => setBellOpen(o => !o)}
              style={{ position: 'relative', background: 'none', border: 'none', padding: 4, cursor: 'pointer', color: notices.length ? '#111111' : '#9CA3AF' }}
            >
              <Bell size={18} />
              {notices.length > 0 && (
                <span style={{ position: 'absolute', top: 0, right: 0, minWidth: 16, height: 16, borderRadius: 9999, background: '#EF4444', color: '#fff', fontSize: 10, fontWeight: 700, lineHeight: '16px', textAlign: 'center', padding: '0 4px' }}>
                  {notices.length}
                </span>
              )}
            </button>
          )}
          <button type="button" aria-label="Close menu" onClick={() => setMenuOn(null)} className="flex md:hidden" style={{ ...iconButton, margin: '-10px -10px 0 4px' }}><X size={20} /></button>
        </div>

        {bellOpen && (
          <div style={{ position: 'absolute', left: 12, right: 12, top: 56, zIndex: 50, background: '#fff', border: '1px solid #E5E7EB', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.08)', maxHeight: 360, overflowY: 'auto' }}>
            {notices.length === 0 ? (
              <div style={{ padding: 14, fontSize: 13, color: '#9CA3AF' }}>Nothing new.</div>
            ) : notices.map(n => (
              <button key={n.id} type="button" onClick={() => void openNotice(n)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', borderBottom: '1px solid #F3F4F6', padding: '10px 12px', cursor: 'pointer', fontFamily: 'inherit' }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#111' }}>{n.title}</div>
                {n.body && <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{n.body}</div>}
                <div style={{ fontSize: 11, color: '#9CA3AF', marginTop: 2 }}>
                  {new Date(n.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  {workspaces.length > 1 && n.organisation_id !== active?.id ? ` · ${workspaces.find(w => w.id === n.organisation_id)?.name ?? ''}` : ''}
                </div>
              </button>
            ))}
          </div>
        )}

        {workspaces.length > 1 && (
          <select
            aria-label="Workspace"
            value={active?.id ?? ''}
            disabled={switching}
            onChange={e => void switchTo(e.target.value)}
            style={{ marginTop: 12, width: '100%', border: '1px solid #E5E7EB', borderRadius: 8, padding: '6px 8px', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', background: '#F9FAFB', color: '#111' }}
          >
            {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        )}
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: '12px 10px', overflowY: 'auto' }}>
        {NAV.map(section => ({ ...section, items: isTagger ? section.items.filter(i => TAGGER_HREFS.has(i.href)) : section.items }))
          .map((section): NavSection => section.heading === 'Performance' && hasHighlights && !isTagger
            ? { ...section, items: [...section.items, { label: 'Highlight requests', href: '/performance/highlights', icon: <Clapperboard size={iconSize} /> }] }
            : section)
          .concat(canManageTeam ? [{ heading: 'Workspace', items: [{ label: 'Team & invites', href: '/team', icon: <UserPlus size={iconSize} /> }] }] : [])
          .filter(section => section.items.length > 0)
          .map((section, sIdx) => (
          <div key={sIdx} style={{ marginBottom: '20px' }}>
            {section.heading && (
              <div style={{
                fontSize: '10px', fontWeight: 600,
                color: '#9CA3AF',
                textTransform: 'uppercase', letterSpacing: '0.07em',
                padding: '0 10px', marginBottom: '4px',
              }}>
                {section.heading}
              </div>
            )}

            {section.items.map(item => {
              const active = isActive(item.href)
              const disabled = item.disabled

              if (disabled) {
                return (
                  <div
                    key={item.href}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '10px',
                      padding: '7px 10px', borderRadius: '8px',
                      color: '#C4C9D1', cursor: 'default',
                      fontSize: '14px', fontWeight: 500,
                      userSelect: 'none',
                    }}
                  >
                    <span style={{ flexShrink: 0, opacity: 0.5 }}>{item.icon}</span>
                    <span style={{ flex: 1 }}>{item.label}</span>
                    <span style={{
                      fontSize: '10px', fontWeight: 600, color: '#C4C9D1',
                      background: '#F3F4F6', borderRadius: '9999px',
                      padding: '1px 6px', letterSpacing: '0.03em',
                    }}>
                      Soon
                    </span>
                  </div>
                )
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '10px',
                    padding: '7px 10px', borderRadius: '8px',
                    textDecoration: 'none', marginBottom: '2px',
                    fontSize: '14px', fontWeight: active ? 600 : 500,
                    color: active ? '#FFFFFF' : '#6B7280',
                    background: active ? '#111111' : 'transparent',
                    transition: 'background 0.1s, color 0.1s',
                  }}
                  onMouseEnter={e => {
                    if (!active) (e.currentTarget as HTMLElement).style.background = '#F9FAFB'
                  }}
                  onMouseLeave={e => {
                    if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent'
                  }}
                >
                  <span style={{ flexShrink: 0 }}>{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Bottom: org + user + sign out */}
      <div style={{
        borderTop: '1px solid #E5E7EB', padding: '14px 16px', flexShrink: 0,
      }}>
        {orgName && (
          <div style={{ fontSize: '12px', fontWeight: 600, color: '#111111', marginBottom: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {orgName}{isTagger ? ' · Tagger' : ''}
          </div>
        )}
        {userName && (
          <div style={{ fontSize: '12px', color: '#9CA3AF', marginBottom: '10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {userName}
          </div>
        )}
        <button
          onClick={handleSignOut}
          disabled={signingOut}
          style={{
            width: '100%', padding: '7px', borderRadius: '8px',
            border: '1px solid #E5E7EB', background: '#FFFFFF',
            fontSize: '13px', fontWeight: 500, color: '#6B7280',
            cursor: signingOut ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', textAlign: 'center',
            transition: 'background 0.1s',
          }}
          onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = '#F9FAFB' }}
          onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = '#FFFFFF' }}
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </div>
    </>
  )
}
