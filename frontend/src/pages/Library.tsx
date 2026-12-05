import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { listEntries, type Entry } from '@/api/entries'
import { listMedia, type Media } from '@/api/media'
import { runScan, type ScanResultItem } from '@/api/scan'
import { Button } from '@/components/ui/button'
import { ScanQueue } from '@/components/ScanQueue'
import { MediaList } from '@/components/MediaList'
import { DetailPanel } from '@/components/DetailPanel'
import { ResizablePanel } from '@/components/ResizablePanel'
import { AppHeader } from '@/components/AppHeader'
import { ScrapeQueueMenu } from '@/components/ScrapeQueueMenu'
import { AlertTriangle, Loader2 } from 'lucide-react'

function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

/** Loads every entry and its media; one entry's failure leaves the others shown */
async function loadLibrary() {
  const entries = await listEntries()
  const results = await Promise.allSettled(entries.map(e => listMedia(e.id)))
  const mediaMap = new Map<number, Media[]>()
  const mediaErrors = new Map<number, string>()
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') mediaMap.set(entries[i].id, r.value)
    else mediaErrors.set(entries[i].id, errorMessage(r.reason))
  })
  return { entries, mediaMap, mediaErrors }
}

export function Library() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [mediaMap, setMediaMap] = useState<Map<number, Media[]>>(new Map())
  const [selectedMedia, setSelectedMedia] = useState<Media | null>(null)
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null)
  const [scanResults, setScanResults] = useState<ScanResultItem[]>([])
  const [scanning, setScanning] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  // Entries whose media did not load, with the reason
  const [mediaErrors, setMediaErrors] = useState<Map<number, string>>(new Map())
  const [reloadKey, setReloadKey] = useState(0)

  const refreshMedia = useCallback(async (entryId: number) => {
    try {
      const media = await listMedia(entryId)
      setMediaMap(prev => new Map(prev).set(entryId, media))
      setMediaErrors(prev => {
        if (!prev.has(entryId)) return prev
        const next = new Map(prev)
        next.delete(entryId)
        return next
      })
      // Read the selection when the reload lands, not when it was asked for:
      // a background job can finish after the user picked something else.
      setSelectedMedia(prev =>
        prev?.entry_id === entryId ? media.find(m => m.id === prev.id) ?? prev : prev
      )
    } catch (e: unknown) {
      toast.error(errorMessage(e))
    }
  }, [])

  useEffect(() => {
    // Ignore a response that lands after unmount (or StrictMode's re-run)
    let active = true
    loadLibrary()
      .then(data => {
        if (!active) return
        setEntries(data.entries)
        setMediaMap(data.mediaMap)
        setMediaErrors(data.mediaErrors)
      })
      .catch((e: unknown) => {
        if (active) setLoadError(errorMessage(e))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reloadKey])

  function handleRetry() {
    setLoading(true)
    setLoadError(null)
    setReloadKey(k => k + 1)
  }

  async function handleScan() {
    setScanning(true)
    try {
      const results = await runScan()
      const autoRemovedEntries: number[] = []
      for (const r of results) {
        for (const name of r.auto_removed) {
          toast.warning(`[${r.entry_name}] "${name}" was missing from library, DB record removed`)
          autoRemovedEntries.push(r.entry_id)
        }
        for (const note of r.notes) {
          toast.warning(`[${r.entry_name}] ${note}`)
        }
      }
      if (autoRemovedEntries.length > 0) {
        await Promise.all([...new Set(autoRemovedEntries)].map(id => refreshMedia(id)))
      }
      const withDiff = results.filter(r => r.added.length > 0 || r.removed.length > 0 || r.episode_updates.length > 0)
      setScanResults(withDiff)
      if (withDiff.length === 0 && results.every(r => r.auto_removed.length === 0)) {
        toast('No changes detected')
      }
    } catch (e: unknown) {
      toast.error(errorMessage(e))
    } finally {
      setScanning(false)
    }
  }

  function handleConfirmedAdd(entryId: number, sourcePath: string) {
    setScanResults(prev =>
      prev.map(r => r.entry_id === entryId ? { ...r, added: r.added.filter(n => n.source_path !== sourcePath) } : r)
          .filter(r => r.added.length > 0 || r.removed.length > 0 || r.episode_updates.length > 0)
    )
    refreshMedia(entryId)
  }

  function handleConfirmedRemove(entryId: number, mediaId: number) {
    setScanResults(prev =>
      prev.map(r => r.entry_id === entryId ? { ...r, removed: r.removed.filter(m => m.id !== mediaId) } : r)
          .filter(r => r.added.length > 0 || r.removed.length > 0 || r.episode_updates.length > 0)
    )
    refreshMedia(entryId)
  }

  function handleConfirmedEpisodeUpdates(entryId: number, mediaId: number) {
    setScanResults(prev =>
      prev.map(r => r.entry_id === entryId ? { ...r, episode_updates: r.episode_updates.filter(u => u.media_id !== mediaId) } : r)
          .filter(r => r.added.length > 0 || r.removed.length > 0 || r.episode_updates.length > 0)
    )
    refreshMedia(entryId)
  }

  function handleSelect(media: Media, entry: Entry) {
    setSelectedMedia(media)
    setSelectedEntry(entry)
  }

  return (
    <div className="flex flex-col h-full">
      <AppHeader>
        <ScrapeQueueMenu />
        <Button size="sm" onClick={handleScan} disabled={scanning}>
          {scanning && <Loader2 className="animate-spin" />}
          {scanning ? 'Scanning…' : 'Scan'}
        </Button>
      </AppHeader>

      {scanResults.length > 0 && (
        <ScanQueue
          results={scanResults}
          onConfirmedAdd={handleConfirmedAdd}
          onConfirmedRemove={handleConfirmedRemove}
          onConfirmedEpisodeUpdates={handleConfirmedEpisodeUpdates}
        />
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden max-lg:flex-col">
        <div className="flex-1 min-w-0 overflow-hidden flex flex-col">
          {loading ? (
            <p className="p-4 text-sm text-muted-foreground">Loading…</p>
          ) : loadError !== null ? (
            <div className="flex flex-col items-start gap-2 p-4">
              <p className="text-sm text-destructive">Couldn't load the library: {loadError}</p>
              <Button variant="outline" size="sm" onClick={handleRetry}>Retry</Button>
            </div>
          ) : (
            <>
              {mediaErrors.size > 0 && (
                <div role="alert" className="flex shrink-0 items-center gap-2 border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">
                  <AlertTriangle className="size-4 shrink-0" />
                  <p className="min-w-0 flex-1">
                    Couldn't load media for{' '}
                    {entries.filter(e => mediaErrors.has(e.id)).map(e => `${e.name} (${mediaErrors.get(e.id)})`).join(', ')}.
                  </p>
                  <Button variant="outline" size="sm" onClick={handleRetry}>Retry</Button>
                </div>
              )}
              <MediaList
                entries={entries}
                mediaMap={mediaMap}
                selectedId={selectedMedia?.id ?? null}
                onSelect={handleSelect}
              />
            </>
          )}
        </div>

        <ResizablePanel>
          <DetailPanel
            media={selectedMedia}
            entry={selectedEntry}
            onRefresh={refreshMedia}
          />
        </ResizablePanel>
      </div>
    </div>
  )
}
