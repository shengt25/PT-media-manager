import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { syncEpisodes } from '@/api/scrape'
import { type Media } from '@/api/media'
import { type Entry } from '@/api/entries'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { BACKGROUND_SCRAPE_NOTICE } from '@/lib/status'
import { trackScrape, useScrapeJob } from '@/lib/scrapeJobs'
import { ScrapeProgressBar } from './ScrapeProgressBar'

interface Props {
  open: boolean
  media: Media
  entry: Entry
  onClose: () => void
  onFullRescrape: () => void   // opens ScrapeModal
  onSynced: () => void         // after sync-episodes completes
}

export function RescrapeDialog({ open, media, entry, onClose, onFullRescrape, onSynced }: Props) {
  const [submitting, setSubmitting] = useState(false)
  const job = useScrapeJob(media.id)
  const busy = submitting || job.active
  const canSync = entry.media_type === 'tv' && media.scrape_status === 'partial'

  async function handleSync() {
    setSubmitting(true)
    try {
      await syncEpisodes(media.id)
      trackScrape(media.id, onSynced, 'Sync complete')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  // Closing does not cancel: the job runs on the server and is still followed
  function handleClose() {
    if (job.active) toast(BACKGROUND_SCRAPE_NOTICE)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && handleClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Re-scrape</DialogTitle>
          <DialogDescription>
            {canSync
              ? 'Choose how to update this TV show.'
              : 'This will delete all generated files and re-scrape.'}
          </DialogDescription>
        </DialogHeader>
        {job.active && <ScrapeProgressBar progress={job.progress} />}
        <div className="grid gap-2">
          {canSync && (
            <Button variant="outline" className="h-auto flex-col items-start gap-0.5 py-2 text-left" disabled={busy} onClick={handleSync}>
              <span className="flex items-center gap-1.5">
                {busy && <Loader2 className="animate-spin" />}
                {busy ? 'In progress' : 'Incremental scrape'}
              </span>
              <span className="text-xs font-normal text-muted-foreground">Only fetch episodes that are new or missing</span>
            </Button>
          )}
          <Button
            variant="destructive"
            className="h-auto flex-col items-start gap-0.5 py-2 text-left"
            disabled={busy}
            onClick={() => { onClose(); onFullRescrape() }}
          >
            Full re-scrape
            <span className="text-xs font-normal opacity-80">Delete all generated files and pick a new match</span>
          </Button>
          <Button variant="ghost" onClick={handleClose}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
