import type { Media } from '@/api/media'

// How a scrape status shows on a poster; confirmed shows nothing
export const STATUS_BADGE: Partial<Record<Media['scrape_status'], { label: string; variant: 'warning' | 'info' }>> = {
  pending: { label: 'Unscraped', variant: 'warning' },
  partial: { label: 'Partial', variant: 'info' },
}

export const MEDIA_TYPE_LABEL: Record<string, string> = { movie: 'Movie', tv: 'TV' }

export const BACKGROUND_SCRAPE_NOTICE = 'Scraping continues in the background. You will be notified when it finishes.'
