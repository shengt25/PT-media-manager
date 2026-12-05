import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { SectionLabel } from './SectionLabel'
import { ThemeToggle } from './ThemeToggle'

const links = [
  { to: '/library', label: 'Library' },
  { to: '/sources', label: 'Sources' },
  { to: '/settings', label: 'Settings' },
]

export function Sidebar() {
  return (
    <aside className="flex w-40 shrink-0 flex-col border-r bg-sidebar p-3 text-sidebar-foreground">
      <SectionLabel className="mb-4 px-2 text-sidebar-foreground/50">PT Media Manager</SectionLabel>
      <nav className="flex flex-col gap-0.5">
        {links.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'rounded-md px-2 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                isActive
                  ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                  : 'hover:bg-sidebar-accent/50'
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto">
        <ThemeToggle />
      </div>
    </aside>
  )
}
