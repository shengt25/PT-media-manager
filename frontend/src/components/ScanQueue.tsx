import { useState } from 'react'
import { toast } from 'sonner'
import { confirmAdd, confirmEpisodeUpdates, confirmRemove, type ScanResultItem } from '@/api/scan'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { SectionLabel } from './SectionLabel'

const ROW_KIND = {
  add: { symbol: '+', label: 'New', action: 'Add', variant: 'success' },
  episodes: { symbol: '~', label: 'New episodes', action: 'Link', variant: 'warning' },
  remove: { symbol: '−', label: 'Missing', action: 'Remove', variant: 'destructive' },
} as const

interface Props {
  results: ScanResultItem[]
  onConfirmedAdd: (entryId: number, sourceName: string) => void
  onConfirmedRemove: (entryId: number, mediaId: number) => void
  onConfirmedEpisodeUpdates: (entryId: number, mediaId: number) => void
}

export function ScanQueue({ results, onConfirmedAdd, onConfirmedRemove, onConfirmedEpisodeUpdates }: Props) {
  const [loading, setLoading] = useState<string | null>(null)

  const allRows = results.flatMap(r => [
    ...r.added.map(item => ({ type: 'add' as const, entryId: r.entry_id, entryName: r.entry_name, name: item.source_path, id: `add-${r.entry_id}-${item.source_path}` })),
    ...r.removed.map(m => ({ type: 'remove' as const, entryId: r.entry_id, entryName: r.entry_name, name: m.source_name, mediaId: m.id, id: `rm-${m.id}` })),
    ...r.episode_updates.map(u => ({
      type: 'episodes' as const,
      entryId: r.entry_id,
      entryName: r.entry_name,
      name: u.source_name,
      mediaId: u.media_id,
      files: u.files,
      id: `ep-${u.media_id}-${u.files.join('|')}`,
    })),
  ])

  if (allRows.length === 0) return null

  async function handleAdd(entryId: number, sourcePath: string) {
    const key = `add-${entryId}-${sourcePath}`
    setLoading(key)
    try {
      await confirmAdd(entryId, sourcePath)
      toast.success(`Added: ${sourcePath}`)
      onConfirmedAdd(entryId, sourcePath)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(null)
    }
  }

  async function handleRemove(entryId: number, mediaId: number, sourceName: string) {
    const key = `rm-${mediaId}`
    setLoading(key)
    try {
      await confirmRemove(mediaId)
      toast.success(`Removed: ${sourceName}`)
      onConfirmedRemove(entryId, mediaId)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(null)
    }
  }

  async function handleEpisodeUpdates(entryId: number, mediaId: number, sourceName: string, files: string[]) {
    const key = `ep-${mediaId}-${files.join('|')}`
    setLoading(key)
    try {
      const result = await confirmEpisodeUpdates(mediaId, files)
      toast.success(`Linked ${result.linked} episode${result.linked !== 1 ? 's' : ''}: ${sourceName}`)
      onConfirmedEpisodeUpdates(entryId, mediaId)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(null)
    }
  }

  return (
    <Card size="sm" className="m-3 gap-0 pb-0 shadow-sm">
      <CardHeader className="flex items-baseline gap-2 border-b">
        <SectionLabel>Scan Results</SectionLabel>
        <span className="text-xs text-muted-foreground">{allRows.length} pending</span>
      </CardHeader>
      <CardContent className="max-h-64 divide-y overflow-y-auto px-0">
        {allRows.map(row => {
          const kind = ROW_KIND[row.type]
          return (
            <div key={row.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Badge variant={kind.variant} className="w-6 shrink-0 px-0 font-mono" aria-label={kind.label}>
                {kind.symbol}
              </Badge>
              <span className="min-w-0 flex-1 truncate font-mono text-xs">
                {row.type === 'episodes' ? `${row.name} · ${row.files.length} new episode${row.files.length !== 1 ? 's' : ''}` : row.name}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">→ {row.entryName}</span>
              <Button
                size="xs"
                variant={row.type === 'remove' ? 'destructive' : 'outline'}
                className="shrink-0"
                disabled={loading === row.id}
                onClick={() =>
                  row.type === 'add'
                    ? handleAdd(row.entryId, row.name)
                    : row.type === 'episodes'
                      ? handleEpisodeUpdates(row.entryId, row.mediaId, row.name, row.files)
                      : handleRemove(row.entryId, row.mediaId, row.name)
                }
              >
                {loading === row.id && <Loader2 className="animate-spin" />}
                {kind.action}
              </Button>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
