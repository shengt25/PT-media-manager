import type { ScrapeProgress } from '@/api/scrape'
import { Progress } from '@/components/ui/progress'
import { describeProgress } from '@/lib/scrapeJobs'

export function ScrapeProgressBar({ progress }: { progress: ScrapeProgress | null }) {
  // Indeterminate until the job runs and knows how much there is to do
  const value = progress?.state === 'running' && progress.total
    ? (progress.current / progress.total) * 100
    : null
  return (
    <div className="space-y-1">
      <Progress value={value} />
      <p className="text-xs text-muted-foreground">{describeProgress(progress)}</p>
    </div>
  )
}
