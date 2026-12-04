import { useRef, useState, type ReactNode } from 'react'

const STORAGE_KEY = 'ptmm.detailPanelWidth'
const DEFAULT_WIDTH = 384
const MIN_WIDTH = 320
const MAX_WIDTH = 960
// Space kept for the sidebar and the media list when the panel grows
const RESERVED_WIDTH = 160 + 360

function clampWidth(width: number) {
  const max = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, window.innerWidth - RESERVED_WIDTH))
  return Math.round(Math.min(max, Math.max(MIN_WIDTH, width)))
}

function loadWidth() {
  const saved = Number(localStorage.getItem(STORAGE_KEY))
  return Number.isFinite(saved) && saved > 0 ? clampWidth(saved) : DEFAULT_WIDTH
}

export function ResizablePanel({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState(loadWidth)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { startX: e.clientX, startWidth: width }
    setDragging(true)
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    // The handle sits on the panel's left edge: dragging left widens it
    setWidth(clampWidth(drag.current.startWidth + drag.current.startX - e.clientX))
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    drag.current = null
    setDragging(false)
    localStorage.setItem(STORAGE_KEY, String(width))
  }

  function handleDoubleClick() {
    setWidth(DEFAULT_WIDTH)
    localStorage.setItem(STORAGE_KEY, String(DEFAULT_WIDTH))
  }

  return (
    <div
      className="relative shrink-0 border-l w-(--panel-w) max-lg:h-72 max-lg:w-full max-lg:border-l-0 max-lg:border-t"
      style={{ '--panel-w': `${width}px` } as React.CSSProperties}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={width}
        title="Drag to resize · double-click to reset"
        className={`absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none transition-colors max-lg:hidden ${
          dragging ? 'bg-primary/30' : 'hover:bg-primary/20'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      />
      {children}
      {/* Keep the text cursor and selection out of the way while dragging */}
      {dragging && <div className="fixed inset-0 z-50 cursor-col-resize select-none" />}
    </div>
  )
}
