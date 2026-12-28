'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import VideoPlayer, { SPEEDS, type VideoHandle, type Marker } from './video/VideoPlayer'
import CodePanel from './CodePanel'
import HelpTour, { useTourAutoOpen } from './HelpTour'
import { LineupButton } from '@/components/LineupEditor'
import EventEditor from './EventEditor'
import ClipMaker, { ClipVisibility } from './ClipMaker'
import FilterBar from './FilterBar'
import Charts from './Charts'
import { DEFAULT_DIMS, type PitchDims } from './Pitch'
import { DEFAULT_TEMPLATE, cacheTemplate, colorFor, hasEndPoint, loadCachedTemplate } from '@/lib/tagger/codes'
import { GRADE_KEYS, TEAM_KEY, toggleLabel, type Template } from '@/lib/tagger/template'
import { buildVeiRows } from '@/lib/tagger/vei'
import { canRememberFiles, loadSession, openRemembered, pickVideo, recallVideo, rememberVideo, saveSession } from '@/lib/tagger/session'
import type { TaggerFeatures } from '../_data'
import { EventSync, type SyncStatus } from '@/lib/tagger/sync'
import { applyFilters, EMPTY_FILTERS, halfOf, type Filters } from '@/lib/tagger/filters'
import { download, eventsToCoachCsv, eventsToJson, eventsToSportscodeXml, type ExportContext } from '@/lib/tagger/export'
import { fmtTime, matchLabel, normaliseEvent, round2, type Code, type SquadPlayer, type TagEvent, type TaggerMatch, type Venue } from '@/lib/tagger/types'

type Props = {
  matches: TaggerMatch[]
  venues: Venue[]
  orgName: string | null
  organisationId: string | null
  roster: SquadPlayer[]
  clubTemplate: Template | null
  features: TaggerFeatures
  initialMatchId: string | null
  setupError: string | null
  /** organisation_members.role in the active workspace; 'tagger' = tagging only, no grades */
  role: string | null
  initialTab?: Tab
}

type Tab = 'tag' | 'review' | 'charts'

const FPS_OPTIONS = [25, 30, 50, 60]

// Clips of every action for the whole team: parked for now, players request highlight reels instead
// (/performance/highlights). Two matches of clips would also overfill the free storage plan.
const SHOW_CREATE_CLIPS = false

export default function TaggerApp({ matches: initialMatches, venues, orgName, organisationId, roster, clubTemplate, features, initialMatchId, setupError, role, initialTab }: Props) {
  const isTagger = role === 'tagger'
  const [tourOpen, setTourOpen] = useTourAutoOpen(role)
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const video = useRef<VideoHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const [matches, setMatches] = useState(initialMatches)
  const [matchId, setMatchId] = useState<string | null>(initialMatchId)
  const match = matches.find(m => m.id === matchId) ?? null

  // Video: one file, or one file per half
  const [halves, setHalves] = useState(false)
  const [files, setFiles] = useState<{ 1: File | null; 2: File | null }>({ 1: null, 2: null })
  const [activeHalf, setActiveHalf] = useState<1 | 2>(1)
  const [fps, setFps] = useState(25)
  const pendingSeek = useRef<{ t: number; end: number | null; play: boolean; rate?: number } | null>(null)
  // Session restore: what to reopen after a refresh, and whether this match's saved state has been applied yet.
  const [resume, setResume] = useState<{ matchId: string; half: 1 | 2; name: string; time: number; remembered: boolean } | null>(null)
  const restoredFor = useRef<string | null>(null)
  const savedTime = useRef<{ matchId: string; time: number } | null>(null)
  const pickingHalf = useRef<1 | 2>(1)

  const [template, setTemplate] = useState<Template>(clubTemplate ?? DEFAULT_TEMPLATE)
  const codes = template.codes
  const [events, setEvents] = useState<TagEvent[]>([])
  const [loaded, setLoaded] = useState<{ matchId: string | null; error: string | null }>({ matchId: null, error: null })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>(initialTab ?? 'tag')
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [team, setTeam] = useState<string | null>(null)
  const [mirror, setMirror] = useState(false)
  const [lineup, setLineup] = useState<{ matchId: string; players: SquadPlayer[] } | null>(null)
  const [veiResult, setVeiResult] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [sendingVei, setSendingVei] = useState(false)
  const [clipsOpen, setClipsOpen] = useState(false)
  const [handover, setHandover] = useState<{ busy: boolean; message: string | null; tone: 'ok' | 'error' }>({ busy: false, message: null, tone: 'ok' })
  const [status, setStatus] = useState<SyncStatus>({ state: 'saved', pending: 0 })
  const [matchSaveError, setMatchSaveError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const syncRef = useRef<EventSync | null>(null)
  const undoStack = useRef<string[]>([])

  // Club template from Supabase when there is one; otherwise this device's copy (read after mount
  // so server and client render the same first), otherwise Allign's VEI template.
  useEffect(() => {
    if (clubTemplate) { cacheTemplate(clubTemplate); return }
    void Promise.resolve().then(() => { const t = loadCachedTemplate(); if (t) setTemplate(t) })
  }, [clubTemplate])

  // ─── Match: load events + start autosave ──────────────────────────────────
  useEffect(() => {
    if (!matchId) return
    const sync = new EventSync(supabase, matchId, features.playerId ? [] : ['player_id'])
    syncRef.current = sync
    const unsub = sync.subscribe(setStatus)
    undoStack.current = []
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('events').select('*').eq('match_id', matchId).order('t')
      if (cancelled) return
      let loadErr: string | null = null
      if (error) {
        loadErr = (/relation .*events.* does not exist|Could not find the table/i.test(error.message)
          ? 'The events table doesn’t exist yet — apply the tagger migration first. Tags are being kept on this device until then.'
          : `Couldn’t load saved events (${error.message}). Showing unsaved local changes only.`)
      }
      setEvents(sync.mergePending((data ?? []).map(normaliseEvent)))
      setLoaded({ matchId, error: loadErr })
      void sync.flush()

      const players = await fetchLineup(supabase, matchId)
      if (cancelled) return
      setLineup({ matchId, players })
    })()
    return () => { cancelled = true; unsub(); sync.dispose(); syncRef.current = null }
  }, [matchId, supabase, features.playerId])

  /** After the lineup editor closes: new / removed players show in the picker straight away. */
  const reloadLineup = useCallback(async () => {
    if (!matchId) return
    const players = await fetchLineup(supabase, matchId)
    setLineup({ matchId, players })
    router.refresh() // players created in the editor join the club roster too
  }, [matchId, supabase, router])

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (status.pending > 0) { e.preventDefault() } }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [status.pending])

  // ─── Session restore (refresh / crash / closed tab) ──────────────────────
  useEffect(() => {
    if (!matchId || restoredFor.current === matchId) return
    restoredFor.current = matchId
    const s = loadSession(matchId)
    if (!s) return
    savedTime.current = { matchId, time: s.time }
    let cancelled = false
    void (async () => {
      // Apply the saved layout after mount (keeps server and client renders identical).
      setHalves(s.halves); setActiveHalf(s.activeHalf); setFps(s.fps); setTeam(s.team)
      setTab(s.tab); setSelectedId(s.selectedId); setMirror(s.mirror)
      const name = s.fileNames[s.activeHalf]
      if (!name) return
      pendingSeek.current = { t: s.time, end: null, play: false, rate: s.rate }
      // Reopen the video without asking if the browser still has permission; otherwise offer one click.
      const handles = await Promise.all([recallVideo(matchId, 1), recallVideo(matchId, 2)])
      if (cancelled) return
      const opened = await Promise.all(handles.map(h => (h ? openRemembered(h, false) : Promise.resolve(null))))
      if (cancelled) return
      if (opened[0] || opened[1]) setFiles({ 1: opened[0], 2: opened[1] })
      if (!opened[s.activeHalf - 1]) setResume({ matchId, half: s.activeHalf, name, time: s.time, remembered: !!handles[s.activeHalf - 1] })
    })()
    return () => { cancelled = true }
  }, [matchId])

  // Save the working state: on every change, every 2 s while working, and when the page is hidden or closed.
  const sessionRef = useRef<() => void>(() => {})
  useEffect(() => {
    sessionRef.current = () => {
      if (!matchId || restoredFor.current !== matchId) return
      const file = halves ? files[activeHalf] : files[1]
      const v = video.current
      // No video open yet (e.g. waiting to reopen): keep the last saved position.
      const prev = savedTime.current?.matchId === matchId ? savedTime.current.time : 0
      const time = file && v && v.getDuration() > 0 ? round2(v.getTime()) : prev
      savedTime.current = { matchId, time }
      saveSession(matchId, {
        time, activeHalf, halves, fps, rate: v?.getRate() ?? 1, team, tab, selectedId, mirror,
        fileNames: { 1: files[1]?.name ?? resumeName(1), 2: files[2]?.name ?? resumeName(2) },
      })
    }
    function resumeName(h: 1 | 2) {
      if (resume && resume.matchId === matchId && resume.half === h) return resume.name
      return loadSession(matchId ?? '')?.fileNames[h] ?? null
    }
    sessionRef.current()
  }, [matchId, halves, activeHalf, fps, team, tab, selectedId, mirror, files, resume])

  useEffect(() => {
    const save = () => sessionRef.current()
    const timer = setInterval(save, 2000)
    const onHide = () => { if (document.visibilityState === 'hidden') save() }
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', onHide)
    return () => { clearInterval(timer); window.removeEventListener('pagehide', save); document.removeEventListener('visibilitychange', onHide) }
  }, [])

  async function pickFile(half: 1 | 2) {
    if (!canRememberFiles() || !matchId) { pickingHalf.current = half; fileInput.current?.click(); return }
    const r = await pickVideo()
    if (!r) return
    setFile(half, r.file)
    void rememberVideo(matchId, half, r.handle)
  }

  async function resumeVideo() {
    if (!resume || resume.matchId !== matchId) return
    const h = resume.remembered ? await recallVideo(resume.matchId, resume.half) : null
    const f = h ? await openRemembered(h, true) : null
    if (f) { setFile(resume.half, f); setResume(null); return }
    await pickFile(resume.half) // not remembered, moved, or permission refused: pick it again
  }

  // ─── Derived ──────────────────────────────────────────────────────────────
  const venue = venues.find(v => v.id === match?.venue_id) ?? null
  const dims: PitchDims = venue ? { length: Number(venue.length_m), width: Number(venue.width_m), format: venue.format } : DEFAULT_DIMS
  const secondHalfStart = match?.second_half_start ?? null

  const teams = useMemo(() => {
    const us = orgName ?? 'Us'
    const them = match?.opponent ?? 'Opponent'
    const base = match?.home_team || match?.away_team
      ? [match.home_team, match.away_team]
      : match?.home_away === 'away' ? [them, us] : [us, them]
    return [...new Set([...base, ...events.map(e => e.team)].filter((t): t is string => !!t))]
  }, [orgName, match, events])

  const activeTeam = team && teams.includes(team) ? team : (teams[0] ?? null)
  const loadingEvents = !!matchId && loaded.matchId !== matchId
  const loadError = loaded.matchId === matchId ? loaded.error : null

  // Squad for the player picker: this match's lineup first, then the rest of the club roster.
  const squad = useMemo(() => {
    const inLineup = lineup && lineup.matchId === matchId ? lineup.players : []
    const ids = new Set(inLineup.map(p => p.id))
    const byShirt = (a: SquadPlayer, b: SquadPlayer) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name)
    return [...[...inLineup].sort(byShirt), ...roster.filter(p => !ids.has(p.id)).sort(byShirt)]
  }, [lineup, matchId, roster])
  const players = useMemo(
    () => [...new Set(events.map(e => e.player).filter((p): p is string => !!p))].sort(),
    [events],
  )
  const actions = useMemo(() => [...new Set([...codes.map(c => c.action), ...events.map(e => e.action)])], [codes, events])
  const filtered = useMemo(() => applyFilters(events, filters, secondHalfStart), [events, filters, secondHalfStart])
  const selected = events.find(e => e.id === selectedId) ?? null
  const counts = useMemo(() => events.reduce<Record<string, number>>((a, e) => { a[e.action] = (a[e.action] ?? 0) + 1; return a }, {}), [events])
  const missingTeam = events.filter(e => !e.team).length
  const ungraded = events.filter(e => e.grade === null).length

  // Video time ↔ match time. With one file per half, the 2nd-half file starts at second_half_start.
  const offset = halves && activeHalf === 2 ? (secondHalfStart ?? 0) : 0
  const currentFile = halves ? files[activeHalf] : files[1]

  const markers: Marker[] = useMemo(() => {
    const list = tab === 'tag' ? events : filtered
    return list
      .filter(e => !halves || halfOf(e.t, secondHalfStart) === activeHalf)
      .map(e => ({ id: e.id, t: e.t - offset, color: colorFor(codes, e.action) }))
  }, [tab, events, filtered, halves, secondHalfStart, activeHalf, offset, codes])

  // ─── Event mutations (all go through the autosave queue) ──────────────────
  const updateEvent = useCallback((id: string, patch: Partial<TagEvent>) => {
    setEvents(prev => prev.map(e => {
      if (e.id !== id) return e
      const next = { ...e, ...patch }
      syncRef.current?.upsert(next)
      return next
    }))
  }, [])

  const deleteEvent = useCallback((id: string) => {
    const i = events.findIndex(e => e.id === id)
    const rest = events.filter(e => e.id !== id)
    setEvents(rest)
    setSelectedId(sid => (sid === id ? (rest[Math.min(Math.max(i, 0), rest.length - 1)]?.id ?? null) : sid))
    syncRef.current?.remove(id)
  }, [events])

  const addTag = useCallback((code: Code) => {
    if (!matchId || !video.current || !currentFile) { setFlash('Open the match video first'); return }
    const t = round2(video.current.getTime() + offset)
    const ev: TagEvent = {
      id: crypto.randomUUID(),
      match_id: matchId,
      t,
      clip_start: round2(Math.max(0, t - code.preRoll)),
      clip_end: round2(t + code.postRoll),
      action: code.action,
      team: activeTeam, player: null, player_id: null, success: null, grade: null, labels: [], comment: null,
      x: null, y: null, end_x: null, end_y: null, error_linked: false,
    }
    setEvents(prev => {
      const next = [...prev, ev]
      // Keep sorted by time; new tags are almost always last.
      if (prev.length && prev[prev.length - 1].t > t) next.sort((a, b) => a.t - b.t)
      return next
    })
    syncRef.current?.upsert(ev)
    undoStack.current.push(ev.id)
    setSelectedId(ev.id)
    setFlash(`${code.action} @ ${fmtTime(t)}`)
  }, [matchId, currentFile, offset, activeTeam])

  const undo = useCallback(() => {
    while (undoStack.current.length) {
      const id = undoStack.current.pop()!
      if (events.some(e => e.id === id)) {
        const ev = events.find(e => e.id === id)!
        deleteEvent(id)
        setFlash(`Undid ${ev.action} @ ${fmtTime(ev.t)}`)
        return
      }
    }
    setFlash('Nothing to undo')
  }, [events, deleteEvent])

  useEffect(() => { if (!flash) return; const h = setTimeout(() => setFlash(null), 1400); return () => clearTimeout(h) }, [flash])

  // ─── Jumping to events (may switch half file) ─────────────────────────────
  const playEvent = useCallback((e: TagEvent, play = true) => {
    const start = e.clip_start ?? Math.max(0, e.t - 5)
    const end = e.clip_end ?? e.t + 3
    if (halves) {
      const h = halfOf(e.t, secondHalfStart) as 1 | 2
      const off = h === 2 ? (secondHalfStart ?? 0) : 0
      if (h !== activeHalf) {
        pendingSeek.current = { t: start - off, end: end - off, play }
        setActiveHalf(h)
        return
      }
      if (play) video.current?.playRange(start - off, end - off)
      else video.current?.seek(e.t - off)
      return
    }
    if (play) video.current?.playRange(start, end)
    else video.current?.seek(e.t)
  }, [halves, secondHalfStart, activeHalf])

  const selectEvent = useCallback((id: string, play = true) => {
    setSelectedId(id)
    const e = events.find(x => x.id === id)
    if (e) playEvent(e, play)
  }, [events, playEvent])

  // Keep the selected row visible.
  useEffect(() => {
    if (!selectedId || !listRef.current) return
    listRef.current.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, tab])

  // ─── Keyboard ─────────────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      const v = video.current
      const k = e.key.toLowerCase()

      if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); undo(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return

      switch (k) {
        case ' ': e.preventDefault(); v?.toggle(); return
        case 'arrowleft': e.preventDefault(); v?.skip(e.shiftKey ? -10 : -5); return
        case 'arrowright': e.preventDefault(); v?.skip(e.shiftKey ? 10 : 5); return
        case '[': case ']': {
          if (!v) return
          const i = SPEEDS.findIndex(s => s >= v.getRate() - 1e-6)
          const ni = Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? 3 : i) + (k === ']' ? 1 : -1)))
          v.setRate(SPEEDS[ni]); setFlash(`Speed ${SPEEDS[ni]}×`)
          return
        }
        case ',': v?.stepFrame(-1); return
        case '.': v?.stepFrame(1); return
        case 'arrowup': case 'arrowdown': {
          e.preventDefault()
          const list = tab === 'tag' ? events : filtered
          if (!list.length) return
          const i = list.findIndex(x => x.id === selectedId)
          const ni = i < 0 ? (k === 'arrowdown' ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, i + (k === 'arrowdown' ? 1 : -1)))
          selectEvent(list[ni].id)
          return
        }
        case 'enter': if (selected) { e.preventDefault(); playEvent(selected) } return
        case 'backspace': case 'delete':
          if (selected) { e.preventDefault(); deleteEvent(selected.id); setFlash(`Deleted ${selected.action} @ ${fmtTime(selected.t)}`) }
          return
        case TEAM_KEY: {
          if (teams.length < 2) return
          const next = teams[(teams.indexOf(activeTeam ?? '') + 1) % teams.length]
          setTeam(next)
          // Also fixes the selected event (in Live mode that's the tag you just made).
          if (selected) updateEvent(selected.id, { team: next })
          setFlash(`Team: ${next}`)
          return
        }
      }

      if (selected) {
        if (k in GRADE_KEYS) {
          e.preventDefault()
          if (isTagger) { setFlash('Grades are added in review'); return }
          updateEvent(selected.id, { grade: GRADE_KEYS[k] }); return
        }
        if (k === template.successKey) { updateEvent(selected.id, { success: selected.success === true ? null : true }); return }
        if (k === template.failKey) { updateEvent(selected.id, { success: selected.success === false ? null : false }); return }
        for (const g of template.groups) {
          const l = g.keys[k]
          if (l) { updateEvent(selected.id, { labels: toggleLabel(selected.labels, g, l) }); setFlash(l); return }
        }
      }

      const code = codes.find(c => c.key === k)
      if (code) { e.preventDefault(); addTag(code) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, tab, events, filtered, selectedId, selected, selectEvent, playEvent, teams, activeTeam, updateEvent, deleteEvent, codes, addTag, template, isTagger])

  // ─── Match settings ───────────────────────────────────────────────────────
  async function saveMatch(patch: Partial<TaggerMatch>) {
    if (!match) return
    setMatches(ms => ms.map(m => (m.id === match.id ? { ...m, ...patch } : m)))
    setMatchSaveError(null)
    const { data, error } = await supabase.from('matches').update(patch).eq('id', match.id).select('id')
    if (error || !data?.length) setMatchSaveError(`Couldn’t save match settings: ${error?.message ?? 'no permission to update this match'}`)
  }

  /** Tagger hands the match over: everything is saved first, then reviewers are notified. */
  async function submitForReview() {
    if (!match || !syncRef.current) return
    setHandover({ busy: true, message: null, tone: 'ok' })
    try {
      await syncRef.current.flush()
      if (syncRef.current.pendingCount() > 0) throw new Error('Some tags haven’t saved yet. Check your connection and try again once it says saved.')
      const { data, error } = await supabase.rpc('submit_match_for_review', { p_match_id: match.id })
      if (error) throw error
      const now = new Date().toISOString()
      setMatches(ms => ms.map(m => (m.id === match.id ? { ...m, tagging_status: 'submitted', submitted_at: now, reviewed_at: null } : m)))
      const n = Number(data ?? 0)
      setHandover({ busy: false, tone: 'ok', message: `Sent for review${n ? ` — ${n} reviewer${n === 1 ? '' : 's'} notified` : ''}. You can keep tagging; send it again if you add more.` })
    } catch (err) {
      setHandover({ busy: false, tone: 'error', message: `Couldn’t submit: ${err instanceof Error ? err.message : String(err)}` })
    }
  }

  async function markReviewed() {
    if (!match) return
    setHandover({ busy: true, message: null, tone: 'ok' })
    const { error } = await supabase.rpc('mark_match_reviewed', { p_match_id: match.id })
    if (error) { setHandover({ busy: false, tone: 'error', message: `Couldn’t mark reviewed: ${error.message}` }); return }
    setMatches(ms => ms.map(m => (m.id === match.id ? { ...m, tagging_status: 'reviewed', reviewed_at: new Date().toISOString() } : m)))
    setHandover({ busy: false, tone: 'ok', message: 'Marked as reviewed.' })
  }

  async function saveTemplate(t: Template) {
    setTemplate(t)
    cacheTemplate(t)
    if (!features.templates || !organisationId) return
    const { error } = await supabase.from('tagger_templates').upsert(
      { organisation_id: organisationId, name: t.name, template: t },
      { onConflict: 'organisation_id,name' },
    )
    if (error) setFlash(`Template saved on this device only (${error.message})`)
  }

  function exportContext(m: TaggerMatch): ExportContext {
    return { matchName: `${m.date ?? ''} ${matchLabel(m)}`.trim(), date: m.date, secondHalfStart, template, squad }
  }

  /** Write this match's graded squad actions into match_events (the VEI layer). */
  async function sendToVei() {
    if (!match || !organisationId || !syncRef.current) return
    setSendingVei(true)
    setVeiResult(null)
    try {
      await syncRef.current.flush()
      if (syncRef.current.pendingCount() > 0) throw new Error('Some tags haven’t saved yet. Try again once the status says saved.')
      const lineupIds = new Set(squad.filter(p => p.inLineup).map(p => p.id))
      const built = buildVeiRows(events, template, { matchId: match.id, organisationId, lineupIds })
      for (let i = 0; i < built.rows.length; i += 500) {
        const { error } = await supabase.from('match_events').upsert(built.rows.slice(i, i + 500), { onConflict: 'tagger_event_id' })
        if (error) throw error
      }
      // Remove VEI rows for tagger events that no longer qualify (ungraded, player removed, deleted).
      const { data: linked, error: linkErr } = await supabase.from('match_events').select('id, tagger_event_id')
        .eq('match_id', match.id).not('tagger_event_id', 'is', null)
      if (linkErr) throw linkErr
      const sent = new Set(built.rows.map(r => r.tagger_event_id))
      const stale = (linked ?? []).filter(r => !sent.has(r.tagger_event_id as string)).map(r => r.id as string)
      for (let i = 0; i < stale.length; i += 100) {
        const { error: delErr } = await supabase.from('match_events').delete().in('id', stale.slice(i, i + 100))
        if (delErr) throw delErr
      }
      const skipped = Object.entries(built.skipped).filter(([, n]) => n > 0).map(([why, n]) => `${n} ${why}`)
      setVeiResult({
        tone: 'ok',
        text: `Sent ${built.rows.length} action${built.rows.length === 1 ? '' : 's'} to VEI.`
          + (skipped.length ? ` Not sent: ${skipped.join(', ')}.` : '')
          + (built.notInLineup ? ` ${built.notInLineup} belong to players who aren’t in this match’s lineup, so VEI won’t count them until they’re added.` : ''),
      })
    } catch (err) {
      setVeiResult({ tone: 'error', text: `Couldn’t send to VEI: ${err instanceof Error ? err.message : String(err)}` })
    } finally {
      setSendingVei(false)
    }
  }

  function chooseMatch(id: string) {
    sessionRef.current()
    setVeiResult(null)
    setResume(null)
    setFiles({ 1: null, 2: null })
    setActiveHalf(1)
    setMatchId(id || null)
    setSelectedId(null)
    setEvents([])
    router.replace(id ? `/tagger?match=${id}` : '/tagger', { scroll: false })
  }

  function setFile(half: 1 | 2, f: File) {
    setFiles(prev => ({ ...prev, [half]: f }))
    if (resume && resume.half === half) {
      // Same file as before the refresh → carry on from the saved position; a different file starts at 0.
      if (f.name !== resume.name) pendingSeek.current = null
      setResume(null)
    }
    if (half === 1 && match && match.video_file !== f.name) void saveMatch({ video_file: f.name })
  }

  function onVideoLoaded(duration: number) {
    if (halves && activeHalf === 1 && secondHalfStart === null && duration) {
      // Natural default: half 2's clock carries on from the end of the half-1 file.
      void saveMatch({ second_half_start: round2(duration) })
    }
    const p = pendingSeek.current
    if (p && video.current) {
      pendingSeek.current = null
      if (p.rate) video.current.setRate(p.rate)
      if (p.play) video.current.playRange(p.t, p.end)
      else video.current.seek(p.t)
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  const syncLabel = status.state === 'saved'
    ? (status.lastSaved ? 'All changes saved' : 'Saved')
    : status.state === 'saving' ? `Saving… (${status.pending})`
    : status.state === 'offline' ? `Offline — ${status.pending} change${status.pending === 1 ? '' : 's'} kept on this device`
    : `Not saved (${status.pending}) — retrying`
  const syncColor = status.state === 'saved' ? '#22C55E' : status.state === 'saving' ? '#F59E0B' : '#EF4444'

  return (
    <div style={{ background: '#FFFFFF', minHeight: '100vh', padding: '20px 24px', fontFamily: 'Inter, sans-serif', color: '#111' }}>
      <input
        ref={fileInput}
        type="file"
        accept="video/*,.mp4,.mov,.m4v,.mkv"
        style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) setFile(pickingHalf.current, f); e.target.value = '' }}
      />

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0 }}>Tagger</h1>
        <select
          aria-label="Match"
          data-tour="match"
          value={matchId ?? ''}
          onChange={e => chooseMatch(e.target.value)}
          style={{ border: '1px solid #E5E7EB', borderRadius: '8px', padding: '7px 10px', fontSize: '14px', fontFamily: 'inherit', minWidth: 240 }}
        >
          <option value="">Choose a match…</option>
          {matches.map(m => <option key={m.id} value={m.id}>{m.date ?? '—'} · {matchLabel(m)}</option>)}
        </select>
        {match && (
          <select
            aria-label="Venue"
            value={match.venue_id ?? ''}
            onChange={e => void saveMatch({ venue_id: e.target.value || null })}
            style={{ border: '1px solid #E5E7EB', borderRadius: '8px', padding: '7px 10px', fontSize: '14px', fontFamily: 'inherit' }}
          >
            <option value="">Venue (default {DEFAULT_DIMS.length}×{DEFAULT_DIMS.width} m)</option>
            {venues.map(v => <option key={v.id} value={v.id}>{v.name} · {Number(v.length_m)}×{Number(v.width_m)} m{v.confirmed ? '' : ' (placeholder)'}</option>)}
          </select>
        )}
        <span style={{ flex: 1 }} />
        {match && (
          <span style={{ fontSize: '12px', color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: 6 }} title={status.message}>
            <span style={{ width: 8, height: 8, borderRadius: 9999, background: syncColor }} />{syncLabel}
          </span>
        )}
        {match && (
          <>
            <span style={{ fontSize: '12px', color: '#9CA3AF' }}>Export</span>
            <button type="button" title="Spreadsheet: one row per event, a column per label group" onClick={() => download(`${fileBase(match)}.csv`, eventsToCoachCsv(events, exportContext(match)), 'text/csv')} style={ghostBtn} disabled={!events.length}>CSV</button>
            <button type="button" title="Sportscode XML: opens in Sportscode, Nacsport, Metrica Play, Hudl" onClick={() => download(`${fileBase(match)}.xml`, eventsToSportscodeXml(events, exportContext(match)), 'application/xml')} style={ghostBtn} disabled={!events.length}>XML</button>
            <button type="button" title="Raw event rows (backup)" onClick={() => download(`${fileBase(match)}.json`, eventsToJson(events), 'application/json')} style={ghostBtn} disabled={!events.length}>JSON</button>
            {isTagger ? (
              <button
                type="button"
                onClick={() => void submitForReview()}
                data-tour="handover"
                disabled={handover.busy || !events.length}
                title="Save everything and send this match to your reviewer"
                style={{ ...ghostBtn, background: '#111', color: '#fff', borderColor: '#111' }}
              >
                {handover.busy ? 'Submitting…' : match.tagging_status === 'submitted' ? 'Submitted ✓ · send again' : match.tagging_status === 'reviewed' ? 'Reviewed ✓ · send again' : 'Submit for review'}
              </button>
            ) : (
            <button
              type="button"
              onClick={() => void sendToVei()}
              data-tour="handover"
              disabled={!features.veiLink || sendingVei || !events.length}
              title={features.veiLink ? 'Write graded squad actions into this match’s VEI events' : 'Needs the tagger part-2 migration'}
              style={{ ...ghostBtn, background: features.veiLink ? '#111' : '#F3F4F6', color: features.veiLink ? '#fff' : '#9CA3AF', borderColor: features.veiLink ? '#111' : '#E5E7EB' }}
            >
              {sendingVei ? 'Sending…' : 'Send to VEI'}
            </button>
            )}
            {SHOW_CREATE_CLIPS && features.clips && (
              <button type="button" onClick={() => setClipsOpen(true)} disabled={clipsOpen || sendingVei || loadingEvents} title="Cut a clip of every graded action for the players’ page" style={ghostBtn}>
                Create clips
              </button>
            )}
          </>
        )}
        {match && !isTagger && organisationId && (
          <LineupButton
            match={{ id: match.id, organisationId, label: matchLabel(match), homeTeam: match.home_team, awayTeam: match.away_team }}
            onChanged={() => void reloadLineup()}
            style={ghostBtn}
          />
        )}
        <button type="button" onClick={() => setTourOpen(true)} title="Step-by-step guide to the tagger" style={{ ...ghostBtn, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 16, height: 16, borderRadius: 9999, background: '#111', color: '#fff', fontSize: 11, fontWeight: 700, lineHeight: '16px', textAlign: 'center' }}>?</span>
          Help
        </button>
        {!isTagger && <Link href={`/tagger/import${matchId ? `?match=${matchId}` : ''}`} style={{ ...ghostBtn, textDecoration: 'none' }}>Import tags</Link>}
      </div>

      {setupError && <Banner tone="error">{setupError}</Banner>}
      {loadError && <Banner tone="error">{loadError}</Banner>}
      {matchSaveError && <Banner tone="warn">{matchSaveError}</Banner>}
      {handover.message && <Banner tone={handover.tone === 'ok' ? 'ok' : 'error'}>{handover.message}</Banner>}
      {!isTagger && match?.tagging_status === 'submitted' && (
        <Banner tone="warn">
          {match.submitted_by_name ?? 'A tagger'} submitted this match for review{match.submitted_at ? ` on ${new Date(match.submitted_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.
          Set results and grades in <button type="button" onClick={() => setTab('review')} style={linkBtn}>Review</button>, then{' '}
          <button type="button" disabled={handover.busy} onClick={() => void markReviewed()} style={{ ...ghostBtn, padding: '2px 10px', fontSize: '12px', background: '#111', color: '#fff', borderColor: '#111' }}>Mark reviewed</button>
        </Banner>
      )}
      {!isTagger && match?.tagging_status === 'reviewed' && match.reviewed_at && (
        <div style={{ fontSize: '12px', color: '#166534', marginBottom: 8 }}>✓ Reviewed {new Date(match.reviewed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}{match.submitted_by_name ? ` · tagged by ${match.submitted_by_name}` : ''}</div>
      )}
      {veiResult && (
        <Banner tone={veiResult.tone === 'ok' ? 'ok' : 'error'}>
          {veiResult.text}{' '}
          {veiResult.tone === 'ok' && match && <Link href={`/performance/matches/${match.id}/grade`} style={{ color: 'inherit' }}>Review and compute VEI →</Link>}
        </Banner>
      )}
      {match && features.clips && clipsOpen && organisationId && !loadingEvents && (
        <ClipMaker
          key={match.id} refresh={veiResult}
          matchId={match.id} organisationId={organisationId} events={events}
          halves={halves} secondHalfStart={secondHalfStart} files={files}
          onClose={() => setClipsOpen(false)}
        />
      )}
      {match && !features.playerId && <Banner tone="warn">Player picks are shown but not saved to the database until the tagger part-2 migration is applied (supabase/migrations/20261130010000_tagger_templates_vei_link.sql).</Banner>}
      {status.state === 'error' && status.message && <Banner tone="error">Autosave error: {status.message}. Changes are kept on this device and retried.</Banner>}
      {venue && !venue.confirmed && <Banner tone="warn">{venue.name} uses a placeholder size ({Number(venue.length_m)} × {Number(venue.width_m)} m) until it’s measured.</Banner>}

      {!match ? (
        <div style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '40px', textAlign: 'center', color: '#6B7280' }}>
          Choose a match to start tagging. Matches are created under{' '}
          <Link href="/performance/matches/new" style={{ color: '#111' }}>Performance → Matches</Link>.
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', alignItems: 'start' }}>
          {/* Left: video + codes */}
          <div style={{ flex: '3 1 520px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px', flexWrap: 'wrap', fontSize: '13px' }}>
              <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center', color: '#6B7280' }}>
                <input type="checkbox" checked={halves} onChange={e => { setHalves(e.target.checked); setActiveHalf(1) }} /> One file per half
              </label>
              {halves ? ([1, 2] as const).map(h => (
                <span key={h} style={{ display: 'inline-flex', gap: 4 }}>
                  <button type="button" onClick={() => setActiveHalf(h)} style={{ ...ghostBtn, padding: '4px 10px', background: activeHalf === h ? '#111' : '#fff', color: activeHalf === h ? '#fff' : '#111' }}>
                    Half {h}{files[h] ? '' : ' (no file)'}
                  </button>
                  <button type="button" onClick={() => void pickFile(h)} style={{ ...ghostBtn, padding: '4px 8px' }}>Open…</button>
                </span>
              )) : (
                <button type="button" onClick={() => void pickFile(1)} style={{ ...ghostBtn, padding: '4px 10px' }}>
                  {files[1] ? `${files[1].name} · change` : 'Open video…'}
                </button>
              )}
              <span style={{ color: '#9CA3AF' }}>
                2nd half starts at{' '}
                <TimeInput value={secondHalfStart} onCommit={v => void saveMatch({ second_half_start: v })} />
                {!halves && (
                  <button
                    type="button"
                    onClick={() => video.current && void saveMatch({ second_half_start: round2(video.current.getTime()) })}
                    style={{ ...ghostBtn, padding: '2px 8px', marginLeft: 6, fontSize: '12px' }}
                    title="Set the 2nd-half kick-off to the current video time"
                  >
                    set to now
                  </button>
                )}
              </span>
              <span style={{ flex: 1 }} />
              <label style={{ color: '#9CA3AF' }}>
                Frame step{' '}
                <select value={fps} onChange={e => setFps(Number(e.target.value))} style={{ border: '1px solid #E5E7EB', borderRadius: 6, fontSize: '12px', fontFamily: 'inherit' }}>
                  {FPS_OPTIONS.map(f => <option key={f} value={f}>{f} fps</option>)}
                </select>
              </label>
            </div>
            {resume && resume.matchId === match.id && !currentFile && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E3A8A', borderRadius: 8, padding: '8px 12px', fontSize: '13px', marginBottom: 8 }}>
                <span>Pick up where you left off: <strong>{resume.name}</strong>{halves ? ` (half ${resume.half})` : ''} at {fmtTime(resume.time).replace(/\.\d+$/, '')}. Your tags are all saved.</span>
                <button type="button" onClick={() => void resumeVideo()} style={{ ...ghostBtn, background: '#111', color: '#fff', borderColor: '#111', padding: '4px 12px' }}>
                  {resume.remembered ? 'Reopen video' : 'Open the video again'}
                </button>
              </div>
            )}
            {!files[1] && !resume && match.video_file && (
              <div style={{ fontSize: '12px', color: '#6B7280', marginBottom: 6 }}>Last video used for this match: <strong>{match.video_file}</strong></div>
            )}

            <div data-tour="video">
            <VideoPlayer
              key={halves ? `half-${activeHalf}` : 'single'}
              ref={video}
              file={currentFile}
              fps={fps}
              markers={markers}
              onMarkerClick={id => selectEvent(id)}
              onLoaded={onVideoLoaded}
              onPickFile={() => void pickFile(halves ? activeHalf : 1)}
              onDropFile={(f, handle) => {
                const h = halves ? activeHalf : 1
                setFile(h, f)
                void handle?.then(fh => { if (fh && fh.kind === 'file' && matchId) void rememberVideo(matchId, h, fh as FileSystemFileHandle) })
              }}
              emptyLabel={halves ? `Drop the half-${activeHalf} video here or click to open (it stays on this computer)` : undefined}
            />
            </div>

            <div data-tour="team" style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '12px 0 8px' }}>
              <span style={sectionLabel}>Tag</span>
              <span style={{ fontSize: '12px', color: '#6B7280' }}>Team for new tags (`):</span>
              {teams.map(t => (
                <button key={t} type="button" onClick={() => setTeam(t)} style={{ ...pillBtn, background: activeTeam === t ? '#111' : '#fff', color: activeTeam === t ? '#fff' : '#111' }}>{t}</button>
              ))}
              <span style={{ flex: 1 }} />
              {flash && <span style={{ fontSize: '12px', background: '#111', color: '#fff', borderRadius: 9999, padding: '3px 10px' }}>{flash}</span>}
            </div>
            <div data-tour="codes">
            <CodePanel
              template={template}
              counts={counts}
              disabled={!currentFile}
              onTag={addTag}
              onChange={t => void saveTemplate(t)}
              shared={features.templates && !!organisationId}
              canEdit={!isTagger}
            />
            </div>
            <Shortcuts template={template} canGrade={!isTagger} />
          </div>

          {/* Right: tabs */}
          <div style={{ flex: '1 1 360px', minWidth: 0, border: '1px solid #E5E7EB', borderRadius: '10px', padding: '14px 16px', position: 'sticky', top: 12, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto' }}>
            <div data-tour="tabs" style={{ display: 'flex', gap: '18px', borderBottom: '1px solid #E5E7EB', marginBottom: '12px' }}>
              {([['tag', `Live (${events.length})`], ['review', `Review${ungraded ? ` · ${ungraded} ungraded` : ''}`], ['charts', 'Charts']] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)} style={{
                  background: 'none', border: 'none', padding: '6px 0', fontSize: '13px', fontFamily: 'inherit', cursor: 'pointer',
                  borderBottom: tab === k ? '2px solid #111' : '2px solid transparent', fontWeight: tab === k ? 600 : 500, color: tab === k ? '#111' : '#6B7280',
                }}>{l}</button>
              ))}
            </div>

            {loadingEvents && <div style={{ fontSize: '13px', color: '#9CA3AF' }}>Loading events…</div>}
            {missingTeam > 0 && tab !== 'charts' && (
              <Banner tone="warn">
                {missingTeam} event{missingTeam === 1 ? '' : 's'} with no team.{' '}
                <button type="button" onClick={() => { setTab('review'); setFilters({ ...EMPTY_FILTERS, team: '(none)' }) }} style={linkBtn}>Show them</button>
              </Banner>
            )}

            {tab !== 'tag' && (
              <FilterBar
                filters={filters}
                onChange={setFilters}
                actions={actions}
                teams={teams}
                players={players}
                hasSecondHalf={secondHalfStart !== null}
                count={filtered.length}
                total={events.length}
              />
            )}

            {tab === 'charts' ? (
              <Charts events={filtered} dims={dims} onSelect={id => { setTab('review'); selectEvent(id) }} />
            ) : (
              <>
                <div ref={listRef} data-tour="events" style={{ maxHeight: tab === 'tag' ? 200 : 280, overflowY: 'auto', border: '1px solid #E5E7EB', borderRadius: 8, marginBottom: 14 }}>
                  {(tab === 'tag' ? events.slice(-60).reverse() : filtered).map(e => (
                    <EventRow
                      key={e.id}
                      e={e}
                      color={colorFor(codes, e.action)}
                      active={e.id === selectedId}
                      half={secondHalfStart !== null ? halfOf(e.t, secondHalfStart) : null}
                      onClick={() => selectEvent(e.id)}
                      onDelete={() => { deleteEvent(e.id); setFlash(`Deleted ${e.action} @ ${fmtTime(e.t)}`) }}
                    />
                  ))}
                  {!events.length && !loadingEvents && <div style={{ padding: 16, fontSize: '13px', color: '#9CA3AF' }}>No events yet. Open the video and press a code key.</div>}
                </div>
                {selected && features.clips && <ClipVisibility key={`clip-${selected.id}`} eventId={selected.id} />}
                {selected ? (
                  <EventEditor
                    key={selected.id}
                    event={selected}
                    color={colorFor(codes, selected.action)}
                    dims={dims}
                    hasEnd={hasEndPoint(codes, selected.action)}
                    teams={teams}
                    players={players}
                    squad={squad}
                    template={template}
                    canGrade={!isTagger}
                    mirror={mirror}
                    onMirror={setMirror}
                    onChange={p => updateEvent(selected.id, p)}
                    onDelete={() => deleteEvent(selected.id)}
                    onReplay={() => playEvent(selected)}
                  />
                ) : (
                  <div style={{ fontSize: '13px', color: '#9CA3AF' }}>Select an event to edit, grade and place it.</div>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <HelpTour open={tourOpen} onClose={() => setTourOpen(false)} isTagger={isTagger} keys={{ success: template.successKey, fail: template.failKey }} />
    </div>
  )
}

// ─── Small pieces

async function fetchLineup(supabase: ReturnType<typeof createClient>, matchId: string): Promise<SquadPlayer[]> {
  const { data: rows } = await supabase.from('match_lineups').select('player_id, position_group, team, players(id, name, shirt_number)').eq('match_id', matchId)
  return (rows ?? []).flatMap(r => {
    const p = r.players as unknown as { id: string; name: string; shirt_number: number | null } | { id: string; name: string; shirt_number: number | null }[] | null
    return (Array.isArray(p) ? p : p ? [p] : []).map(x => ({ id: x.id, name: x.name, shirt_number: x.shirt_number, position_group: (r.position_group as string) ?? null, team: (r.team as string) ?? null, inLineup: true }))
  })
}

// ────────────────────────────────────────────────────────────

function EventRow({ e, color, active, half, onClick, onDelete }: { e: TagEvent; color: string; active: boolean; half: number | null; onClick: () => void; onDelete: () => void }) {
  return (
    <div
      data-id={e.id}
      onClick={onClick}
      style={{
        display: 'grid', gridTemplateColumns: '8px 64px 1fr auto auto 18px', gap: 8, alignItems: 'center',
        padding: '5px 10px', fontSize: '12px', cursor: 'pointer', borderBottom: '1px solid #F3F4F6',
        background: active ? '#F3F4F6' : '#fff',
      }}
    >
      <span style={{ width: 8, height: 8, borderRadius: 9999, background: color }} />
      <span style={{ fontVariantNumeric: 'tabular-nums', color: '#6B7280' }}>{half ? `${half}H ` : ''}{fmtTime(e.t).replace(/\.\d+$/, '')}</span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        <strong>{e.action}</strong>{' '}
        <span style={{ color: e.team ? '#6B7280' : '#EF4444' }}>{e.player ?? ''}{e.team ? ` · ${e.team}` : ' · no team'}</span>
      </span>
      <span style={{ color: e.success === true ? '#22C55E' : e.success === false ? '#EF4444' : '#D1D5DB' }}>
        {e.success === true ? '✓' : e.success === false ? '✗' : '·'}{e.x !== null ? ' ⌖' : ''}
      </span>
      <span style={{ minWidth: 22, textAlign: 'right', fontWeight: 600, color: e.grade === null ? '#D1D5DB' : '#111' }}>
        {e.grade === null ? '–' : e.grade > 0 ? `+${e.grade}` : e.grade}
      </span>
      <button
        type="button"
        aria-label={`Delete ${e.action} at ${fmtTime(e.t)}`}
        title="Delete this tag (Delete key)"
        onClick={ev => { ev.stopPropagation(); onDelete() }}
        onKeyDown={ev => ev.stopPropagation()}
        style={{ background: 'none', border: 'none', padding: 0, width: 18, height: 18, lineHeight: '18px', borderRadius: 4, color: '#9CA3AF', cursor: 'pointer', fontSize: 15, fontFamily: 'inherit' }}
        onMouseEnter={ev => { ev.currentTarget.style.color = '#EF4444'; ev.currentTarget.style.background = '#FEF2F2' }}
        onMouseLeave={ev => { ev.currentTarget.style.color = '#9CA3AF'; ev.currentTarget.style.background = 'none' }}
      >
        ×
      </button>
    </div>
  )
}

function TimeInput({ value, onCommit }: { value: number | null; onCommit: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? '' : fmtTime(value))
  function commit() {
    if (draft === null) return
    const s = draft.trim()
    setDraft(null)
    if (!s) { onCommit(null); return }
    const parts = s.split(':').map(Number)
    if (parts.some(Number.isNaN)) return
    const secs = parts.reduce((acc, p) => acc * 60 + p, 0)
    onCommit(round2(secs))
  }
  return (
    <input
      value={shown}
      placeholder="mm:ss"
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur() }}
      style={{ width: 80, border: '1px solid #E5E7EB', borderRadius: 6, padding: '2px 6px', fontSize: '12px', fontFamily: 'inherit' }}
    />
  )
}

function Shortcuts({ template, canGrade }: { template: Template; canGrade: boolean }) {
  const rows = [
    ['Space', 'play / pause'], ['← →', 'skip 5 s (Shift: 10 s)'], ['[ ]', 'speed down / up'], [', .', 'frame back / forward'],
    ['letters', 'tag (see codes)'], ['⌘Z', 'undo last tag'], ['`', 'switch team'], ['↑ ↓', 'previous / next event'],
    ...(canGrade ? [['− 0 1 2', 'grade −1 / 0 / +1 / +2']] : []), [`${template.successKey.toUpperCase()} ${template.failKey.toUpperCase()}`, 'success / fail'],
    ['Enter', 'replay clip'], ['⌫', 'delete selected tag'], ['Esc', 'leave a text box'],
  ]
  return (
    <div data-tour="shortcuts" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 14, fontSize: '12px', color: '#6B7280' }}>
      {rows.map(([k, d]) => (
        <span key={k}><kbd style={{ background: '#F3F4F6', borderRadius: 4, padding: '1px 5px', color: '#111', fontFamily: 'inherit' }}>{k}</kbd> {d}</span>
      ))}
    </div>
  )
}

const BANNER = {
  error: { bg: '#FEF2F2', fg: '#991B1B', border: '#FECACA' },
  warn: { bg: '#FFFBEB', fg: '#92400E', border: '#FDE68A' },
  ok: { bg: '#F0FDF4', fg: '#166534', border: '#BBF7D0' },
}

function Banner({ tone, children }: { tone: keyof typeof BANNER; children: React.ReactNode }) {
  const c = BANNER[tone]
  return (
    <div style={{
      background: c.bg, color: c.fg,
      border: `1px solid ${c.border}`, borderRadius: 8, padding: '8px 12px', fontSize: '13px', marginBottom: 10,
    }}>
      {children}
    </div>
  )
}

function fileBase(m: TaggerMatch) {
  return `allign-events-${m.date ?? 'match'}-${(m.opponent ?? m.id).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
}

const ghostBtn: React.CSSProperties = {
  background: '#fff', color: '#111', border: '1px solid #E5E7EB', borderRadius: '8px', padding: '7px 12px',
  fontSize: '13px', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit',
}
const pillBtn: React.CSSProperties = {
  border: '1px solid #111', borderRadius: 9999, padding: '3px 12px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
}
const linkBtn: React.CSSProperties = { background: 'none', border: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }
const sectionLabel: React.CSSProperties = { fontSize: '10px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.07em' }
