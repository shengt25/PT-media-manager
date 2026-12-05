import { useTheme } from 'next-themes'
import { Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const NEXT = { system: 'light', light: 'dark', dark: 'system' } as const
const LABEL = { system: 'System theme', light: 'Light theme', dark: 'Dark theme' } as const
const ICON = { system: Monitor, light: Sun, dark: Moon } as const

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const current = (theme ?? 'system') as keyof typeof NEXT
  const Icon = ICON[current] ?? Monitor

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={LABEL[current]}
            onClick={() => setTheme(NEXT[current] ?? 'system')}
          />
        }
      >
        <Icon />
      </TooltipTrigger>
      <TooltipContent side="bottom">{LABEL[current]}</TooltipContent>
    </Tooltip>
  )
}
