import { useCallback, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { API_BASE } from '@/api/client'
import { getScrapeStatus, type ScrapeProgress } from '@/api/scrape'

/*
 * Follows scrape jobs per media item, outside any component: a job keeps
 * running on the server when its dialog closes, so its progress stream, result
 * toasts and refresh callback live here and outlive the dialog. One stream per
 * media item, however many dialogs open for it.
 */

interface Tracked {
  source: EventSource
  progress: ScrapeProgress | null
  onSuccess?: () => void
  successMessage: string
}

const tracked = new Map<number, Tracked>()
const listeners = new Map<number, Set<() => void>>()

function notify(mediaId: number) {
  listeners.get(mediaId)?.forEach(listener => listener())
}

function finish(mediaId: number, state: ScrapeProgress, { onSuccess, successMessage }: Tracked) {
  tracked.delete(mediaId)
  notify(mediaId)
  // Cancelling is a user action on the whole queue, announced there
  if (state.cancelled) return
  if (state.error) {
    toast.error(state.error)
  } else {
    toast.success(successMessage)
    state.warnings.forEach(warning => toast.warning(warning))
    onSuccess?.()
  }
}

/**
 * Follow the media item's latest job until it ends. A later call while one is
 * followed only takes over the success callback, so the newest caller is told.
 */
export function trackScrape(mediaId: number, onSuccess?: () => void, successMessage = 'Scraped successfully') {
  const current = tracked.get(mediaId)
  if (current) {
    if (onSuccess) current.onSuccess = onSuccess
    current.successMessage = successMessage
    return
  }
  const source = new EventSource(`${API_BASE}/scrape/${mediaId}/progress`, { withCredentials: true })
  const entry: Tracked = { source, progress: null, onSuccess, successMessage }
  tracked.set(mediaId, entry)
  source.onmessage = ev => {
    const state: ScrapeProgress = JSON.parse(ev.data)
    if (!state.done) {
      entry.progress = state
      notify(mediaId)
      return
    }
    source.close()
    finish(mediaId, state, entry)
  }
  source.onerror = () => {
    source.close()
    tracked.delete(mediaId)
    notify(mediaId)
    toast.error('Lost connection to scrape progress')
  }
}

/** Pick up a job started elsewhere (another tab, or before a reload) */
export function resumeScrape(mediaId: number, onSuccess?: () => void) {
  if (tracked.has(mediaId)) return
  getScrapeStatus(mediaId)
    .then(state => {
      if (state && !state.done) trackScrape(mediaId, onSuccess)
    })
    .catch(() => {})
}

/**
 * The media item's job while one is followed: `active` from the moment it is
 * tracked, `progress` once the first update arrives.
 */
export function useScrapeJob(mediaId: number) {
  const subscribe = useCallback((listener: () => void) => {
    let set = listeners.get(mediaId)
    if (!set) listeners.set(mediaId, (set = new Set()))
    set.add(listener)
    return () => { set.delete(listener) }
  }, [mediaId])
  const active = useSyncExternalStore(subscribe, () => tracked.has(mediaId))
  const progress = useSyncExternalStore(subscribe, () => tracked.get(mediaId)?.progress ?? null)
  return { active, progress }
}

export function isTrackingScrape(mediaId: number) {
  return tracked.has(mediaId)
}

/** Progress line text for a job */
export function describeProgress(progress: ScrapeProgress | null) {
  if (!progress) return 'Starting…'
  if (progress.state === 'queued') {
    return progress.ahead > 0 ? `Queued · ${progress.ahead} ahead` : 'Queued · next'
  }
  return progress.total ? `Scraping… ${progress.current}/${progress.total}` : 'Scraping…'
}
