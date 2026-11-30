// Autosave for tagger events with an offline queue.
//
// Every change is written to a per-match queue in localStorage first, then flushed to
// Supabase in batches. If the network or Supabase is unavailable the queue survives a
// reload and is retried on an interval and when the browser comes back online.
// Event ids are generated on the client, so retrying an upsert is idempotent.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { TagEvent } from './types'

type Op = { op: 'upsert'; row: TagEvent; v: number } | { op: 'delete'; id: string; v: number }

export type SyncStatus = {
  state: 'saved' | 'saving' | 'offline' | 'error'
  pending: number
  message?: string
  lastSaved?: number
}

const DEBOUNCE_MS = 600
const RETRY_MS = 8000

export class EventSync {
  private queue = new Map<string, Op>()
  private version = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private retry: ReturnType<typeof setInterval> | null = null
  private flushing = false
  private status: SyncStatus = { state: 'saved', pending: 0 }
  private listeners = new Set<(s: SyncStatus) => void>()
  private readonly key: string

  /** `omit`: columns the live table doesn't have yet (e.g. player_id before its migration). */
  constructor(private supabase: SupabaseClient, readonly matchId: string, private omit: string[] = []) {
    this.key = `allign.tagger.queue.${matchId}`
    try {
      const raw = localStorage.getItem(this.key)
      if (raw) for (const op of JSON.parse(raw) as Op[]) this.queue.set(op.op === 'upsert' ? op.row.id : op.id, op)
    } catch { /* corrupt queue: start empty */ }
    if (typeof window !== 'undefined') window.addEventListener('online', this.onOnline)
    this.retry = setInterval(() => { if (this.queue.size) void this.flush() }, RETRY_MS)
    this.setStatus({ state: this.queue.size ? 'offline' : 'saved', pending: this.queue.size })
  }

  dispose() {
    if (typeof window !== 'undefined') window.removeEventListener('online', this.onOnline)
    if (this.timer) clearTimeout(this.timer)
    if (this.retry) clearInterval(this.retry)
    this.listeners.clear()
  }

  subscribe(fn: (s: SyncStatus) => void) {
    this.listeners.add(fn)
    fn(this.status)
    return () => { this.listeners.delete(fn) }
  }

  /** Apply queued (unsaved) changes on top of rows loaded from the server. */
  mergePending(server: TagEvent[]): TagEvent[] {
    const byId = new Map(server.map(e => [e.id, e]))
    for (const [id, op] of this.queue) {
      if (op.op === 'delete') byId.delete(id)
      else byId.set(id, op.row)
    }
    return [...byId.values()].sort((a, b) => a.t - b.t)
  }

  /** Changes not yet saved to Supabase. */
  pendingCount() { return this.queue.size }

  upsert(row: TagEvent) { this.push({ op: 'upsert', row, v: ++this.version }) }
  remove(id: string) { this.push({ op: 'delete', id, v: ++this.version }) }

  private push(op: Op) {
    this.queue.set(op.op === 'upsert' ? op.row.id : op.id, op)
    this.persist()
    this.setStatus({ ...this.status, state: 'saving', pending: this.queue.size })
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), DEBOUNCE_MS)
  }

  private persist() {
    try { localStorage.setItem(this.key, JSON.stringify([...this.queue.values()])) } catch { /* quota */ }
  }

  private onOnline = () => { void this.flush() }

  async flush(): Promise<void> {
    if (this.flushing || this.queue.size === 0) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus({ state: 'offline', pending: this.queue.size, message: 'Offline — changes are kept on this device' })
      return
    }
    this.flushing = true
    const snapshot = [...this.queue.entries()]
    const upserts = snapshot.filter(([, o]) => o.op === 'upsert').map(([, o]) => {
      const row: Record<string, unknown> = { ...(o as Extract<Op, { op: 'upsert' }>).row }
      for (const c of this.omit) delete row[c]
      return row
    })
    const deletes = snapshot.filter(([, o]) => o.op === 'delete').map(([id]) => id)
    this.setStatus({ ...this.status, state: 'saving', pending: this.queue.size })
    try {
      if (upserts.length) {
        for (let i = 0; i < upserts.length; i += 500) {
          const { error } = await this.supabase.from('events').upsert(upserts.slice(i, i + 500))
          if (error) throw error
        }
      }
      if (deletes.length) {
        const { error } = await this.supabase.from('events').delete().in('id', deletes)
        if (error) throw error
      }
      // Drop only the ops that weren't changed again while we were saving.
      for (const [id, op] of snapshot) if (this.queue.get(id)?.v === op.v) this.queue.delete(id)
      this.persist()
      this.setStatus({ state: this.queue.size ? 'saving' : 'saved', pending: this.queue.size, lastSaved: Date.now() })
    } catch (err) {
      const msg = err instanceof Error ? err.message : (err as { message?: string })?.message ?? String(err)
      const offline = /fetch|network|load failed/i.test(msg)
      this.setStatus({ state: offline ? 'offline' : 'error', pending: this.queue.size, message: msg })
    } finally {
      this.flushing = false
    }
    if (this.queue.size && this.status.state === 'saving') {
      if (this.timer) clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.flush(), DEBOUNCE_MS)
    }
  }

  private setStatus(s: SyncStatus) {
    this.status = s
    for (const fn of this.listeners) fn(s)
  }
}
