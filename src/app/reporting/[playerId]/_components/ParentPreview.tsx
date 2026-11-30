'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import type { RadarDimension } from '@/app/performance/players/[id]/_components/RadarChart'

const PlayerRadarChart = dynamic(
  () => import('@/app/performance/players/[id]/_components/RadarChart'),
  { ssr: false }
)

interface Clip {
  id: string
  clipUrl: string
  eventType: string
  grade: number
}

interface DraftSections {
  summary: string
  wentWell: string
  workOn: string
  homeIdea: string
}

interface ParentPreviewProps {
  playerName: string
  matchLabel: string
  playerId: string
  organisationId: string
  draft: DraftSections | null
  savedDraft?: DraftSections | null
  vei?: number | null
  veiChange?: number | null
  radarData?: RadarDimension[]
  wellClip?: Clip | null
  workOnClip?: Clip | null
  isApproved?: boolean
  allowedVideoHost?: string | null
}

// ── Clip URL validation ───────────────────────────────────────────────────────

function isAllowedClipUrl(url: string, allowedHost: string | null): boolean {
  if (!allowedHost) return false
  try {
    return new URL(url).hostname === allowedHost
  } catch {
    return false
  }
}

// ── ClipSlot ──────────────────────────────────────────────────────────────────

function ClipSlot({
  label,
  clip,
  allowedHost,
}: {
  label: string
  clip: Clip | null
  allowedHost: string | null
}) {
  const [override, setOverride] = useState<string | null>(null)
  const [editingUrl, setEditingUrl] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)

  const activeUrl = override ?? clip?.clipUrl ?? null

  if (!activeUrl && !clip) return null

  function handleSet() {
    const trimmed = urlInput.trim()
    if (!trimmed) return
    if (!isAllowedClipUrl(trimmed, allowedHost)) {
      setUrlError(`URL must be from ${allowedHost ?? 'the approved video host'}`)
      return
    }
    setOverride(trimmed)
    setEditingUrl(false)
    setUrlInput('')
    setUrlError(null)
  }

  return (
    <div style={{ marginTop: '12px', border: '1px solid #E5E7EB', borderRadius: '10px', overflow: 'hidden' }}>
      <div style={{
        padding: '10px 14px', background: '#F9FAFB',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        borderBottom: '1px solid #E5E7EB',
      }}>
        <span style={{ fontSize: '12px', fontWeight: 600, color: '#374151' }}>{label}</span>
        <button
          type="button"
          onClick={() => { setEditingUrl(v => !v); setUrlError(null) }}
          style={{
            background: 'none', border: 'none', padding: 0,
            fontSize: '11px', color: '#9CA3AF', cursor: 'pointer',
            fontFamily: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px',
          }}
        >
          {editingUrl ? 'Cancel' : 'Change clip'}
        </button>
      </div>
      {editingUrl && (
        <div style={{ padding: '10px 14px', background: '#FFFFFF', borderBottom: '1px solid #E5E7EB' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="url"
              value={urlInput}
              onChange={e => { setUrlInput(e.target.value); setUrlError(null) }}
              placeholder="Paste clip URL…"
              style={{
                flex: 1, border: `1px solid ${urlError ? '#FECACA' : '#E5E7EB'}`, borderRadius: '6px',
                padding: '6px 10px', fontSize: '12px', fontFamily: 'inherit', outline: 'none',
              }}
            />
            <button
              type="button"
              onClick={handleSet}
              style={{
                background: '#111111', color: '#FFFFFF', border: 'none',
                borderRadius: '6px', padding: '6px 12px', fontSize: '12px',
                fontFamily: 'inherit', cursor: 'pointer',
              }}
            >
              Set
            </button>
            {override && (
              <button
                type="button"
                onClick={() => { setOverride(null); setEditingUrl(false) }}
                style={{
                  background: 'none', border: '1px solid #E5E7EB', borderRadius: '6px',
                  padding: '6px 10px', fontSize: '12px', color: '#6B7280',
                  fontFamily: 'inherit', cursor: 'pointer',
                }}
              >
                Reset
              </button>
            )}
          </div>
          {urlError && (
            <div style={{ marginTop: '6px', fontSize: '11px', color: '#DC2626' }}>{urlError}</div>
          )}
        </div>
      )}
      {activeUrl && (
        <video
          key={activeUrl}
          src={activeUrl}
          controls
          style={{ width: '100%', display: 'block', maxHeight: '200px', background: '#000' }}
        />
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ParentPreview({
  playerName,
  matchLabel,
  playerId,
  organisationId,
  draft,
  savedDraft,
  vei,
  veiChange,
  radarData = [],
  wellClip,
  workOnClip,
  isApproved = false,
  allowedVideoHost = null,
}: ParentPreviewProps) {
  const initialDraft = savedDraft ?? draft
  const [summary, setSummary] = useState(initialDraft?.summary ?? '')
  const [wentWell, setWentWell] = useState(initialDraft?.wentWell ?? '')
  const [workOn, setWorkOn] = useState(initialDraft?.workOn ?? '')
  const [homeIdea, setHomeIdea] = useState(initialDraft?.homeIdea ?? '')
  const [coachNote, setCoachNote] = useState('')
  const [status, setStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error' | 'saving-draft' | 'draft-saved' | 'revoking' | 'revoked'
  >('idle')

  useEffect(() => {
    const source = savedDraft ?? draft
    if (source) {
      setSummary(source.summary)
      setWentWell(source.wentWell)
      setWorkOn(source.workOn)
      setHomeIdea(source.homeIdea)
    }
  }, [draft, savedDraft])

  if (draft === null && !savedDraft) {
    return (
      <div style={{ textAlign: 'center', padding: '64px 0' }}>
        <div style={{
          width: '32px', height: '32px', margin: '0 auto 16px',
          border: '3px solid #E5E7EB', borderTopColor: '#111111',
          borderRadius: '50%', animation: 'spin 0.8s linear infinite',
        }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <div style={{ fontSize: '14px', color: '#6B7280' }}>Drafting report…</div>
      </div>
    )
  }

  async function handleSaveDraft() {
    if (status === 'saving-draft') return
    setStatus('saving-draft')
    try {
      const res = await fetch('/api/reporting/parent-save-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId,
          organisationId,
          sections: { summary, wentWell, workOn, homeIdea },
        }),
      })
      if (!res.ok) throw new Error('Request failed')
      setStatus('draft-saved')
      setTimeout(() => setStatus('idle'), 2000)
    } catch {
      setStatus('error')
    }
  }

  async function handleRegenerate() {
    const originalDraft = savedDraft ?? draft
    const hasEdits = originalDraft && (
      summary !== originalDraft.summary ||
      wentWell !== originalDraft.wentWell ||
      workOn !== originalDraft.workOn ||
      homeIdea !== originalDraft.homeIdea
    )
    const proceed = hasEdits
      ? window.confirm('Regenerating will replace the current AI draft. Any edits you\u2019ve made will be lost. Continue?')
      : true
    if (!proceed) return

    await fetch('/api/reporting/parent-regenerate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId, organisationId }),
    })
    window.location.reload()
  }

  async function handleApprove() {
    if (!coachNote.trim() || status === 'saving') return
    setStatus('saving')
    try {
      const res = await fetch('/api/reporting/parent-approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId,
          organisationId,
          sections: { summary, wentWell, workOn, homeIdea, coachNote },
        }),
      })
      if (!res.ok) throw new Error('Request failed')
      const { shareToken } = await res.json()
      const url = `${window.location.origin}/reporting/parents/${playerId}?token=${shareToken}`
      await navigator.clipboard.writeText(url)
      setStatus('saved')
      setTimeout(() => setStatus('idle'), 4000)
    } catch {
      setStatus('error')
    }
  }

  async function handleRevoke() {
    const proceed = window.confirm(
      'This will invalidate the current parent link. You\u2019ll need to share a new one. Continue?'
    )
    if (!proceed) return
    setStatus('revoking')
    try {
      const res = await fetch('/api/reporting/parent-revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId, organisationId }),
      })
      if (!res.ok) throw new Error('Request failed')
      const { shareToken } = await res.json()
      const url = `${window.location.origin}/reporting/parents/${playerId}?token=${shareToken}`
      await navigator.clipboard.writeText(url)
      setStatus('revoked')
      setTimeout(() => setStatus('idle'), 4000)
    } catch {
      setStatus('error')
    }
  }

  const sectionHeadingStyle: React.CSSProperties = {
    fontSize: '14px', fontWeight: 700, color: '#111111',
    marginBottom: '8px', display: 'flex', alignItems: 'baseline', gap: '6px',
  }
  const sectionNumberStyle: React.CSSProperties = {
    fontSize: '13px', fontWeight: 400, color: '#9CA3AF',
  }
  const textareaStyle: React.CSSProperties = {
    width: '100%', border: '1px solid #E5E7EB', borderRadius: '10px',
    fontSize: '14px', lineHeight: 1.6, padding: '12px',
    fontFamily: 'inherit', resize: 'vertical', outline: 'none',
    boxSizing: 'border-box', minHeight: '80px',
  }
  const aiLabelStyle: React.CSSProperties = {
    fontSize: '11px', color: '#9CA3AF', fontStyle: 'italic', marginTop: '5px',
  }
  const sectionWrapStyle: React.CSSProperties = { marginBottom: '20px' }

  const changeSign = (veiChange !== null && veiChange !== undefined)
    ? (veiChange > 0 ? '+' : '') : null
  const changeColor = (veiChange === null || veiChange === undefined) ? '#9CA3AF'
    : veiChange > 0.5 ? '#16A34A'
    : veiChange < -0.5 ? '#DC2626'
    : '#6B7280'

  return (
    <div>
      {/* Section 1: Player header (static) */}
      <div style={{ marginBottom: '24px', paddingBottom: '20px', borderBottom: '1px solid #E5E7EB' }}>
        <div style={{ fontSize: '13px', color: '#9CA3AF', marginBottom: '4px' }}>
          <span style={{ fontWeight: 600 }}>1.</span> Player
        </div>
        <div style={{ fontSize: '16px', fontWeight: 700, color: '#111111' }}>{playerName}</div>
        <div style={{ fontSize: '13px', color: '#6B7280', marginTop: '2px' }}>{matchLabel}</div>
      </div>

      {/* Section 1.5: Headline stats (from match data — not editable) */}
      {(vei !== null && vei !== undefined || radarData.length > 0) && (
        <div style={{ marginBottom: '24px', paddingBottom: '20px', borderBottom: '1px solid #E5E7EB' }}>
          <div style={{ fontSize: '13px', color: '#9CA3AF', marginBottom: '12px' }}>
            <span style={{ fontWeight: 600 }}>1.5.</span> Performance headline
            <span style={{ marginLeft: '8px', fontSize: '11px', fontStyle: 'italic' }}>from match data — not editable</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '24px' }}>
            {vei !== null && vei !== undefined && (
              <div>
                <div style={{ fontSize: '36px', fontWeight: 700, color: '#111111', lineHeight: 1 }}>
                  {vei.toFixed(1)}
                </div>
                <div style={{ fontSize: '11px', color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: '4px' }}>VEI score</div>
                {veiChange !== null && veiChange !== undefined && changeSign !== null && (
                  <div style={{ fontSize: '13px', fontWeight: 600, color: changeColor, marginTop: '6px' }}>
                    {changeSign}{veiChange.toFixed(1)} vs last game
                  </div>
                )}
              </div>
            )}
            {radarData.length > 0 && (
              <div style={{ flex: 1, minWidth: 0 }}>
                <PlayerRadarChart data={radarData} size={180} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 2: Performance summary */}
      <div style={sectionWrapStyle}>
        <div style={sectionHeadingStyle}>
          <span style={sectionNumberStyle}>2.</span> Performance summary
        </div>
        <textarea style={textareaStyle} rows={3} value={summary} onChange={e => setSummary(e.target.value)} />
        <div style={aiLabelStyle}>AI draft — edit freely</div>
      </div>

      {/* Section 3: What went well */}
      <div style={sectionWrapStyle}>
        <div style={sectionHeadingStyle}>
          <span style={sectionNumberStyle}>3.</span> What went well
        </div>
        <textarea style={textareaStyle} rows={3} value={wentWell} onChange={e => setWentWell(e.target.value)} />
        <div style={aiLabelStyle}>AI draft — edit freely</div>
        {wellClip && <ClipSlot label="Clip — what went well" clip={wellClip} allowedHost={allowedVideoHost} />}
      </div>

      {/* Section 4: One thing to work on */}
      <div style={sectionWrapStyle}>
        <div style={sectionHeadingStyle}>
          <span style={sectionNumberStyle}>4.</span> One thing to work on
        </div>
        <textarea style={textareaStyle} rows={3} value={workOn} onChange={e => setWorkOn(e.target.value)} />
        <div style={aiLabelStyle}>AI draft — edit freely</div>
        {workOnClip && <ClipSlot label="Clip — something to work on" clip={workOnClip} allowedHost={allowedVideoHost} />}
      </div>

      {/* Section 5: Idea for home */}
      <div style={sectionWrapStyle}>
        <div style={sectionHeadingStyle}>
          <span style={sectionNumberStyle}>5.</span> Idea for home
        </div>
        <textarea style={textareaStyle} rows={3} value={homeIdea} onChange={e => setHomeIdea(e.target.value)} />
        <div style={aiLabelStyle}>AI draft — edit freely</div>
      </div>

      {/* Section 6: Coach's note */}
      <div style={{ ...sectionWrapStyle, marginBottom: '28px' }}>
        <div style={sectionHeadingStyle}>
          <span style={sectionNumberStyle}>6.</span> Coach's note
        </div>
        <textarea
          style={textareaStyle}
          rows={3}
          placeholder="Write a personal note to the parent…"
          value={coachNote}
          onChange={e => setCoachNote(e.target.value)}
        />
      </div>

      {/* Status banners */}
      {status === 'saved' && (
        <div style={{
          background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '8px',
          padding: '12px 16px', marginBottom: '12px', fontSize: '14px', color: '#15803D', fontWeight: 500,
        }}>
          Approved — link copied to clipboard
        </div>
      )}
      {status === 'draft-saved' && (
        <div style={{
          background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '8px',
          padding: '12px 16px', marginBottom: '12px', fontSize: '14px', color: '#15803D', fontWeight: 500,
        }}>
          Draft saved
        </div>
      )}
      {status === 'revoked' && (
        <div style={{
          background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '8px',
          padding: '12px 16px', marginBottom: '12px', fontSize: '14px', color: '#15803D', fontWeight: 500,
        }}>
          Old link invalidated — new link copied to clipboard
        </div>
      )}
      {status === 'error' && (
        <div style={{
          background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '8px',
          padding: '12px 16px', marginBottom: '12px', fontSize: '14px', color: '#DC2626',
        }}>
          Something went wrong — please try again
        </div>
      )}

      {/* Approve button */}
      <button
        type="button"
        onClick={handleApprove}
        disabled={!coachNote.trim() || status === 'saving'}
        style={{
          width: '100%',
          background: (!coachNote.trim() || status === 'saving') ? '#9CA3AF' : '#111111',
          color: '#FFFFFF', border: 'none', borderRadius: '10px',
          padding: '14px', fontSize: '14px', fontWeight: 600,
          cursor: (!coachNote.trim() || status === 'saving') ? 'not-allowed' : 'pointer',
          fontFamily: 'inherit', outline: 'none', transition: 'background 0.15s',
        }}
      >
        {status === 'saving' ? 'Saving…' : 'Approve and copy link'}
      </button>

      {/* Save draft + Regenerate */}
      <div style={{ display: 'flex', gap: '12px', marginTop: '16px', justifyContent: 'center' }}>
        <button
          type="button"
          onClick={handleSaveDraft}
          disabled={status === 'saving-draft'}
          style={{
            background: 'none', border: '1px solid #E5E7EB', borderRadius: '8px',
            padding: '8px 16px', fontSize: '13px', color: '#374151',
            cursor: status === 'saving-draft' ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit',
          }}
        >
          {status === 'saving-draft' ? 'Saving…' : 'Save draft'}
        </button>
        <button
          type="button"
          onClick={handleRegenerate}
          style={{
            background: 'none', border: 'none', padding: 0,
            fontSize: '13px', color: '#9CA3AF', cursor: 'pointer',
            fontFamily: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px',
          }}
        >
          Regenerate AI draft
        </button>
      </div>

      {/* Revoke link — only shown when a link has already been sent */}
      {isApproved && (
        <div style={{ marginTop: '32px', paddingTop: '20px', borderTop: '1px solid #F3F4F6', textAlign: 'center' }}>
          <button
            type="button"
            onClick={handleRevoke}
            disabled={status === 'revoking'}
            style={{
              background: 'none', border: 'none', padding: 0,
              fontSize: '12px', color: '#EF4444', cursor: status === 'revoking' ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit', textDecoration: 'underline', textUnderlineOffset: '2px',
            }}
          >
            {status === 'revoking' ? 'Revoking…' : 'Revoke link'}
          </button>
          <div style={{ fontSize: '11px', color: '#9CA3AF', marginTop: '4px' }}>
            Invalidates the current parent link and copies a new one
          </div>
        </div>
      )}
    </div>
  )
}
