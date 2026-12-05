import { apiFetch } from './client'

export interface TmdbCandidate {
  tmdb_id: number
  title: string
  year: string | null
  overview: string | null
  rating: number | null
  poster_path: string | null
}


export const getPoster = (tmdbId: number, mediaType: string, language: string) =>
  apiFetch<{ poster_path: string | null }>(`/scrape/poster?tmdb_id=${tmdbId}&media_type=${mediaType}&language=${language}`)

export const searchScrape = (mediaId: number, query: string, year?: number, language = 'zh-CN') =>
  apiFetch<TmdbCandidate[]>(`/scrape/${mediaId}/search`, {
    method: 'POST',
    body: JSON.stringify({ query, year, language }),
  })

export interface ScrapeProgress {
  state: 'queued' | 'running' | 'done' | 'cancelled'
  /** Jobs to finish before this one starts; 0 once it runs */
  ahead: number
  current: number
  total: number | null
  done: boolean
  cancelled: boolean
  warnings: string[]
  error: string | null
}

export interface QueuedJob {
  media_id: number
  kind: 'scrape' | 'rescrape' | 'sync'
  label: string
  current: number
  total: number | null
}

export interface ScrapeQueue {
  running: QueuedJob | null
  waiting: QueuedJob[]
}

/** The latest job for a media item, or null if it never had one */
export const getScrapeStatus = (mediaId: number) =>
  apiFetch<ScrapeProgress | null>(`/scrape/${mediaId}/status`)

export const getScrapeQueue = () => apiFetch<ScrapeQueue>('/scrape/queue')

export const cancelQueuedScrapes = () =>
  apiFetch<{ cancelled: number }>('/scrape/queue', { method: 'DELETE' })

export const confirmScrape = (mediaId: number, tmdbId: number, language = 'zh-CN', imageLanguage?: string) =>
  apiFetch<ScrapeProgress>(`/scrape/${mediaId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ tmdb_id: tmdbId, language, image_language: imageLanguage }),
  })

export const rescrape = (mediaId: number, tmdbId: number, language = 'zh-CN', imageLanguage?: string) =>
  apiFetch<ScrapeProgress>(`/scrape/${mediaId}/rescrape`, {
    method: 'POST',
    body: JSON.stringify({ tmdb_id: tmdbId, language, image_language: imageLanguage }),
  })

export const syncEpisodes = (mediaId: number) =>
  apiFetch<ScrapeProgress>(`/scrape/${mediaId}/sync-episodes`, { method: 'POST' })
