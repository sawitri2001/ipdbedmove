import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface CardTitleWithTooltipProps {
  title: ReactNode
  description: ReactNode
  className?: string
  align?: 'center' | 'right'
}

export function CardTitleWithTooltip({
  title,
  description,
  className = 'text-base font-semibold',
  align = 'center',
}: CardTitleWithTooltipProps) {
  return (
    <CardTitle className={cn(className, 'flex items-center gap-2')}>
      <span>{title}</span>
      <span className="group relative inline-flex">
        <span className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary">
          <Info className="h-3 w-3" />
        </span>
        <span
          className={cn(
            'pointer-events-none absolute top-full z-20 mt-2 w-72 rounded-md bg-popover p-2 text-xs font-normal text-muted-foreground opacity-0 shadow-md transition-opacity duration-75 group-hover:opacity-100',
            align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2',
          )}
        >
          {description}
        </span>
      </span>
    </CardTitle>
  )
}
