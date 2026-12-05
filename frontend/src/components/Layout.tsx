import { Outlet } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

export function Layout() {
  return (
    <TooltipProvider>
      <main className="flex h-screen flex-col overflow-hidden">
        <Outlet />
      </main>
      <Toaster richColors />
    </TooltipProvider>
  )
}
