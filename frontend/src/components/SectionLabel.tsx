import { cn } from '@/lib/utils'

/** Small uppercase heading for a group of rows or fields */
export function SectionLabel({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      className={cn('text-xs font-semibold tracking-wider text-muted-foreground uppercase', className)}
      {...props}
    />
  )
}
