'use client'

// Pitch drawn at the venue's real size (metres). Positions are 0–100:
// x along the length (own goal on the left → opponent goal on the right),
// y across the width (0 = bottom touchline, 100 = top touchline).

import { useRef } from 'react'

export type PitchDims = { length: number; width: number; format?: string | null }

export const DEFAULT_DIMS: PitchDims = { length: 73, width: 46, format: '9v9' }

/** SVG coordinates (metres) for a 0–100 position. */
export const sx = (x: number, d: PitchDims) => (x / 100) * d.length
export const sy = (y: number, d: PitchDims) => (1 - y / 100) * d.width

function markings(format?: string | null) {
  // FA guidance: 9v9 uses a 13 m × 32 m penalty area; 11v11 uses 16.5 m × 40.3 m.
  const small = !format || /^(5|6|7|8|9)v/.test(format)
  return small
    ? { boxDepth: 13, boxWidth: 32, sixDepth: 4, sixWidth: 14, spot: 9, circle: 7, goal: 4.88 }
    : { boxDepth: 16.5, boxWidth: 40.3, sixDepth: 5.5, sixWidth: 18.3, spot: 11, circle: 9.15, goal: 7.32 }
}

type Props = {
  dims: PitchDims
  onPoint?: (x: number, y: number, e: React.MouseEvent) => void
  onContextMenu?: () => void
  children?: React.ReactNode
  height?: number | string
  showDirection?: boolean
}

export default function Pitch({ dims, onPoint, onContextMenu, children, height, showDirection = true }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const { length: L, width: W } = dims
  const m = markings(dims.format)
  const boxW = Math.min(m.boxWidth, W - 2)
  const sixW = Math.min(m.sixWidth, W - 4)
  const pad = 2
  const line = { fill: 'none', stroke: '#FFFFFF', strokeWidth: 0.25, opacity: 0.85 }

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (!onPoint || !svgRef.current) return
    const pt = svgRef.current.createSVGPoint()
    pt.x = e.clientX; pt.y = e.clientY
    const ctm = svgRef.current.getScreenCTM()
    if (!ctm) return
    const p = pt.matrixTransform(ctm.inverse())
    const x = Math.max(0, Math.min(100, (p.x / L) * 100))
    const y = Math.max(0, Math.min(100, (1 - p.y / W) * 100))
    onPoint(Math.round(x * 100) / 100, Math.round(y * 100) / 100, e)
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`${-pad} ${-pad} ${L + pad * 2} ${W + pad * 2}`}
      onClick={handleClick}
      onContextMenu={e => { if (onContextMenu) { e.preventDefault(); onContextMenu() } }}
      style={{ width: '100%', height: height ?? 'auto', display: 'block', cursor: onPoint ? 'crosshair' : 'default', borderRadius: '8px', background: '#2F7D4F' }}
    >
      <defs>
        <marker id="arrow-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
        </marker>
      </defs>
      <rect x={-pad} y={-pad} width={L + pad * 2} height={W + pad * 2} fill="#2F7D4F" />
      <rect x={0} y={0} width={L} height={W} {...line} />
      <line x1={L / 2} y1={0} x2={L / 2} y2={W} {...line} />
      <circle cx={L / 2} cy={W / 2} r={m.circle} {...line} />
      <circle cx={L / 2} cy={W / 2} r={0.3} fill="#fff" opacity={0.85} />
      {/* penalty + goal areas, both ends */}
      <rect x={0} y={(W - boxW) / 2} width={m.boxDepth} height={boxW} {...line} />
      <rect x={L - m.boxDepth} y={(W - boxW) / 2} width={m.boxDepth} height={boxW} {...line} />
      <rect x={0} y={(W - sixW) / 2} width={m.sixDepth} height={sixW} {...line} />
      <rect x={L - m.sixDepth} y={(W - sixW) / 2} width={m.sixDepth} height={sixW} {...line} />
      <circle cx={m.spot} cy={W / 2} r={0.3} fill="#fff" opacity={0.85} />
      <circle cx={L - m.spot} cy={W / 2} r={0.3} fill="#fff" opacity={0.85} />
      <rect x={-1.2} y={(W - m.goal) / 2} width={1.2} height={m.goal} {...line} />
      <rect x={L} y={(W - m.goal) / 2} width={1.2} height={m.goal} {...line} />
      {showDirection && (
        <text x={L / 2} y={W + 1.4} fontSize={1.4} fill="#D1FAE5" textAnchor="middle">attacking →</text>
      )}
      {children}
    </svg>
  )
}
