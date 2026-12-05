import { useEffect, useEffectEvent, useState } from 'react'
import { CircleAlert, Star } from 'lucide-react'
import { API_BASE } from '@/api/client'
import { type Media, type Episode, listEpisodes } from '@/api/media'
import { type Entry } from '@/api/entries'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatSize } from '@/lib/format'
import { cn } from '@/lib/utils'
import { MEDIA_TYPE_LABEL, STATUS_BADGE } from '@/lib/status'
import { SectionLabel } from './SectionLabel'
import { ScrapeModal } from './ScrapeModal'
import { RescrapeDialog } from './RescrapeDialog'
import { ScrapeProgressBar } from './ScrapeProgressBar'
import { resumeScrape, useScrapeJob } from '@/lib/scrapeJobs'

interface Props {
  media: Media | null
  entry: Entry | null
  /** Reload one entry's media after a job changed it */
  onRefresh: (entryId: number) => void
}

// Keyed by media and refresh count, so each load starts from a fresh mount
function EpisodeList({ mediaId }: { mediaId: number }) {
  const [entries, setEntries] = useState<Episode[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    listEpisodes(mediaId)
      .then(rows => { if (active) setEntries(rows) })
      .catch(() => { if (active) setEntries([]) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [mediaId])

  if (loading) return <p className="border-t pt-4 text-xs text-muted-foreground">Loading episodes…</p>
  if (entries.length === 0) return (
    <p className="border-t pt-4 text-xs text-muted-foreground">No video files found.</p>
  )

  const identified = entries.filter(e => e.season != null)
  const unidentified = entries.filter(e => e.season == null)
  const seasons = [...new Set(identified.map(e => e.season as number))].sort((a, b) => a - b)

  const counts = [
    [entries.filter(e => e.status === 'pending').length, 'not scraped'],
    [entries.filter(e => e.status === 'fetch_failed').length, 'fetch failed'],
    [entries.filter(e => e.status === 'no_tmdb_data').length, 'no TMDB data'],
    [unidentified.length, 'unidentified'],
  ] as const
  const summary = [
    `${entries.length} files`,
    ...counts.filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`),
  ].join(' · ')

  return (
    <div className="space-y-3 border-t pt-4">
      <p className="text-xs text-muted-foreground">{summary}</p>
      {seasons.map(s => (
        <div key={s}>
          <SectionLabel className="mb-1">Season {s}</SectionLabel>
          <div className="space-y-0.5">
            {identified
              .filter(e => e.season === s)
              .sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0))
              .map(e => <EpisodeRow key={e.file} episode={e} />)}
          </div>
          <Separator className="mt-2" />
        </div>
      ))}
      {unidentified.length > 0 && (
        <div>
          <SectionLabel className="mb-1 text-warning">Unidentified files</SectionLabel>
          <div className="space-y-0.5">
            {unidentified.map(e => <EpisodeRow key={e.file} episode={e} />)}
          </div>
        </div>
      )}
    </div>
  )
}

// Why a file still shows its file name, and what to do about it
const STATUS_HINT: Partial<Record<Episode['status'], { text: string; className: string }>> = {
  pending: {
    text: 'Not scraped yet',
    className: 'text-muted-foreground',
  },
  fetch_failed: {
    text: 'TMDB request failed. Retry with Scrape updates.',
    className: 'text-destructive',
  },
  no_tmdb_data: {
    text: 'TMDB has no data for this episode. Check the season and episode number.',
    className: 'text-warning',
  },
  unidentified: {
    text: 'No season or episode number found in the file name.',
    className: 'text-warning',
  },
}

function EpisodeRow({ episode: e }: { episode: Episode }) {
  const hint = STATUS_HINT[e.status]
  const fileName = e.file.split('/').pop() ?? e.file
  return (
    <div className="flex items-baseline gap-2 py-0.5 text-sm">
      <span className="text-muted-foreground w-8 shrink-0 font-mono text-xs">
        {e.episode != null && `E${String(e.episode).padStart(2, '0')}`}
      </span>
      {e.status === 'matched' ? (
        <span className="flex-1 min-w-0 truncate" title={e.file}>{e.title ?? '-'}</span>
      ) : (
        <span className="flex-1 min-w-0 truncate font-mono text-xs text-muted-foreground" title={e.file}>
          {fileName}
        </span>
      )}
      {hint && (
        <Tooltip>
          <TooltipTrigger aria-label={hint.text} className="shrink-0 self-center rounded-full">
            <CircleAlert className={cn('size-3.5', hint.className)} />
          </TooltipTrigger>
          <TooltipContent side="left">{hint.text}</TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}

export function DetailPanel({ media, entry, onRefresh }: Props) {
  if (!media || !entry) {
    return (
      <aside className="p-5 text-sm text-muted-foreground">
        Select a media item from the list.
      </aside>
    )
  }
  return <MediaDetail key={media.id} media={media} entry={entry} onRefresh={onRefresh} />
}

function MediaDetail({ media, entry, onRefresh }: { media: Media; entry: Entry; onRefresh: (entryId: number) => void }) {
  const [scrapeOpen, setScrapeOpen] = useState(false)
  const [scrapeMode, setScrapeMode] = useState<'confirm' | 'rescrape'>('confirm')
  const [rescrapeOpen, setRescrapeOpen] = useState(false)
  const [episodeKey, setEpisodeKey] = useState(0)
  const [posterError, setPosterError] = useState(false)
  const job = useScrapeJob(media.id)

  // After a scrape or sync: reload the episode rows and the media item
  function handleJobDone() {
    setEpisodeKey(k => k + 1)
    onRefresh(media.entry_id)
  }

  // A job may already be queued or running for this item (started before a
  // reload, in another tab, or from a dialog since closed): follow it here.
  const onResumedDone = useEffectEvent(handleJobDone)
  useEffect(() => {
    resumeScrape(media.id, onResumedDone)
  }, [media.id])

  const metadata = media.metadata
  const isTV = entry.media_type === 'tv'
  const isPartial = media.scrape_status === 'partial'
  const isScraped = media.scrape_status === 'confirmed' || isPartial
  const badge = STATUS_BADGE[media.scrape_status]

  function handleRescrapeClick() {
    if (isTV && isScraped) {
      setRescrapeOpen(true)
    } else {
      setScrapeOpen(true)
    }
  }

  const details = (
    <div className="space-y-1">
      <SectionLabel>Details</SectionLabel>
      <p className="font-mono text-xs break-words">{media.source_name}</p>
      {media.size != null && <p className="text-xs text-muted-foreground">{formatSize(media.size)}</p>}
      <p className="text-xs text-muted-foreground">Added {media.date_added.slice(0, 10)}</p>
    </div>
  )

  return (
    <ScrollArea className="h-full">
      <aside className="space-y-4 p-5">
        {isScraped && metadata ? (
          <>
            <div className="flex gap-3">
              {!posterError ? (
                <img
                  src={`${API_BASE}/media/${media.id}/thumb`}
                  alt=""
                  className="w-24 shrink-0 self-start rounded-md object-cover shadow-sm"
                  onError={() => setPosterError(true)}
                />
              ) : (
                <div className="h-36 w-24 shrink-0 rounded-md bg-muted" />
              )}
              <div className="min-w-0 flex-1">
                <h2 className="text-base leading-tight font-semibold">
                  {metadata.title}
                  {metadata.year && <span className="ml-2 font-normal text-muted-foreground">({metadata.year})</span>}
                </h2>
                {metadata.originaltitle && metadata.originaltitle !== metadata.title && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{metadata.originaltitle}</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {metadata.rating && (
                    <Badge variant="secondary">
                      <Star className="fill-current" />
                      {parseFloat(metadata.rating).toFixed(1)}
                    </Badge>
                  )}
                  <Badge variant="outline">{MEDIA_TYPE_LABEL[entry.media_type] ?? entry.media_type}</Badge>
                  {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
                </div>
              </div>
            </div>
            {metadata.plot && (
              <p className="line-clamp-6 text-sm leading-relaxed text-muted-foreground">{metadata.plot}</p>
            )}
            <div className="border-t pt-4">{details}</div>
            <Button size="sm" variant="outline" onClick={handleRescrapeClick}>
              {isPartial ? 'Scrape updates' : 'Re-scrape'}
            </Button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">{entry.name}</span>
              <Badge variant="outline">{MEDIA_TYPE_LABEL[entry.media_type] ?? entry.media_type}</Badge>
              {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
            </div>
            {details}
            <Button size="sm" onClick={() => { setScrapeMode('confirm'); setScrapeOpen(true) }}>Scrape</Button>
          </>
        )}

        {job.active && <ScrapeProgressBar progress={job.progress} />}

        {isTV && <EpisodeList key={episodeKey} mediaId={media.id} />}

        <ScrapeModal
          open={scrapeOpen}
          media={media}
          entry={entry}
          mode={scrapeMode}
          onClose={() => setScrapeOpen(false)}
          onDone={() => { setScrapeOpen(false); setScrapeMode('confirm'); handleJobDone() }}
        />

        <RescrapeDialog
          open={rescrapeOpen}
          media={media}
          entry={entry}
          onClose={() => setRescrapeOpen(false)}
          onFullRescrape={() => { setRescrapeOpen(false); setScrapeMode('rescrape'); setScrapeOpen(true) }}
          onSynced={() => { setRescrapeOpen(false); handleJobDone() }}
        />
      </aside>
    </ScrollArea>
  )
}
