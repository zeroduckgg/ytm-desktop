import { create } from 'zustand'
import type { AppError, DownloadJob, DownloadSettings, Track } from '@shared/types'
import { tr } from './lang'
import { useToast } from './toast'

const toastError = (e: AppError): void => useToast.getState().push(tr(`err.${e.code}`), 'error')
const toastInfo = (text: string): void => useToast.getState().push(text)

interface DownloadsState {
  jobs: Map<string, DownloadJob>
  /** trackId → jobId (job terbaru untuk lagu itu). */
  byTrack: Map<string, string>
  settings: DownloadSettings | null
  ready: boolean

  init: () => Promise<void>
  enqueue: (tracks: Track[]) => Promise<void>
  pause: (id: string) => Promise<void>
  resume: (id: string) => Promise<void>
  cancel: (id: string) => Promise<void>
  retry: (id: string) => Promise<void>
  remove: (id: string) => Promise<void>
  pauseAll: () => Promise<void>
  resumeAll: () => Promise<void>
  clearFinished: () => Promise<void>
  updateSettings: (patch: Partial<DownloadSettings>) => Promise<void>
  chooseDirectory: () => Promise<void>
}

function indexTracks(jobs: Map<string, DownloadJob>): Map<string, string> {
  const m = new Map<string, DownloadJob>()
  for (const j of jobs.values()) {
    const prev = m.get(j.track.id)
    if (!prev || j.createdAt >= prev.createdAt) m.set(j.track.id, j)
  }
  return new Map([...m].map(([k, v]) => [k, v.id]))
}

let initialized = false

export const useDownloads = create<DownloadsState>((set, get) => {
  const act = async (fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: AppError }>): Promise<void> => {
    const res = await fn()
    if (!res.ok) toastError(res.error)
  }

  return {
    jobs: new Map(),
    byTrack: new Map(),
    settings: null,
    ready: false,

    init: async () => {
      if (initialized) return
      initialized = true
      // Berlangganan dulu, baru ambil daftar, supaya tidak ada update yang terlewat.
      window.api.onDownloadUpdate((job) => {
        const jobs = new Map(get().jobs)
        jobs.set(job.id, job)
        set({ jobs, byTrack: indexTracks(jobs) })
      })
      window.api.onDownloadRemoved((id) => {
        const jobs = new Map(get().jobs)
        jobs.delete(id)
        set({ jobs, byTrack: indexTracks(jobs) })
      })
      const [list, settings] = await Promise.all([window.api.downloadsList(), window.api.downloadSettingsGet()])
      if (list.ok) {
        const jobs = new Map(get().jobs)
        for (const j of list.data) if (!jobs.has(j.id)) jobs.set(j.id, j)
        set({ jobs, byTrack: indexTracks(jobs) })
      }
      if (settings.ok) set({ settings: settings.data })
      set({ ready: true })
    },

    enqueue: async (tracks) => {
      if (tracks.length === 0) return
      const res = await window.api.downloadsEnqueue(tracks)
      if (!res.ok) return toastError(res.error)
      const { added, duplicates, alreadyQueued } = res.data
      if (added > 0 && duplicates > 0) toastInfo(tr('dl.toast.addedDup', { n: added, d: duplicates }))
      else if (added > 0) toastInfo(tr('dl.toast.added', { n: added }))
      else if (duplicates > 0) toastInfo(tr('dl.toast.allDup'))
      else if (alreadyQueued > 0) toastInfo(tr('dl.toast.inQueue'))
    },

    pause: (id) => act(() => window.api.downloadPause(id)),
    resume: (id) => act(() => window.api.downloadResume(id)),
    cancel: (id) => act(() => window.api.downloadCancel(id)),
    retry: (id) => act(() => window.api.downloadRetry(id)),
    remove: (id) => act(() => window.api.downloadRemove(id)),
    pauseAll: () => act(() => window.api.downloadsPauseAll()),
    resumeAll: () => act(() => window.api.downloadsResumeAll()),
    clearFinished: () => act(() => window.api.downloadsClearFinished()),

    updateSettings: async (patch) => {
      const res = await window.api.downloadSettingsSet(patch)
      if (res.ok) set({ settings: res.data })
      else toastError(res.error)
    },

    chooseDirectory: async () => {
      const res = await window.api.downloadPickDir()
      if (!res.ok) return toastError(res.error)
      if (res.data) await get().updateSettings({ directory: res.data })
    }
  }
})

/** Jumlah job yang belum selesai (untuk badge sidebar). */
export const useActiveCount = (): number =>
  useDownloads((s) => {
    let n = 0
    for (const j of s.jobs.values()) if (j.status !== 'done' && j.status !== 'error') n++
    return n
  })
