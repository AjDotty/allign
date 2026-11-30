// Tagging session restore: after a refresh, crash or closed tab, reopening a match puts you
// back where you were. Tags themselves are saved by EventSync (Supabase + offline queue);
// this keeps the rest of the working state, per match, on this device:
//   * playback position, half, video layout, speed, fps, team, tab, selected event
//   * the video file itself, as a file handle (Chrome / Edge / the Claude browser), so it can
//     be reopened with one click. The video never leaves the computer; only the handle is kept.

export type TaggingSession = {
  time: number            // video time in the active file (seconds)
  activeHalf: 1 | 2
  halves: boolean
  fps: number
  rate: number
  team: string | null
  tab: 'tag' | 'review' | 'charts'
  selectedId: string | null
  mirror: boolean
  fileNames: { 1: string | null; 2: string | null }
  savedAt: number
}

const key = (matchId: string) => `allign.tagger.session.${matchId}`

export function loadSession(matchId: string): TaggingSession | null {
  try {
    const raw = localStorage.getItem(key(matchId))
    return raw ? (JSON.parse(raw) as TaggingSession) : null
  } catch { return null }
}

export function saveSession(matchId: string, s: Omit<TaggingSession, 'savedAt'>) {
  try { localStorage.setItem(key(matchId), JSON.stringify({ ...s, savedAt: Date.now() })) } catch { /* storage full or blocked */ }
}

// ─── Video file handles (IndexedDB; handles can't go in localStorage) ────────

type Handle = FileSystemFileHandle & {
  queryPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
}

const DB = 'allign-tagger'
const STORE = 'video-handles'

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  return new Promise((resolve, reject) => {
    const r = fn(d.transaction(STORE, mode).objectStore(STORE))
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export const canRememberFiles = () => typeof window !== 'undefined' && 'showOpenFilePicker' in window

export async function rememberVideo(matchId: string, half: 1 | 2, handle: FileSystemFileHandle) {
  try { await tx('readwrite', s => s.put(handle, `${matchId}:${half}`)) } catch { /* not supported */ }
}

export async function recallVideo(matchId: string, half: 1 | 2): Promise<Handle | null> {
  try { return ((await tx('readonly', s => s.get(`${matchId}:${half}`))) as Handle) ?? null } catch { return null }
}

/** File from a remembered handle. `ask` must come from a click (the browser asks for permission). */
export async function openRemembered(h: Handle, ask: boolean): Promise<File | null> {
  try {
    let p = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted'
    if (p !== 'granted' && ask) p = (await h.requestPermission?.({ mode: 'read' })) ?? 'denied'
    return p === 'granted' ? await h.getFile() : null
  } catch { return null } // file moved or deleted
}

/** Native file picker that also gives a handle we can remember. Null if cancelled. */
export async function pickVideo(): Promise<{ file: File; handle: FileSystemFileHandle } | null> {
  const w = window as unknown as { showOpenFilePicker: (o: object) => Promise<FileSystemFileHandle[]> }
  try {
    const [handle] = await w.showOpenFilePicker({
      types: [{ description: 'Match video', accept: { 'video/*': ['.mp4', '.mov', '.m4v', '.mkv', '.webm'] } }],
      excludeAcceptAllOption: false,
    })
    return { file: await handle.getFile(), handle }
  } catch { return null }
}
