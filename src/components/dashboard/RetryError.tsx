// =============================================================================
// Shared per-card retry error UI
// =============================================================================

import { AlertCircle, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface RetryErrorProps {
  message?: string
  onRetry?: () => void
  compact?: boolean
  className?: string
}

export function RetryError({ message, onRetry, compact = false, className }: RetryErrorProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-2', compact ? 'py-1' : 'py-6', className)}>
      <p className={cn('flex items-center gap-1 text-center text-destructive', compact ? 'text-xs' : 'text-sm')}>
        <AlertCircle className={cn(compact ? 'h-3 w-3' : 'h-4 w-4')} /> {message ?? 'โหลดข้อมูลไม่สำเร็จ'}
      </p>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          className={cn('gap-1.5', compact && 'h-6 px-2 text-[10px]')}
          onClick={onRetry}
        >
          <RotateCcw className={cn(compact ? 'h-3 w-3' : 'h-3.5 w-3.5')} /> ลองอีกครั้ง
        </Button>
      )}
    </div>
  )
}
