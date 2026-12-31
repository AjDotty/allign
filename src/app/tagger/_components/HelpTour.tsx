'use client'

import { useCallback, useEffect, useLayoutEffect, useState } from 'react'

/**
 * Step-by-step walkthrough for the tagger: a small card with Back / Next that highlights the
 * part of the page each step is about (elements marked with data-tour="…"). Opens by itself
 * the first time on this device, and from the Help button any time.
 */

type Step = { title: string; body: React.ReactNode; target?: string }

const kbd: React.CSSProperties = { background: '#F3F4F6', border: '1px solid #E5E7EB', borderRadius: 4, padding: '0 5px', fontSize: 12, fontFamily: 'inherit', color: '#111' }
const K = ({ children }: { children: React.ReactNode }) => <kbd style={kbd}>{children}</kbd>

function steps(isTagger: boolean, keys: { success: string; fail: string }): Step[] {
  const common: Step[] = [
    {
      title: 'Welcome to the tagger',
      body: isTagger
        ? <>You’ll watch a match, tag every action, then send it to your manager, who reviews it and does the final grading. This guide takes about a minute. You can reopen it from <strong>Help</strong> at the top.</>
        : <>Tag a match, review it, grade it and send it to VEI. You can reopen this guide from <strong>Help</strong> at the top.</>,
    },
    {
      title: '1. Pick the match',
      target: 'match',
      body: <>Choose the fixture from this list. {isTagger ? 'Your manager sets the matches up for you.' : 'New fixtures are created under Matches → New Match.'}</>,
    },
    {
      title: '2. Open the video',
      target: 'video',
      body: <>Click the black box (or <strong>Open video…</strong>) and choose the match video on your computer, or drag it in. It stays on your computer and is never uploaded. If the page refreshes, it offers to reopen the video where you left off.</>,
    },
    {
      title: '3. Tag each action',
      target: 'codes',
      body: <>When something happens, press its key: <K>P</K> pass, <K>S</K> shot, <K>D</K> dribble, <K>C</K> carry, <K>T</K> tackle, <K>I</K> interception, <K>H</K> header, <K>R</K> recovery. Or click the button. Every tag saves automatically. For defending: <strong>interception</strong> cuts out an opponent’s pass, <strong>tackle</strong> takes the ball off an opponent, <strong>clearance</strong> gets it out of danger without finding a team-mate, and <strong>recovery</strong> picks up a loose ball.</>,
    },
    {
      title: '4. Which team?',
      target: 'team',
      body: <>New tags go to the highlighted team. Press <K>`</K> (the key left of 1) to switch teams.</>,
    },
    {
      title: '5. Fill in the details',
      target: 'events',
      body: <>Click a tag in this list (or use <K>↑</K> <K>↓</K>) to open it below. Then pick the player, mark it <K>{keys.success.toUpperCase()}</K> success or <K>{keys.fail.toUpperCase()}</K> fail, click the pitch where it happened (click again for where a pass or shot ended), and add any labels.</>,
    },
    {
      title: '6. Fix mistakes',
      target: 'events',
      body: <>Tagged by accident? Click the <strong>×</strong> on its row, or press <K>Delete</K> with it selected. <K>⌘</K>+<K>Z</K> undoes the last tag. <K>Enter</K> replays the selected clip.</>,
    },
    {
      title: '7. Control the video',
      target: 'shortcuts',
      body: <><K>Space</K> play / pause · <K>←</K> <K>→</K> skip 5 seconds (hold Shift for 10) · <K>[</K> <K>]</K> slower / faster · <K>,</K> <K>.</K> one frame back / forward. All the keys are listed here. If keys stop working, press <K>Esc</K> to leave a text box.</>,
    },
  ]
  const end: Step[] = isTagger
    ? [{
        title: '8. Send it for review',
        target: 'handover',
        body: <>When you’ve finished the match, press <strong>Submit for review</strong>. It goes to your manager, who gets a notification, checks your tags and does the final grading. You don’t grade or send anything anywhere else. Added more tags afterwards? Just submit again.</>,
      }]
    : [
        {
          title: '8. Review and grade',
          target: 'tabs',
          body: <>Open <strong>Review</strong> to filter tags (e.g. ungraded only) and grade them with <K>−</K> <K>0</K> <K>1</K> <K>2</K>. When a tagger submits a match you get a notification on the bell; press <strong>Mark reviewed</strong> when you’re done.</>,
        },
        {
          title: '9. Send to VEI and export',
          target: 'handover',
          body: <><strong>Send to VEI</strong> adds graded squad actions to the player reports. <strong>CSV</strong>, <strong>XML</strong> and <strong>JSON</strong> download the tags for spreadsheets or other analysis software.</>,
        },
      ]
  return [...common, ...end, { title: 'You’re all set', body: <>That’s everything. If you get stuck, open <strong>Help</strong> at the top of the tagger to see these steps again.</> }]
}

const seenKey = (role: string) => `allign.tagger.tour.v1.${role}`

export function useTourAutoOpen(role: string | null): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let seen = true
    try { seen = localStorage.getItem(seenKey(role ?? 'staff')) === '1' } catch { /* storage blocked: don't nag */ }
    if (!seen) void Promise.resolve().then(() => setOpen(true))
  }, [role])
  const set = useCallback((o: boolean) => {
    setOpen(o)
    if (!o) { try { localStorage.setItem(seenKey(role ?? 'staff'), '1') } catch { /* ignore */ } }
  }, [role])
  return [open, set]
}

/** The name shown on the highlight and in the card for each part of the screen. */
function subjectFor(target: string | undefined, isTagger: boolean): string | null {
  switch (target) {
    case 'match': return 'Match picker'
    case 'video': return 'Match video'
    case 'codes': return 'Tag buttons'
    case 'team': return 'Team for new tags'
    case 'events': return 'Your tags'
    case 'shortcuts': return 'Keyboard shortcuts'
    case 'tabs': return 'Review tab'
    case 'handover': return isTagger ? 'Submit for review' : 'Send to VEI & exports'
    default: return null
  }
}

const BLUE = '#2563EB'

export default function HelpTour({ open, onClose, isTagger, keys }: { open: boolean; onClose: () => void; isTagger: boolean; keys: { success: string; fail: string } }) {
  const all = steps(isTagger, keys)
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [cardH, setCardH] = useState(240)
  const [cardEl, setCardEl] = useState<HTMLDivElement | null>(null)
  const step = all[Math.min(i, all.length - 1)]
  const subject = subjectFor(step.target, isTagger)

  // Measure the card so it can sit right next to the highlight.
  useLayoutEffect(() => {
    if (!cardEl) return
    const ro = new ResizeObserver(() => setCardH(cardEl.offsetHeight))
    ro.observe(cardEl)
    return () => ro.disconnect()
  }, [cardEl])

  // Find and follow the highlighted element (it may scroll or resize).
  useLayoutEffect(() => {
    if (!open) return
    const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const update = () => setRect(el ? el.getBoundingClientRect() : null)
    update()
    const t = setTimeout(update, 350) // after the smooth scroll
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => { clearTimeout(t); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true) }
  }, [open, step.target])

  function close() { setI(0); onClose() }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // Keep tagger shortcuts from firing while the guide is open.
      if (e.key === 'Escape') { e.preventDefault(); setI(0); onClose() }
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); setI(n => Math.min(n + 1, all.length - 1)) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setI(n => Math.max(n - 1, 0)) }
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose, all.length])

  if (!open) return null
  const last = i === all.length - 1
  const pad = 6
  const gap = 16
  const vw = typeof window === 'undefined' ? 1024 : window.innerWidth
  const vh = typeof window === 'undefined' ? 768 : window.innerHeight
  const cardW = Math.min(380, vw - 32)

  // Place the card next to the highlight (below it, else above it, else the corner) with an arrow pointing at it.
  let card: React.CSSProperties = { right: 24, bottom: 24 }
  let arrow: { side: 'top' | 'bottom'; x: number } | null = null
  if (rect) {
    const left = Math.min(Math.max(rect.left, 16), vw - cardW - 16)
    const below = rect.bottom + pad + gap
    const above = rect.top - pad - gap - cardH
    const pointX = Math.min(Math.max(rect.left + Math.min(rect.width / 2, 60) - left, 24), cardW - 24)
    if (below + cardH <= vh - 12) { card = { left, top: below }; arrow = { side: 'top', x: pointX } }
    else if (above >= 12) { card = { left, top: above }; arrow = { side: 'bottom', x: pointX } }
    else if (rect.bottom > vh - 280 && rect.right > vw - 420) card = { right: 24, top: 24 }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Tagger walkthrough" style={{ position: 'fixed', inset: 0, zIndex: 100, fontFamily: 'Inter, sans-serif' }}>
      {/* Dim everything except the highlighted element */}
      <style>{`
        @keyframes allign-tour-pulse {
          0%   { box-shadow: 0 0 0 9999px rgba(17,17,17,0.6), 0 0 0 0 rgba(37,99,235,0.65); }
          70%  { box-shadow: 0 0 0 9999px rgba(17,17,17,0.6), 0 0 0 14px rgba(37,99,235,0); }
          100% { box-shadow: 0 0 0 9999px rgba(17,17,17,0.6), 0 0 0 0 rgba(37,99,235,0); }
        }
        @media (prefers-reduced-motion: reduce) { .allign-tour-spot { animation: none !important; } }
      `}</style>
      {rect ? (
        <>
          <div className="allign-tour-spot" style={{
            position: 'fixed', left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2,
            borderRadius: 12, border: `3px solid ${BLUE}`, boxShadow: '0 0 0 9999px rgba(17,17,17,0.6)',
            animation: 'allign-tour-pulse 1.6s ease-out infinite', transition: 'left 0.25s, top 0.25s, width 0.25s, height 0.25s', pointerEvents: 'none',
          }} />
          {subject && (
            <div style={{
              // Above the highlight, unless the card is up there, then below it (or just inside if there's no room).
              position: 'fixed', left: Math.max(rect.left - pad, 8),
              top: arrow?.side === 'bottom'
                ? (rect.bottom + pad + 8 + 26 <= vh ? rect.bottom + pad + 8 : rect.bottom - pad - 30)
                : (rect.top - pad - 30 >= 8 ? rect.top - pad - 30 : rect.top - pad + 6),
              background: BLUE, color: '#fff', fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 9999,
              boxShadow: '0 4px 12px rgba(37,99,235,0.35)', pointerEvents: 'none', transition: 'left 0.25s, top 0.25s', whiteSpace: 'nowrap',
            }}>
              {subject}
            </div>
          )}
        </>
      ) : (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,17,17,0.6)' }} onClick={close} />
      )}

      {/* The card */}
      <div ref={setCardEl} style={{
        position: 'fixed', ...card, width: cardW, background: '#fff', color: '#111',
        borderRadius: 14, boxShadow: '0 12px 40px rgba(0,0,0,0.3)', padding: '18px 20px 16px', transition: 'left 0.25s, top 0.25s',
      }}>
        {arrow && (
          <span aria-hidden style={{
            position: 'absolute', left: arrow.x - 8, [arrow.side]: -8, width: 16, height: 16, background: '#fff', transform: 'rotate(45deg)',
            boxShadow: arrow.side === 'top' ? '-2px -2px 4px rgba(0,0,0,0.06)' : '2px 2px 4px rgba(0,0,0,0.06)',
          }} />
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: BLUE }}>Tagger guide</span>
          <span style={{ fontSize: 11, color: '#9CA3AF' }}>{i + 1} / {all.length}</span>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={close} aria-label="Close guide" style={{ background: 'none', border: 'none', fontSize: 18, lineHeight: 1, color: '#9CA3AF', cursor: 'pointer' }}>×</button>
        </div>
        {subject && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#EFF6FF', color: BLUE, border: '1px solid #BFDBFE', borderRadius: 9999, padding: '2px 10px', fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
            <span style={{ width: 7, height: 7, borderRadius: 9999, background: BLUE }} />
            {subject}
          </div>
        )}
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{step.title}</div>
        <div style={{ fontSize: 14, lineHeight: 1.55, color: '#374151' }}>{step.body}</div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16 }}>
          <div style={{ display: 'flex', gap: 4, flex: 1 }}>
            {all.map((_, n) => (
              <button key={n} type="button" aria-label={`Step ${n + 1}`} onClick={() => setI(n)}
                style={{ width: n === i ? 16 : 6, height: 6, borderRadius: 9999, border: 'none', padding: 0, cursor: 'pointer', background: n === i ? '#111' : '#E5E7EB', transition: 'width 0.15s' }} />
            ))}
          </div>
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} style={btn(false)}>Back</button>}
          <button type="button" onClick={() => (last ? close() : setI(i + 1))} style={btn(true)}>{last ? 'Done' : i === 0 ? 'Show me' : 'Next'}</button>
        </div>
      </div>
    </div>
  )
}

function btn(primary: boolean): React.CSSProperties {
  return {
    background: primary ? '#111' : '#fff', color: primary ? '#fff' : '#111', border: primary ? '1px solid #111' : '1px solid #E5E7EB',
    borderRadius: 8, padding: '7px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit',
  }
}
