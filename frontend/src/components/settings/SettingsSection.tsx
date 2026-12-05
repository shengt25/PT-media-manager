import type { ReactNode } from 'react'

/** One titled group on the Settings page, with an optional action at its top right */
export function SettingsSection({ title, description, action, children }: {
  title: string
  description: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="grid gap-3">
      <div className="flex items-end justify-between gap-4">
        <div className="grid gap-0.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
