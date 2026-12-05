import { ScrollArea } from '@/components/ui/scroll-area'
import { AppHeader } from '@/components/AppHeader'
import { SourcesSettings } from '@/components/settings/SourcesSettings'
import { TmdbSettings } from '@/components/settings/TmdbSettings'

export function Settings() {
  return (
    <div className="flex h-full flex-col">
      <AppHeader title="Settings" />

      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto grid max-w-5xl gap-10 p-6">
          <SourcesSettings />
          <TmdbSettings />
        </div>
      </ScrollArea>
    </div>
  )
}
