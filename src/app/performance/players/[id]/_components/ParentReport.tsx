'use client'

import { useState } from 'react'
import Link from 'next/link'
import PlayerRadarChart, { type RadarDimension } from './RadarChart'

type ClipSlot = { url: string; label: string } | null

function ClipSection({
  heading,
  subheading,
  clip,
  coachLabel,
}: {
  heading: string
  subheading: string
  clip: ClipSlot
  coachLabel: string
}) {
  const [override, setOverride] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')

  const activeUrl = override ?? clip?.url ?? null

  if (!activeUrl && !clip && !editing) {
    // slot omitted — render nothing unless coach opens override
    return (
      <div style={{ marginBottom: '28px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#111111' }}>{heading}</div>
            <div style={{ fontSize: '12px', color: '#9CA3AF' }}>{subheading}</div>
          </div>
          <button type="button" onClick={() => setEditing(true)} style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>
            {coachLabel}
          </button>
        </div>
        {editing && (
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <input
              type="url"
              placeholder="Paste clip URL…"
              value={input}
              onChange={e => setInput(e.target.value)}
              style={{ flex: 1, padding: '7px 10px', fontSize: '12px', fontFamily: 'inherit', border: '1px solid #E5E7EB', borderRadius: '7px', outline: 'none', color: '#111111', background: '#FFFFFF' }}
            />
            <button
              type="button"
              disabled={!input}
              onClick={() => { setOverride(input); setEditing(false) }}
              style={{ padding: '7px 14px', borderRadius: '7px', background: input ? '#111111' : '#E5E7EB', color: input ? '#FFFFFF' : '#9CA3AF', border: 'none', fontSize: '12px', fontWeight: 600, cursor: input ? 'pointer' : 'default', fontFamily: 'inherit' }}
            >
              Set
            </button>
            <button type="button" onClick={() => setEditing(false)} style={{ padding: '7px 10px', borderRadius: '7px', background: '#F3F4F6', color: '#6B7280', border: 'none', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' }}>
              Cancel
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ marginBottom: '28px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
        <div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: '#111111' }}>{heading}</div>
          {clip?.label && <div style={{ fontSize: '12px', color: '#6B7280', marginTop: '2px' }}>{clip.label}</div>}
        </div>
        <button
          type="button"
          onClick={() => { setEditing(e => !e); setInput('') }}
          style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}
        >
          {editing ? 'Cancel' : coachLabel}
        </button>
      </div>

      {editing && (
        <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
          <input
            type="url"
            placeholder="Paste clip URL…"
            value={input}
            onChange={e => setInput(e.target.value)}
            style={{ flex: 1, padding: '7px 10px', fontSize: '12px', fontFamily: 'inherit', border: '1px solid #E5E7EB', borderRadius: '7px', outline: 'none', color: '#111111', background: '#FFFFFF' }}
          />
          <button
            type="button"
            disabled={!input}
            onClick={() => { setOverride(input); setEditing(false) }}
            style={{ padding: '7px 14px', borderRadius: '7px', background: input ? '#111111' : '#E5E7EB', color: input ? '#FFFFFF' : '#9CA3AF', border: 'none', fontSize: '12px', fontWeight: 600, cursor: input ? 'pointer' : 'default', fontFamily: 'inherit' }}
          >
            Set
          </button>
        </div>
      )}

      {activeUrl && (
        <video
          key={activeUrl}
          src={activeUrl}
          controls
          style={{ width: '100%', borderRadius: '10px', background: '#000', display: 'block' }}
        />
      )}

      {override && (
        <button
          type="button"
          onClick={() => setOverride(null)}
          style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline', marginTop: '6px', display: 'block' }}
        >
          Reset to original clip
        </button>
      )}
    </div>
  )
}

export default function ParentReport({
  playerName,
  veiSentence,
  changeLine,
  radarData,
  focusDimension,
  homeIdea,
  wellClip,
  workOnClip,
  matchLabel,
  playerId,
}: {
  playerName: string
  veiSentence: string
  changeLine: string | null
  radarData: RadarDimension[]
  focusDimension: string | null
  homeIdea: { title: string; text: string } | null
  wellClip: ClipSlot
  workOnClip: ClipSlot
  matchLabel: string
  playerId: string
}) {
  const firstName = playerName.split(' ')[0]

  return (
    <div style={{ background: '#FFFFFF', minHeight: '100vh', fontFamily: 'Inter, sans-serif', padding: 'var(--page-pad, 32px)' }}>
      <div style={{ maxWidth: '640px', margin: '0 auto' }}>

        {/* Back */}
        <div style={{ marginBottom: '24px' }}>
          <Link href={`/performance/players/${playerId}`} style={{ fontSize: '13px', color: '#6B7280', textDecoration: 'none' }}>
            ← Back to coach view
          </Link>
        </div>

        {/* Header */}
        <div style={{ marginBottom: '32px' }}>
          <div style={{ fontSize: '11px', fontWeight: 600, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '6px' }}>
            Performance report · {matchLabel}
          </div>
          <div style={{ fontSize: '28px', fontWeight: 700, color: '#111111', lineHeight: 1.1, marginBottom: '12px' }}>
            {playerName}
          </div>
          <div style={{ fontSize: '16px', color: '#374151', lineHeight: 1.6, marginBottom: changeLine ? '8px' : 0 }}>
            {veiSentence}
          </div>
          {changeLine && (
            <div style={{ fontSize: '13px', color: '#6B7280' }}>{changeLine}</div>
          )}
        </div>

        {/* Radar */}
        {radarData.length > 0 && (
          <div style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px 24px', marginBottom: '28px' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#111111', marginBottom: '4px' }}>
              Attribute profile
            </div>
            <div style={{ fontSize: '12px', color: '#9CA3AF', marginBottom: '16px' }}>
              How {firstName} shapes up across five areas — solid line is {firstName}, dashed is the group average
            </div>
            <PlayerRadarChart data={radarData} size={220} />
          </div>
        )}

        {/* What went well */}
        <ClipSection
          heading="What went well"
          subheading={wellClip?.label ?? ''}
          clip={wellClip}
          coachLabel="Coach: swap clip"
        />

        {/* Work on */}
        <ClipSection
          heading={focusDimension ? `Something to work on: ${focusDimension.toLowerCase()}` : 'Something to work on'}
          subheading={workOnClip?.label ?? ''}
          clip={workOnClip}
          coachLabel="Coach: swap clip"
        />

        {/* Idea for home */}
        {homeIdea && (
          <div style={{ background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px 24px', marginBottom: '28px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '6px' }}>
              Idea for home
            </div>
            <div style={{ fontSize: '14px', fontWeight: 600, color: '#111111', marginBottom: '6px' }}>
              {homeIdea.title}
            </div>
            <div style={{ fontSize: '13px', color: '#6B7280', lineHeight: 1.6 }}>
              {homeIdea.text}
            </div>
          </div>
        )}

        {/* Coach's note */}
        <div style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '20px 24px', marginBottom: '28px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
            Coach's note
          </div>
          <div style={{ fontSize: '13px', color: '#9CA3AF', fontStyle: 'italic', lineHeight: 1.6 }}>
            Your coach will add a personal note here after the game.
          </div>
        </div>

        {/* Footer */}
        <div style={{ fontSize: '11px', color: '#D1D5DB', textAlign: 'center', marginTop: '32px' }}>
          Allign · {playerName} · {matchLabel}
        </div>
      </div>
    </div>
  )
}
