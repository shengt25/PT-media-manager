import { useRef, useState, type RefObject } from 'react'
import { Loader2, Star } from 'lucide-react'
import { toast } from 'sonner'
import { searchScrape, confirmScrape, rescrape, getPoster, type TmdbCandidate } from '@/api/scrape'
import { type Media } from '@/api/media'
import { type Entry } from '@/api/entries'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { BACKGROUND_SCRAPE_NOTICE } from '@/lib/status'
import { isTrackingScrape, trackScrape, useScrapeJob } from '@/lib/scrapeJobs'
import { ScrapeProgressBar } from './ScrapeProgressBar'

const LANGUAGES = [
  { value: 'zh-CN', label: '中文' },
  { value: 'en-US', label: 'English' },
  { value: 'ja-JP', label: '日本語' },
]

const TMDB_W92  = 'https://image.tmdb.org/t/p/w92'
const TMDB_W342 = 'https://image.tmdb.org/t/p/w342'

interface Props {
  open: boolean
  media: Media | null
  entry: Entry | null
  onClose: () => void
  onDone: () => void
  mode?: 'confirm' | 'rescrape'
}

export function ScrapeModal({ open, media, entry, onClose, onDone, mode = 'confirm' }: Props) {
  // Kept across opens: the language choice outlives a single search
  const [language, setLanguage] = useState('zh-CN')
  const [imageLanguage, setImageLanguage] = useState('zh-CN')
  const queryRef = useRef<HTMLInputElement>(null)

  if (!media || !entry) return null

  // Closing does not cancel: the job runs on the server and is still followed
  function handleClose() {
    if (media && isTrackingScrape(media.id)) toast(BACKGROUND_SCRAPE_NOTICE)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={v => !v && handleClose()}>
      <DialogContent className="flex h-[min(600px,85vh)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl" initialFocus={queryRef}>
        {/* The popup unmounts when closed, so each open starts a fresh search */}
        <ScrapeModalBody
          key={media.id}
          media={media}
          entry={entry}
          mode={mode}
          onClose={handleClose}
          onDone={onDone}
          queryRef={queryRef}
          language={language}
          onLanguageChange={setLanguage}
          imageLanguage={imageLanguage}
          onImageLanguageChange={setImageLanguage}
        />
      </DialogContent>
    </Dialog>
  )
}

interface BodyProps {
  media: Media
  entry: Entry
  mode: 'confirm' | 'rescrape'
  onClose: () => void
  onDone: () => void
  queryRef: RefObject<HTMLInputElement | null>
  language: string
  onLanguageChange: (lang: string) => void
  imageLanguage: string
  onImageLanguageChange: (lang: string) => void
}

function ScrapeModalBody({
  media, entry, mode, onClose, onDone, queryRef,
  language, onLanguageChange, imageLanguage, onImageLanguageChange,
}: BodyProps) {
  const [candidates, setCandidates] = useState<TmdbCandidate[]>([])
  const [selected, setSelected] = useState<TmdbCandidate | null>(null)
  // Prefill only: release names are often too noisy to match, so the user
  // trims the query and searches themselves.
  const [query, setQuery] = useState(() => media.source_name.replace(/[._]/g, ' ').trim())
  const [previewPoster, setPreviewPoster] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  // Whether a search has run since the modal opened, to tell "no results"
  // apart from "not searched yet".
  const [searched, setSearched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const job = useScrapeJob(media.id)
  const busy = submitting || job.active
  const [fetchingPoster, setFetchingPoster] = useState(false)

  async function fetchPoster(tmdbId: number, mediaType: string, imgLang: string) {
    setFetchingPoster(true)
    try {
      const res = await getPoster(tmdbId, mediaType, imgLang)
      setPreviewPoster(res.poster_path)
    } catch {
      // keep current poster on error
    } finally {
      setFetchingPoster(false)
    }
  }

  function selectCandidate(c: TmdbCandidate, imgLang: string) {
    setSelected(c)
    setPreviewPoster(c.poster_path)
    if (imgLang !== language) {
      fetchPoster(c.tmdb_id, entry.media_type, imgLang)
    }
  }

  function handleSelectCandidate(c: TmdbCandidate) {
    selectCandidate(c, imageLanguage)
  }

  function handleImageLanguageChange(lang: string | null) {
    if (lang == null) return
    onImageLanguageChange(lang)
    if (selected && lang !== language) {
      fetchPoster(selected.tmdb_id, entry.media_type, lang)
    } else if (selected && lang === language) {
      setPreviewPoster(selected.poster_path)
    }
  }

  async function handleSearch() {
    if (searching) return
    setSearching(true)
    setCandidates([])
    setSelected(null)
    setPreviewPoster(null)
    try {
      const results = await searchScrape(media.id, query, undefined, language)
      setCandidates(results)
      setSearched(true)
      if (results.length === 1) selectCandidate(results[0], imageLanguage)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setSearching(false)
    }
  }

  async function handleConfirm() {
    if (!selected) return
    setSubmitting(true)
    try {
      const imgLang = imageLanguage !== language ? imageLanguage : undefined
      if (mode === 'rescrape') {
        await rescrape(media.id, selected.tmdb_id, language, imgLang)
      } else {
        await confirmScrape(media.id, selected.tmdb_id, language, imgLang)
      }
      trackScrape(media.id, onDone)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <DialogHeader className="shrink-0 border-b px-5 py-3 pr-12">
        <DialogTitle className="truncate font-mono text-sm font-normal text-muted-foreground">
          {media.source_name}
        </DialogTitle>
      </DialogHeader>

      {/* search + language bar */}
      <div className="shrink-0 border-b px-5 py-3">
        <div className="flex w-full items-center gap-2">
          <Select value={language} onValueChange={v => { if (v != null) onLanguageChange(v) }}>
            <SelectTrigger className="w-28 shrink-0">
              <SelectValue>{LANGUAGES.find(l => l.value === language)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {LANGUAGES.map(l => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input
            ref={queryRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search TMDB…"
            className="flex-1"
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
          />
          <Button variant="outline" onClick={handleSearch} disabled={searching} className="shrink-0">
            Search
          </Button>
        </div>
      </div>

      {/* body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* left: candidates */}
        <div className="flex w-72 shrink-0 flex-col border-r">
          <ScrollArea className="min-h-0 flex-1">
            <div className="p-2 space-y-1">
              {searching && (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Searching…
                </div>
              )}
              {candidates.length === 0 && !searching && (
                <p className="text-sm text-muted-foreground text-center py-6 px-3">
                  {searched ? 'No results.' : 'Press Enter or Search to look up TMDB.'}
                </p>
              )}
              {candidates.map(c => (
                <button
                  key={c.tmdb_id}
                  onClick={() => handleSelectCandidate(c)}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md p-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                    selected?.tmdb_id === c.tmdb_id
                      ? 'bg-accent text-accent-foreground ring-1 ring-ring/40'
                      : 'hover:bg-accent/60'
                  )}
                >
                  {c.poster_path
                    ? <img src={`${TMDB_W92}${c.poster_path}`} alt="" className="w-8 h-11 object-cover rounded shrink-0" />
                    : <div className="w-8 h-11 bg-muted rounded shrink-0" />
                  }
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{c.title}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      {c.year ?? '-'} · <Star className="size-3 fill-current" /> {c.rating?.toFixed(1) ?? '-'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </ScrollArea>
        </div>

        {/* right: selected detail */}
        <ScrollArea className="flex-1">
          <div className="p-5">
          {selected ? (
            <div className="flex gap-4">
              <div className="shrink-0 space-y-2">
                {previewPoster
                  ? <img src={`${TMDB_W342}${previewPoster}`} alt="" className={cn('w-32 rounded-lg shadow-sm transition-opacity', fetchingPoster && 'opacity-50')} />
                  : <div className="w-32 h-48 bg-muted rounded-lg" />
                }
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Poster</p>
                  <Select value={imageLanguage} onValueChange={handleImageLanguageChange}>
                    <SelectTrigger size="sm" className="w-32">
                      <SelectValue>{LANGUAGES.find(l => l.value === imageLanguage)?.label}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {LANGUAGES.map(l => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-base leading-tight">{selected.title}</h3>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-sm text-muted-foreground">{selected.year ?? '-'}</span>
                  {selected.rating != null && (
                    <Badge variant="secondary"><Star className="fill-current" />{selected.rating.toFixed(1)}</Badge>
                  )}
                </div>
                {selected.overview && (
                  <p className="text-sm text-muted-foreground mt-3 leading-relaxed">{selected.overview}</p>
                )}
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Select a result from the left.
            </p>
          )}
          </div>
        </ScrollArea>
      </div>

      <DialogFooter className="mx-0 mb-0 shrink-0 flex-col gap-2 rounded-none px-5 py-3 sm:flex-col">
        {job.active && <ScrapeProgressBar progress={job.progress} />}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleConfirm} disabled={!selected || busy}>
            {busy && <Loader2 className="animate-spin" />}
            {submitting ? 'Confirming…' : job.active ? 'In progress' : 'Confirm'}
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}
