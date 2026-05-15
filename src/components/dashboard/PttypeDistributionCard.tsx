// =============================================================================
// BMS Session KPI Dashboard - Pttype Price Group Distribution Card
// Horizontal bar chart: สัดส่วนผู้มารับบริการวันนี้ แยกตามกลุ่มสิทธิ์
// =============================================================================

import { useRef, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { PttypeGroupItem } from '@/services/kpiService'
import { ChartExportMenu } from '@/components/dashboard/ChartExportMenu'
import { InfoTooltip } from '@/components/dashboard/InfoTooltip'

const BAR_COLORS = [
  'bg-emerald-500',
  'bg-blue-500',
  'bg-orange-400',
  'bg-slate-400',
  'bg-violet-500',
  'bg-rose-400',
  'bg-cyan-500',
]

interface PttypeDistributionCardProps {
  data: PttypeGroupItem[] | null
  isLoading: boolean
  isError?: boolean
  error?: Error | null
  onRetry?: () => Promise<void>
  className?: string
  title?: string
  description?: string
  emptyText?: string
  tooltip?: ReactNode
  layout?: 'grid' | 'row'
}

export function PttypeDistributionCard({
  data,
  isLoading,
  isError,
  error,
  onRetry,
  className,
  title = 'ผู้ป่วย (OPD) มารับบริการในวันนี้',
  description = 'แยกตามกลุ่มสิทธิ์การรักษา',
  emptyText = 'ไม่มีข้อมูลการเข้ารับบริการ',
  tooltip,
  layout = 'grid',
}: PttypeDistributionCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null)
  const isRowLayout = layout === 'row'

  return (
    <Card ref={cardRef} className={cn('flex h-full flex-col', className)}>
      <CardHeader className={cn('flex flex-row items-start justify-between space-y-0', isRowLayout && 'pb-2') }>
        <div className={cn(isRowLayout && 'min-w-0 pr-2')}>
          <CardTitle className={cn('flex items-center gap-1', isRowLayout ? 'text-base' : 'text-lg')}>
            {title}
            {tooltip && <InfoTooltip description={tooltip} />}
          </CardTitle>
          {description && <CardDescription className={cn(isRowLayout && 'text-xs')}>{description}</CardDescription>}
        </div>
        {!isLoading && !isError && data && data.length > 0 && (
          <ChartExportMenu
            containerRef={cardRef}
            data={data}
            title={title}
            buttonClassName={cn(isRowLayout && 'px-2 py-1.5 text-xs gap-1.5')}
          />
        )}
      </CardHeader>
      <CardContent className={cn('flex-1 min-h-0', isRowLayout && 'pt-0') }>
        {isLoading ? (
          <div className={cn('space-y-2.5', isRowLayout && 'space-y-2')}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1">
                <Skeleton className={cn('h-3 w-44', isRowLayout && 'w-28')} />
                <Skeleton className={cn('h-2 w-full rounded-full', isRowLayout && 'h-4')} />
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className={cn('flex flex-col items-center justify-center gap-3 py-6', isRowLayout && 'py-4')}>
            <p className="text-xs text-destructive text-center">{error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}</p>
            {onRetry && (
              <Button
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="gap-2"
              >
                <RotateCw className="h-4 w-4" />
                ลองอีกครั้ง
              </Button>
            )}
          </div>
        ) : !data || data.length === 0 ? (
          <p className="text-xs text-muted-foreground">{emptyText}</p>
        ) : (
          <div className={cn('space-y-3', isRowLayout && 'max-h-[210px] overflow-y-auto pr-1 space-y-2.5')}>
            {data.map((item, index) => (
              <div
                key={item.groupName}
                className="flex items-center gap-2.5 cursor-help"
                title={`${item.groupName} | ${item.documentCount.toLocaleString()} ใบเสร็จ | ${(item.amount ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })} บาท`}
              >
                <span className={cn('shrink-0 truncate text-xs font-medium text-foreground', isRowLayout ? 'w-[96px] sm:w-[110px]' : 'w-[160px]')} title={item.groupName}>
                  {item.groupName}
                </span>
                <div className={cn('relative flex-1 overflow-hidden rounded-full bg-muted', isRowLayout ? 'h-4' : 'h-7')}>
                  <div
                    className={cn('h-full rounded-full transition-all duration-500', BAR_COLORS[index % BAR_COLORS.length])}
                    style={{ width: `${Math.max(item.percent, 2)}%` }}
                  />
                  <div className={cn('pointer-events-none absolute inset-0 flex items-center px-2.5', isRowLayout ? 'text-[9px] font-normal text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]' : 'text-[10px] font-medium leading-none text-white/95 mix-blend-difference')}>
                    <span className="truncate tabular-nums leading-none">
                      {item.documentCount.toLocaleString()} ใบเสร็จ | {item.amount !== undefined ? item.amount.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) : '0'} บาท
                    </span>
                  </div>
                </div>
                <span className={cn('shrink-0 text-right text-xs font-semibold tabular-nums text-foreground', isRowLayout ? 'w-10' : 'w-12')}>
                  {item.percent}%
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
