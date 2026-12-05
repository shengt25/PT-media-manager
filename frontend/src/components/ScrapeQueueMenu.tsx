import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { cancelQueuedScrapes, getScrapeQueue, type QueuedJob, type ScrapeQueue } from '@/api/scrape'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const POLL_MS = 2000

const KIND_LABEL: Record<QueuedJob['kind'], string> = {
  scrape: 'Scrape',
  rescrape: 'Re-scrape',
  sync: 'Sync',
}

function JobRow({ job, running }: { job: QueuedJob; running?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-1.5 py-1 text-sm">
      <span className="min-w-0 flex-1 truncate font-mono text-xs" title={job.label}>{job.label}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
        {running && job.total ? `${job.current}/${job.total}` : KIND_LABEL[job.kind]}
      </span>
    </div>
  )
}

/** Shows the scrape queue while it has work, with a way to drop what waits */
export function ScrapeQueueMenu() {
  const [queue, setQueue] = useState<ScrapeQueue | null>(null)

  useEffect(() => {
    let active = true
    const poll = () => getScrapeQueue()
      .then(q => { if (active) setQueue(q) })
      .catch(() => {})
    poll()
    const timer = setInterval(poll, POLL_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [])

  const waiting = queue?.waiting ?? []
  const running = queue?.running ?? null
  if (!running && waiting.length === 0) return null

  async function handleCancel() {
    try {
      const { cancelled } = await cancelQueuedScrapes()
      setQueue(q => q && { ...q, waiting: [] })
      toast(`Cancelled ${cancelled} queued scrape${cancelled !== 1 ? 's' : ''}`)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <Loader2 className="animate-spin" />
        Queue · {waiting.length + (running ? 1 : 0)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        {running && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Running</DropdownMenuLabel>
            <JobRow job={running} running />
          </DropdownMenuGroup>
        )}
        {waiting.length > 0 && (
          <>
            {running && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              <DropdownMenuLabel>Waiting · {waiting.length}</DropdownMenuLabel>
              <div className="max-h-60 overflow-y-auto">
                {waiting.map(job => <JobRow key={job.media_id} job={job} />)}
              </div>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={handleCancel}>
              Cancel all queued
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
