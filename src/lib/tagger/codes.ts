import baseTemplate from '@/lib/metrica/base-template.json'
import { allignTemplate, type Template } from './template'
import type { Code } from './types'

/** Allign's VEI template: the Metrica download's codes and labels, minus Metrica's phase codes. */
export const DEFAULT_TEMPLATE: Template = allignTemplate(baseTemplate)

export const DEFAULT_CODES: Code[] = DEFAULT_TEMPLATE.codes

// Local copy of the club template, so the tagger opens instantly and works offline.
const CACHE_KEY = 'allign.tagger.template.v2'

export function loadCachedTemplate(): Template | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const t = JSON.parse(raw) as Template
    return t && t.version === 1 && Array.isArray(t.codes) && Array.isArray(t.groups) ? t : null
  } catch { return null }
}

export function cacheTemplate(t: Template) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(t)) } catch { /* ignore */ }
}

export function colorFor(codes: Code[], action: string): string {
  return codes.find(c => c.action.toLowerCase() === action.toLowerCase())?.color ?? '#6B7280'
}

/** Actions where a second pitch click records an end point. */
export function hasEndPoint(codes: Code[], action: string): boolean {
  const c = codes.find(c => c.action.toLowerCase() === action.toLowerCase())
  if (c) return c.hasEnd
  return ['pass', 'shot', 'cross'].includes(action.toLowerCase())
}
