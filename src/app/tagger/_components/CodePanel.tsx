'use client'

import { useRef, useState } from 'react'
import { DEFAULT_TEMPLATE } from '@/lib/tagger/codes'
import { templateFromMetrica, templateProblems, type Template, type TemplateImport } from '@/lib/tagger/template'
import type { Code } from '@/lib/tagger/types'

type Props = {
  template: Template
  onTag: (c: Code) => void
  onChange: (t: Template) => void
  counts: Record<string, number>
  disabled: boolean
  /** false until the templates table exists: changes stay on this device */
  shared: boolean
  /** taggers use the club template as set */
  canEdit?: boolean
}

export default function CodePanel({ template, onTag, onChange, counts, disabled, shared, canEdit = true }: Props) {
  const [editing, setEditing] = useState(false)
  const [showUnkeyed, setShowUnkeyed] = useState(false)

  if (editing) return <TemplateEditor template={template} shared={shared} onDone={t => { onChange(t); setEditing(false) }} onCancel={() => setEditing(false)} />

  const keyed = template.codes.filter(c => c.key)
  const unkeyed = template.codes.filter(c => !c.key)
  const shown = showUnkeyed ? template.codes : keyed.concat(unkeyed.filter(c => counts[c.action]))

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {shown.map(c => (
          <button
            key={c.action}
            type="button"
            disabled={disabled}
            onClick={() => onTag(c)}
            onKeyDown={e => e.preventDefault()}
            title={`${c.action}${c.key ? ` — key ${c.key.toUpperCase()}` : ''} · clip −${c.preRoll}s / +${c.postRoll}s`}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              border: `1px solid ${c.color}`, borderLeft: `6px solid ${c.color}`, borderRadius: '8px',
              background: '#fff', padding: '6px 10px', fontSize: '13px', fontWeight: 600, color: '#111',
              cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, fontFamily: 'inherit',
            }}
          >
            {c.key && <kbd style={{ fontSize: '11px', background: '#F3F4F6', borderRadius: 4, padding: '1px 5px', color: '#6B7280', fontFamily: 'inherit' }}>{c.key.toUpperCase()}</kbd>}
            {c.action}
            <span style={{ color: '#9CA3AF', fontWeight: 500 }}>{counts[c.action] ?? 0}</span>
          </button>
        ))}
        {unkeyed.length > 0 && (
          <button type="button" onClick={() => setShowUnkeyed(v => !v)} style={dashed}>
            {showUnkeyed ? 'Fewer codes' : `+${unkeyed.length} more codes`}
          </button>
        )}
        {canEdit && <button type="button" onClick={() => setEditing(true)} style={dashed}>Edit template</button>}
      </div>
      <div style={{ fontSize: '11px', color: '#9CA3AF', marginTop: 6 }}>Template: {template.name}{shared ? ' · shared with your club' : ' · saved on this device only'}</div>
    </div>
  )
}

function TemplateEditor({ template, shared, onDone, onCancel }: { template: Template; shared: boolean; onDone: (t: Template) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Template>(() => structuredClone(template))
  const [imported, setImported] = useState<TemplateImport | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (i: number, patch: Partial<Code>) => setDraft(d => ({ ...d, codes: d.codes.map((c, j) => (j === i ? { ...c, ...patch } : c)) }))
  const problems = templateProblems(draft)

  async function importFile(f: File) {
    setImportError(null)
    try {
      const r = templateFromMetrica(JSON.parse(await f.text()))
      setImported(r)
      setDraft(r.template)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Couldn’t read that file.')
    }
  }

  const cell: React.CSSProperties = { border: '1px solid #E5E7EB', borderRadius: 6, padding: '4px 6px', fontSize: '13px', fontFamily: 'inherit', width: '100%' }
  const keyInput = (value: string, onKey: (k: string) => void) => (
    <input
      style={{ ...cell, textAlign: 'center', width: 52 }}
      value={value.toUpperCase()}
      readOnly
      placeholder="—"
      title="Click, then press a key (Backspace clears)"
      onKeyDown={e => {
        e.preventDefault()
        if (e.key === 'Backspace' || e.key === 'Delete') onKey('')
        else if (e.key.length === 1) onKey(e.key.toLowerCase())
      }}
    />
  )

  return (
    <div style={{ border: '1px solid #E5E7EB', borderRadius: '10px', padding: '12px' }}>
      <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <input style={{ ...cell, width: 220, fontWeight: 600 }} value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} aria-label="Template name" />
        <button type="button" onClick={() => fileRef.current?.click()} style={btn(false)}>Import Metrica code window…</button>
        <button type="button" onClick={() => { setDraft(structuredClone(DEFAULT_TEMPLATE)); setImported(null) }} style={btn(false)}>Reset to Allign VEI</button>
      </div>
      {importError && <div style={{ color: '#EF4444', fontSize: '12px', marginBottom: 8 }}>{importError}</div>}
      {imported && (
        <div style={{ fontSize: '12px', color: '#374151', background: '#F9FAFB', borderRadius: 8, padding: '8px 10px', marginBottom: 10 }}>
          Imported {imported.summary.codes} codes and {imported.summary.labels} labels in {imported.summary.groups} groups.
          {imported.summary.skippedGroups.length > 0 && <> Not imported as labels (the tagger fills these from the lineup, grade and result): {imported.summary.skippedGroups.join(', ')}.</>}
          {imported.warnings.map(w => <div key={w} style={{ color: '#92400E' }}>{w}</div>)}
        </div>
      )}

      <div style={{ display: 'flex', gap: 16, fontSize: '12px', color: '#6B7280', marginBottom: 8, alignItems: 'center' }}>
        <span>Success key {keyInput(draft.successKey, k => setDraft(d => ({ ...d, successKey: k })))}</span>
        <span>Fail key {keyInput(draft.failKey, k => setDraft(d => ({ ...d, failKey: k })))}</span>
        <span>Fixed: Space ← → ↑ ↓ [ ] , . Enter Esc · ` team · − 0 1 2 grade</span>
      </div>

      <div style={{ maxHeight: 320, overflowY: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ color: '#9CA3AF', textAlign: 'left' }}>
              <th>Code</th><th>Key</th><th>Colour</th><th>Before s</th><th>After s</th><th title="Second pitch click sets an end point">End point</th><th />
            </tr>
          </thead>
          <tbody>
            {draft.codes.map((c, i) => (
              <tr key={i}>
                <td style={{ padding: 3 }}><input style={cell} value={c.action} onChange={e => set(i, { action: e.target.value })} /></td>
                <td style={{ padding: 3, width: 60 }}>{keyInput(c.key, k => set(i, { key: k }))}</td>
                <td style={{ padding: 3, width: 50 }}><input type="color" value={c.color} onChange={e => set(i, { color: e.target.value })} style={{ width: 40, height: 26, border: 'none', background: 'none' }} /></td>
                <td style={{ padding: 3, width: 70 }}><input style={cell} type="number" min={0} step={0.5} value={c.preRoll} onChange={e => set(i, { preRoll: Math.max(0, Number(e.target.value)) })} /></td>
                <td style={{ padding: 3, width: 70 }}><input style={cell} type="number" min={0} step={0.5} value={c.postRoll} onChange={e => set(i, { postRoll: Math.max(0, Number(e.target.value)) })} /></td>
                <td style={{ padding: 3, textAlign: 'center' }}><input type="checkbox" checked={c.hasEnd} onChange={e => set(i, { hasEnd: e.target.checked })} /></td>
                <td style={{ padding: 3 }}><button type="button" onClick={() => setDraft(d => ({ ...d, codes: d.codes.filter((_, j) => j !== i) }))} style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer' }}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: '12px', color: '#6B7280', marginTop: 8 }}>
        {draft.groups.length} label groups ({draft.groups.map(g => g.name).join(', ')}). Label groups come from the Metrica code window.
      </div>
      {problems.length > 0 && <div style={{ color: '#EF4444', fontSize: '12px', marginTop: 8 }}>{problems.join(' ')}</div>}
      <div style={{ display: 'flex', gap: '8px', marginTop: '10px', alignItems: 'center' }}>
        <button type="button" onClick={() => setDraft(d => ({ ...d, codes: [...d.codes, { action: 'New', key: '', color: '#6B7280', preRoll: 5, postRoll: 3, hasEnd: false }] }))} style={btn(false)}>Add code</button>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: '12px', color: '#9CA3AF' }}>{shared ? 'Saves for everyone in your club' : 'Saves on this device'}</span>
        <button type="button" onClick={onCancel} style={btn(false)}>Cancel</button>
        <button type="button" disabled={problems.length > 0} onClick={() => onDone(draft)} style={btn(true, problems.length > 0)}>Save template</button>
      </div>
    </div>
  )
}

const dashed: React.CSSProperties = { border: '1px dashed #D1D5DB', borderRadius: '8px', background: '#fff', padding: '6px 10px', fontSize: '13px', color: '#6B7280', cursor: 'pointer', fontFamily: 'inherit' }

function btn(primary: boolean, disabled = false): React.CSSProperties {
  return {
    background: primary ? (disabled ? '#9CA3AF' : '#111') : '#fff', color: primary ? '#fff' : '#111',
    border: primary ? 'none' : '1px solid #E5E7EB', borderRadius: '8px', padding: '6px 12px', fontSize: '13px',
    cursor: disabled ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
  }
}
