'use client'

import {
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  ResponsiveContainer,
} from 'recharts'

export type RadarDimension = {
  dimension: string
  value: number   // 0-100
  avg: number     // org avg 0-100
}

// Recharts clones this element and injects x, y, payload, etc.
function ClickableTick({
  x = 0,
  y = 0,
  textAnchor,
  outward,
  payload,
  selectedDimension,
  onClick,
}: {
  x?: number
  y?: number
  textAnchor?: 'start' | 'middle' | 'end'
  /** Labels sit outside the shape instead of centred on its corners */
  outward?: boolean
  payload?: { value: string }
  selectedDimension: string | null
  onClick: (dim: string) => void
}) {
  if (!payload) return null
  const dim = payload.value
  const isSelected = dim === selectedDimension
  return (
    <text
      x={x}
      y={y}
      textAnchor={outward ? textAnchor : 'middle'}
      dominantBaseline="central"
      fill={isSelected ? '#111111' : '#6B7280'}
      fontSize={12}
      fontWeight={isSelected ? 700 : 500}
      fontFamily="Inter, sans-serif"
      style={{ cursor: 'pointer', userSelect: 'none' }}
      onClick={() => onClick(dim)}
    >
      {dim}
    </text>
  )
}

export default function PlayerRadarChart({
  data,
  size = 300,
  selectedDimension = null,
  onDimensionClick,
  fixedScale = false,
}: {
  data: RadarDimension[]
  size?: number
  selectedDimension?: string | null
  onDimensionClick?: (dim: string) => void
  /** Outer edge = 100 (otherwise it's the highest value shown) */
  fixedScale?: boolean
}) {
  return (
    <ResponsiveContainer width="100%" height={size}>
      <RadarChart data={data} cx="50%" cy="50%" outerRadius="70%">
        <PolarGrid stroke="#E5E7EB" gridType="polygon" />
        <PolarAngleAxis
          dataKey="dimension"
          tick={
            <ClickableTick
              outward={fixedScale}
              selectedDimension={selectedDimension}
              onClick={onDimensionClick ?? (() => {})}
            />
          }
        />
        {fixedScale && <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />}
        {/* Org average — dashed grey fill */}
        <Radar
          name="Avg"
          dataKey="avg"
          stroke="#D1D5DB"
          fill="#D1D5DB"
          fillOpacity={0.15}
          strokeWidth={1.5}
          strokeDasharray="5 3"
        />
        {/* Player — solid black */}
        <Radar
          name="Player"
          dataKey="value"
          stroke="#111111"
          fill="#111111"
          fillOpacity={0.08}
          strokeWidth={2}
          dot={{ r: 3, fill: '#111111', strokeWidth: 0 }}
        />
      </RadarChart>
    </ResponsiveContainer>
  )
}
