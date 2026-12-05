import type { ReactNode } from 'react'
import { Link, useMatch } from 'react-router-dom'
import { ChevronRight, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ThemeToggle } from './ThemeToggle'

function SettingsLink() {
  const active = useMatch('/settings') !== null
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Settings"
            aria-current={active ? 'page' : undefined}
            className={cn(active && 'bg-muted text-foreground')}
            nativeButton={false}
            render={<Link to="/settings" />}
          />
        }
      >
        <Settings />
      </TooltipTrigger>
      <TooltipContent side="bottom">Settings</TooltipContent>
    </Tooltip>
  )
}

/**
 * The app's top bar. A page renders it with its own title (left, after the
 * app name) and its actions (right, before the global theme and settings controls).
 */
export function AppHeader({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b px-4">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm">
        <Link
          to="/library"
          className="shrink-0 rounded-md font-semibold outline-none hover:text-foreground/80 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          PT Media Manager
        </Link>
        {title && (
          <>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            <h1 className="truncate font-medium text-muted-foreground">{title}</h1>
          </>
        )}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {children}
        {children && <Separator orientation="vertical" className="mx-1 my-1" />}
        <ThemeToggle />
        <SettingsLink />
      </div>
    </header>
  )
}
