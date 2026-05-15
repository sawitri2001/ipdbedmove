import { Info } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface InfoTooltipProps {
  description: ReactNode
  align?: 'center' | 'right' | 'left'
  iconClassName?: string
}

export function InfoTooltip({
  description,
  align = 'center',
  iconClassName,
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current) return
      if (!wrapperRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span
      ref={wrapperRef}
      className="group relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label="ดูคำอธิบาย"
        className="inline-flex h-4 w-4 cursor-pointer items-center justify-center bg-transparent p-0 text-muted-foreground transition-colors hover:text-primary focus:outline-none focus-visible:text-primary"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((prev) => !prev)
        }}
      >
        <Info className={cn('h-3 w-3', iconClassName)} />
      </button>
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute top-full z-30 mt-2 w-64 rounded-md bg-popover p-2 text-xs font-normal text-muted-foreground shadow-md transition-opacity duration-75',
          open ? 'opacity-100' : 'opacity-0',
          align === 'right' && 'right-0',
          align === 'left' && 'left-0',
          align === 'center' && 'left-1/2 -translate-x-1/2',
        )}
      >
        {description}
      </span>
    </span>
  )
}
