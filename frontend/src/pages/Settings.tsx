import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { getSettings, updateSettings } from '@/api/settings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PageHeader } from '@/components/PageHeader'

export function Settings() {
  const [tmdbProxy, setTmdbProxy] = useState('')
  const [savingProxy, setSavingProxy] = useState(false)

  useEffect(() => {
    getSettings()
      .then(s => setTmdbProxy(s.tmdb_proxy ?? ''))
      .catch(e => toast.error(e.message))
  }, [])

  async function handleSaveProxy(e: React.FormEvent) {
    e.preventDefault()
    setSavingProxy(true)
    try {
      await updateSettings(tmdbProxy.trim() || null)
      toast.success('Proxy saved')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingProxy(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" />

      <ScrollArea className="min-h-0 flex-1">
        <form onSubmit={handleSaveProxy} className="grid max-w-md gap-1.5 p-4">
          <Label htmlFor="tmdb-proxy">TMDB Proxy</Label>
          <p className="text-xs text-muted-foreground">
            HTTP/HTTPS proxy used for TMDB API and image requests during scraping. Leave empty to disable.
          </p>
          <div className="mt-1 flex gap-2">
            <Input
              id="tmdb-proxy"
              placeholder="http://127.0.0.1:7890"
              value={tmdbProxy}
              onChange={e => setTmdbProxy(e.target.value)}
            />
            <Button type="submit" disabled={savingProxy}>
              {savingProxy ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      </ScrollArea>
    </div>
  )
}
