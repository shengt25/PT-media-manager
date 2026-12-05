import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { getSettings, updateSettings } from '@/api/settings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SettingsSection } from './SettingsSection'

export function TmdbSettings() {
  const [proxy, setProxy] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getSettings()
      .then(s => setProxy(s.tmdb_proxy ?? ''))
      .catch(e => toast.error(e.message))
  }, [])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await updateSettings(proxy.trim() || null)
      toast.success('Proxy saved')
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsSection title="TMDB" description="Connection used for metadata and artwork while scraping.">
      <form onSubmit={handleSave} className="grid max-w-md gap-1.5">
        <Label htmlFor="tmdb-proxy">Proxy</Label>
        <p className="text-xs text-muted-foreground">
          HTTP/HTTPS proxy for TMDB API and image requests. Leave empty to disable.
        </p>
        <div className="mt-1 flex gap-2">
          <Input
            id="tmdb-proxy"
            placeholder="http://127.0.0.1:7890"
            value={proxy}
            onChange={e => setProxy(e.target.value)}
          />
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </SettingsSection>
  )
}
