import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, AlertTriangle, ListFilter } from 'lucide-react'
import { API_BASE } from '@/api/client'
import { type Entry } from '@/api/entries'
import { type Media } from '@/api/media'
import { cn } from '@/lib/utils'
import { STATUS_BADGE } from '@/lib/status'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface Props {
  entries: Entry[]
  mediaMap: Map<number, Media[]>
  selectedId: number | null
  onSelect: (media: Media, entry: Entry) => void
}

// A media item together with the entry it belongs to
interface Item {
  media: Media
  entry: Entry
}

function sortItems(items: Item[]) {
  return [...items].sort(({ media: a }, { media: b }) => {
    const statusWeight = (media: Media) => {
      if (media.scrape_status === 'pending') return 0
      if (media.scrape_status === 'partial') return 1
      return 2
    }
    const byStatus = statusWeight(a) - statusWeight(b)
    if (byStatus !== 0) return byStatus
    return a.source_name.localeCompare(b.source_name)
  })
}

function MediaCard({ media, selected, onClick }: { media: Media; selected: boolean; onClick: () => void }) {
  const [posterError, setPosterError] = useState(false)
  const displayName = media.source_name
  const metadata = media.metadata

  const title = metadata?.title
  const year = metadata?.year
  const label = title ? `${title}${year ? ` (${year})` : ''}` : displayName
  const isScraped = media.scrape_status === 'confirmed' || media.scrape_status === 'partial'
  const hasPoster = isScraped && !posterError
  const badge = STATUS_BADGE[media.scrape_status]

  return (
    <button
      onClick={onClick}
      className={cn(
        'group w-full overflow-hidden rounded-lg border bg-card text-left shadow-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        selected ? 'border-primary ring-2 ring-ring/25' : 'border-border hover:border-ring/60'
      )}
    >
      <div className="relative aspect-[2/3] bg-muted">
        {hasPoster ? (
          <img
            src={`${API_BASE}/media/${media.id}/thumb`}
            alt=""
            className="size-full object-cover"
            onError={() => setPosterError(true)}
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-muted px-2">
            <span className="line-clamp-4 break-words text-center text-xs font-medium leading-snug text-muted-foreground">
              {displayName}
            </span>
          </div>
        )}
        {badge && (
          <Badge variant={badge.variant} className="absolute top-2 left-2 max-w-[calc(100%-1rem)]">
            {badge.label}
          </Badge>
        )}
        {media.incomplete && (
          <Tooltip>
            <TooltipTrigger
              render={<Badge variant="warning" className="absolute top-2 right-2 size-5 rounded-full p-0" />}
              aria-label="Some files are missing TMDB data"
            >
              <AlertTriangle />
            </TooltipTrigger>
            <TooltipContent>Some files are missing TMDB data</TooltipContent>
          </Tooltip>
        )}
      </div>
      <div className="min-h-20 p-2.5">
        <p
          className={cn(
            'text-sm font-medium',
            isScraped
              ? 'line-clamp-2 leading-snug'
              : 'line-clamp-3 break-all leading-normal'
          )}
        >
          {label}
        </p>
        {!isScraped && title && (
          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{displayName}</p>
        )}
      </div>
    </button>
  )
}

const FILTERS = [
  { value: 'pending', label: 'Unscraped', match: (m: Media) => m.scrape_status === 'pending' },
  { value: 'partial', label: 'Partial', match: (m: Media) => m.scrape_status === 'partial' },
  { value: 'confirmed', label: 'Scraped', match: (m: Media) => m.scrape_status === 'confirmed' },
  { value: 'incomplete', label: 'Missing data', match: (m: Media) => m.incomplete },
] as const

function MediaGrid({ items, selectedId, onSelect }: {
  items: Item[]
  selectedId: number | null
  onSelect: (media: Media, entry: Entry) => void
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3 md:grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
      {sortItems(items).map(({ media, entry }) => (
        <MediaCard
          key={media.id}
          media={media}
          selected={selectedId === media.id}
          onClick={() => onSelect(media, entry)}
        />
      ))}
    </div>
  )
}

function Count({ n }: { n: number }) {
  return <span className="tabular-nums text-muted-foreground/70 group-data-active/tab:text-foreground/70">{n}</span>
}

function StatusFilter({ selected, counts, onChange }: {
  selected: string[]
  counts: Record<string, number>
  onChange: (next: string[]) => void
}) {
  const active = FILTERS.filter(f => selected.includes(f.value))
  const label = active.length === 0 ? 'All' : active.length === 1 ? active[0].label : `${active.length} filters`
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn(active.length > 0 ? 'border-primary/40 text-foreground' : 'font-normal text-muted-foreground')}
          />
        }
      >
        <ListFilter />
        {label}
        <ChevronDown className="opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        {FILTERS.map(f => (
          <DropdownMenuCheckboxItem
            key={f.value}
            checked={selected.includes(f.value)}
            closeOnClick={false}
            onCheckedChange={checked =>
              onChange(checked ? [...selected, f.value] : selected.filter(v => v !== f.value))
            }
          >
            {f.label}
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">{counts[f.value]}</span>
          </DropdownMenuCheckboxItem>
        ))}
        {selected.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onChange([])} className="text-muted-foreground">
              Clear filters
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function EmptyText({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('p-4 text-sm text-muted-foreground', className)} {...props} />
}

export function MediaList({ entries, mediaMap, selectedId, onSelect }: Props) {
  // Tab and filter live in the URL so a reload or a bookmark keeps the view.
  const [params, setParams] = useSearchParams()

  const entryParam = Number(params.get('entry'))
  const activeEntry = entries.find(e => e.id === entryParam) ?? null
  // Several statuses may be ticked; an item shows if it matches any of them.
  const selected = (params.get('status') ?? '').split(',').filter(v => FILTERS.some(f => f.value === v))
  const filtering = selected.length > 0
  const matches = (m: Media) => !filtering || FILTERS.some(f => selected.includes(f.value) && f.match(m))

  function setParam(key: 'entry' | 'status', value: string | null) {
    setParams(prev => {
      const next = new URLSearchParams(prev)
      if (value === null) next.delete(key)
      else next.set(key, value)
      return next
    }, { replace: true })
  }

  if (entries.length === 0) {
    return (
      <EmptyText>
        No sources yet. Add one in{' '}
        <Link to="/settings" className="font-medium text-foreground underline underline-offset-4">Settings</Link>.
      </EmptyText>
    )
  }

  // Filter counts follow the selected tab; tab counts are always unfiltered.
  const scope: Item[] = (activeEntry ? [activeEntry] : entries)
    .flatMap(entry => (mediaMap.get(entry.id) ?? []).map(media => ({ media, entry })))
  const shown = scope.filter(item => matches(item.media))

  const tabs: { id: number | null; name: string; count: number }[] = [
    { id: null, name: 'All', count: entries.reduce((n, e) => n + (mediaMap.get(e.id)?.length ?? 0), 0) },
    ...entries.map(e => ({ id: e.id, name: e.name, count: (mediaMap.get(e.id) ?? []).length })),
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-4 border-b px-4 py-2">
        <Tabs
          value={activeEntry ? String(activeEntry.id) : 'all'}
          onValueChange={v => setParam('entry', v === 'all' ? null : String(v))}
          className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]"
        >
          <TabsList>
            {tabs.map(tab => (
              <TabsTrigger key={tab.id ?? 'all'} value={tab.id === null ? 'all' : String(tab.id)} className="group/tab flex-none px-2.5">
                {tab.name}
                <Count n={tab.count} />
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="shrink-0">
          <StatusFilter
            selected={selected}
            counts={Object.fromEntries(FILTERS.map(f => [f.value, scope.filter(item => f.match(item.media)).length]))}
            onChange={next => setParam('status', next.length > 0 ? next.join(',') : null)}
          />
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        {shown.length === 0 ? (
          <EmptyText>{filtering ? 'No media match this filter.' : 'No media yet.'}</EmptyText>
        ) : (
          <div className="p-4">
            <MediaGrid
              items={shown}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          </div>
        )}
      </ScrollArea>
    </div>
  )
}
