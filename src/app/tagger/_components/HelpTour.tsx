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
        ? <>You’ll watch a match, tag every action, and send it to your coach for review. This takes about a minute. You can reopen it from <strong>Help</strong> at the top.</>
        : <>Tag a match, review it, grade it and send it to VEI. You can reopen this guide from <strong>Help</strong> at the top.</>,
    },
    {
      title: '1. Pick the match',
      target: 'match',
      body: <>Choose the fixture from this list. {isTagger ? 'Your coach sets the matches up for you.' : 'New fixtures are created under Matches → New Match.'}</>,
    },
    {
      title: '2. Open the video',
      target: 'video',
      body: <>Click the black box (or <strong>Open video…</strong>) and choose the match video on your computer, or drag it in. It stays on your computer and is never uploaded. If the page refreshes, it offers to reopen the video where you left off.</>,
    },
    {
      title: '3. Tag each action',
      target: 'codes',
      body: <>When something happens, press its key: <K>P</K> pass, <K>S</K> shot, <K>D</K> dribble, <K>C</K> carry, <K>T</K> tackle, <K>I</K> interception, <K>H</K> header. Or click the button. Every tag saves automatically.</>,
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
        body: <>When you’ve finished the match, press <strong>Submit for review</strong>. Your coach gets a notification and adds results and grades. Added more tags afterwards? Just submit again.</>,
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

export default function HelpTour({ open, onClose, isTagger, keys }: { open: boolean; onClose: () => void; isTagger: boolean; keys: { success: string; fail: string } }) {
  const all = steps(isTagger, keys)
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const step = all[Math.min(i, all.length - 1)]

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
  // Keep the card off the highlighted element: bottom-right by default, top-right if it would cover it.
  const coversTarget = !!rect && typeof window !== 'undefined'
    && rect.bottom > window.innerHeight - 280 && rect.right > window.innerWidth - 420

  return (
    <div role="dialog" aria-modal="true" aria-label="Tagger walkthrough" style={{ position: 'fixed', inset: 0, zIndex: 100, fontFamily: 'Inter, sans-serif' }}>
      {/* Dim everything except the highlighted element */}
      {rect ? (
        <div style={{
          position: 'fixed', left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2,
          borderRadius: 10, boxShadow: '0 0 0 9999px rgba(17,17,17,0.45)', outline: '2px solid #3B82F6', transition: 'all 0.2s', pointerEvents: 'none',
        }} />
      ) : (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(17,17,17,0.45)' }} onClick={close} />
      )}

      {/* The card */}
      <div style={{
        position: 'fixed', right: 24, ...(coversTarget ? { top: 24 } : { bottom: 24 }), width: 'min(380px, calc(100vw - 32px))', background: '#fff', color: '#111',
        borderRadius: 14, boxShadow: '0 12px 40px rgba(0,0,0,0.25)', padding: '18px 20px 16px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#3B82F6' }}>Tagger guide</span>
          <span style={{ fontSize: 11, color: '#9CA3AF' }}>{i + 1} / {all.length}</span>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={close} aria-label="Close guide" style={{ background: 'none', border: 'none', fontSize: 18, lineHeight: 1, color: '#9CA3AF', cursor: 'pointer' }}>×</button>
        </div>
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
