'use client'

import { useState } from 'react'
import type { MatchEventRow, PlayerProfile } from './PlayerTabs'

const BADGE_MAP: Record<string, string> = {
  finisher:   'Goal Machine',
  creator:    'Chance Maker',
  progressor: 'Ball Mover',
  disruptor:  'Ball Winner',
  security:   'Safe Hands',
}

const CHALLENGE_MAP: Record<string, string> = {
  finisher:   'Can you get into a shooting position today?',
  creator:    'Try to make a pass that sets up a chance for a teammate.',
  progressor: 'See how many times you can carry the ball forwards.',
  disruptor:  'Work hard to win the ball back for your team.',
  security:   'Focus on keeping your passes safe and simple.',
}

type AttrKey = 'finisher' | 'creator' | 'progressor' | 'disruptor' | 'security'
const ATTR_KEYS: AttrKey[] = ['finisher', 'creator', 'progressor', 'disruptor', 'security']

function topAttr(p: PlayerProfile): AttrKey {
  return ATTR_KEYS.reduce((best, key) => p[key] > p[best] ? key : best, 'finisher' as AttrKey)
}

function weakAttr(p: PlayerProfile): AttrKey {
  return ATTR_KEYS.reduce((worst, key) => p[key] < p[worst] ? key : worst, 'finisher' as AttrKey)
}

export default function YoungPlayerView({
  playerName,
  profile,
  matchEvents,
}: {
  playerName: string
  profile: PlayerProfile | null
  matchEvents: MatchEventRow[]
}) {
  const [overrideUrl, setOverrideUrl] = useState<string | null>(null)
  const [showOverride, setShowOverride] = useState(false)
  const [inputUrl, setInputUrl] = useState('')

  const firstName = playerName.split(' ')[0]

  const withClip = matchEvents.filter(e => !!e.clipUrl).sort((a, b) => b.grade - a.grade)
  const highlightClipUrl = overrideUrl ?? withClip[0]?.clipUrl ?? null

  const badge     = profile ? BADGE_MAP[topAttr(profile)]      : null
  const challenge = profile ? CHALLENGE_MAP[weakAttr(profile)] : null

  return (
    <div style={{ maxWidth: '500px', margin: '0 auto', paddingBottom: '32px' }}>

      {/* Badge */}
      {badge ? (
        <div style={{
          textAlign: 'center', marginBottom: '28px',
          background: '#FEF9C3', border: '2px solid #FDE047',
          borderRadius: '16px', padding: '28px 24px',
        }}>
          <div style={{ fontSize: '44px', lineHeight: 1, marginBottom: '10px' }}>⭐</div>
          <div style={{ fontSize: '26px', fontWeight: 800, color: '#854D0E', lineHeight: 1.15 }}>
            {badge}
          </div>
          <div style={{ fontSize: '14px', color: '#A16207', marginTop: '8px' }}>
            Great work today, {firstName}!
          </div>
        </div>
      ) : (
        <div style={{
          textAlign: 'center', marginBottom: '28px',
          background: '#F9FAFB', border: '1px solid #E5E7EB',
          borderRadius: '16px', padding: '28px 24px',
          fontSize: '14px', color: '#6B7280',
        }}>
          Great work today, {firstName}!
        </div>
      )}

      {/* Highlight clip */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ fontSize: '14px', fontWeight: 700, color: '#111111', marginBottom: '10px' }}>
          Your best moment ✨
        </div>
        {highlightClipUrl ? (
          <video
            key={highlightClipUrl}
            src={highlightClipUrl}
            controls
            style={{ width: '100%', borderRadius: '10px', background: '#000', display: 'block' }}
          />
        ) : (
          <div style={{
            background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: '10px',
            padding: '40px 24px', textAlign: 'center',
          }}>
            <div style={{ fontSize: '24px', marginBottom: '8px' }}>🎬</div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#6B7280', marginBottom: '4px' }}>No clip yet</div>
            <div style={{ fontSize: '12px', color: '#9CA3AF' }}>Ask your coach to add a highlight!</div>
          </div>
        )}
      </div>

      {/* Challenge */}
      {challenge && (
        <div style={{
          background: '#F0FDF4', border: '1px solid #86EFAC', borderRadius: '12px',
          padding: '20px 24px', marginBottom: '28px',
        }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#16A34A', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '6px' }}>
            Challenge for next time
          </div>
          <div style={{ fontSize: '16px', fontWeight: 600, color: '#14532D', lineHeight: 1.4 }}>
            {challenge}
          </div>
        </div>
      )}

      {/* Coach clip override */}
      <div style={{ textAlign: 'right' }}>
        <button
          type="button"
          onClick={() => setShowOverride(o => !o)}
          style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}
        >
          {showOverride ? 'Cancel' : 'Coach: use a different clip'}
        </button>
        {showOverride && (
          <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
            <input
              type="url"
              placeholder="Paste clip URL…"
              value={inputUrl}
              onChange={e => setInputUrl(e.target.value)}
              style={{ flex: 1, padding: '7px 10px', fontSize: '12px', fontFamily: 'inherit', border: '1px solid #E5E7EB', borderRadius: '7px', outline: 'none', color: '#111111', background: '#FFFFFF' }}
            />
            <button
              type="button"
              disabled={!inputUrl}
              onClick={() => { setOverrideUrl(inputUrl); setShowOverride(false) }}
              style={{ padding: '7px 14px', borderRadius: '7px', background: inputUrl ? '#111111' : '#E5E7EB', color: inputUrl ? '#FFFFFF' : '#9CA3AF', border: 'none', fontSize: '12px', fontWeight: 600, cursor: inputUrl ? 'pointer' : 'default', fontFamily: 'inherit' }}
            >
              Set
            </button>
          </div>
        )}
        {overrideUrl && (
          <button
            type="button"
            onClick={() => setOverrideUrl(null)}
            style={{ fontSize: '11px', color: '#9CA3AF', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline', marginTop: '4px', display: 'block', marginLeft: 'auto' }}
          >
            Reset to original clip
          </button>
        )}
      </div>
    </div>
  )
}
