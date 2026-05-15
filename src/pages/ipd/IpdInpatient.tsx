// =============================================================================
// IPD: งานผู้ป่วยใน (Full Integrated Version)
// =============================================================================

import { useCallback, useMemo, useState, useEffect, Component, useRef } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertCircle,
  CalendarDays,
  Clock,
  RefreshCw,
  UserRound,
  Stethoscope,
  BedDouble,
  Send,
  ClipboardCheck,
  Activity,
  FileText,
  Info
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, 
  ResponsiveContainer, Tooltip, XAxis, YAxis, ComposedChart, Line,
} from 'recharts'
import { useBmsSessionContext } from '@/contexts/BmsSessionContext'
import { usePersistentDateRange } from '@/hooks/usePersistentDateRange'
import { useQuery } from '@/hooks/useQuery'
import { ChartExportMenu } from '@/components/dashboard/ChartExportMenu'
import { RetryError } from '@/components/dashboard/RetryError'
import { useTheme } from '@/contexts/ThemeContext'
import { DateRangePicker } from '@/components/dashboard/DateRangePicker'
import { EmptyState } from '@/components/dashboard/EmptyState'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// Import IPD Services
import { 
  getIpdKpiSummary, 
  getIpdBreakdown, 
  getIpdRankings, 
  getIpdWardRanking,
  getIpdPriceGroupBreakdown,
  getIpdAdmitTypeBreakdown,
  getIpdDischargeTypeBreakdown,
  getIpdDischargeStatusBreakdown,
  getIpdDailyAdmitDischargeComparison,
  getIpdWardRatio,
  getIpdCensusByWard,
  getIpdChartSummary,
  getIpdTotalBedDays
} from '@/services/ipdService'

import { formatDate, formatDateTime } from '@/utils/dateUtils'
import { THAI_MONTHS_SHORT, ceYearToBe } from '@/utils/thaiCalendar'

// "2026-04-30" -> "30 เม.ย. 69"
function formatThaiShortBE(raw: unknown): string {
  const str = String(raw ?? '')
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return str
  const day = Number(m[3])
  const month = THAI_MONTHS_SHORT[Number(m[2]) - 1]
  const beShort = String(ceYearToBe(Number(m[1])) % 100).padStart(2, '0')
  return `${day} ${month} ${beShort}`
}

const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16']
const PRIMARY_BAR_COLOR = '#3b82f6'

type DiagnosisMode = 'principal' | 'all'

function truncateText(value: any, max = 28) {
  const str = String(value || '')
  if (str.length <= max) return str
  return `${str.slice(0, max)}...`
}

// --- PDPA Masking Rule ---
function maskPersonName(prefix: string, firstName: string, lastName: string): string {
  const p = prefix ? prefix.trim() + ' ' : ''
  const f = firstName ? firstName.trim() : ''
  const l = lastName ? lastName.trim() : ''
  const full = (p + f + (f && l ? ' ' : '') + l).trim()
  if (!full) return 'ไม่ระบุ'
  if (full.length <= 4) return 'xxxx'
  return full.slice(0, -4) + 'xxxx'
}

const renderCardTitleWithTooltip = (title: React.ReactNode, description: React.ReactNode, className = 'text-base font-semibold', align: 'center' | 'right' = 'center') => (
  <CardTitle className={cn(className, 'flex items-center gap-2')}>
    <span>{title}</span>
    <span className="group relative inline-flex">
      <span className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary">
        <Info className="h-3 w-3" />
      </span>
      <span className={cn("pointer-events-none absolute top-full z-20 mt-2 w-72 rounded-md bg-popover p-2 text-xs font-normal text-muted-foreground opacity-0 shadow-md transition-opacity duration-75 group-hover:opacity-100", align === 'right' ? "right-0" : "left-1/2 -translate-x-1/2")}>
        {description}
      </span>
    </span>
  </CardTitle>
)

// --- Error Boundary Component ---
class LocalErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(_: Error) {
    return { hasError: true }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('IPD Dashboard Crash:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6">
          <Card className="border-destructive/50 bg-destructive/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                พบข้อผิดพลาดในการแสดงผลหน้าแดชบอร์ด
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-4">ระบบไม่สามารถแสดงข้อมูลบางส่วนได้ กรุณาลองรีเฟรชหน้าจอใหม่อีกครั้ง</p>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()} className="gap-2">
                <RefreshCw className="h-4 w-4" /> รีเฟรชหน้าจอ
              </Button>
            </CardContent>
          </Card>
        </div>
      )
    }
    return this.props.children
  }
}

// --- Render Functions (คงไว้ครบถ้วนตามที่คุณต้องการ) ---

const renderHorizontalBarCard = (
  title: string,
  rows: any[] | null,
  isLoading: boolean,
  isError: boolean,
  error: Error | null,
  emptyTitle: string,
  tableCountColor: string,
  containerRef: React.RefObject<HTMLDivElement | null>,
  tooltip?: React.ReactNode,
  tooltipAlign: 'center' | 'right' = 'center',
  onRetry?: () => void,
) => {
  const data = (rows ?? []).slice(0, 10)
  return (
    <Card ref={containerRef} className="card-shadow h-full flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        {tooltip ? renderCardTitleWithTooltip(title, tooltip, 'text-base', tooltipAlign) : <CardTitle className="text-base">{title}</CardTitle>}
        <ChartExportMenu containerRef={containerRef} data={rows ?? []} title={title} />
      </CardHeader>
      <CardContent className="flex-1 min-h-0 pt-0 px-4 pb-4">
        {isLoading ? (
          <div className="space-y-2 pt-4">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
          </div>
        ) : isError ? (
          <RetryError message={error?.message} onRetry={onRetry} />
        ) : data.length === 0 ? (
          <EmptyState title={emptyTitle} className="py-8" />
        ) : (
          <Table>
            <TableBody>
              {data.map((row, i) => (
                <TableRow key={i} className="hover:bg-muted/50">
                  <TableCell className="text-[11px] p-2 truncate max-w-[200px]">{i + 1}. {row.label}</TableCell>
                  <TableCell className={cn("text-[11px] p-2 text-right font-bold", tableCountColor || 'text-blue-600')}>
                    {Number(row.count).toLocaleString()}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

const renderVerticalBarCard = (
  title: string,
  rows: any[] | null,
  isLoading: boolean,
  isError: boolean,
  error: Error | null,
  emptyTitle: string,
  barColor: string,
  containerRef: React.RefObject<HTMLDivElement | null>,
  tooltip?: React.ReactNode,
  tooltipAlign: 'center' | 'right' = 'center',
  onRetry?: () => void,
) => {
  const data = (rows ?? []).slice(0, 10)
  return (
    <Card ref={containerRef} className="card-shadow h-full flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2 shrink-0">
        {tooltip ? renderCardTitleWithTooltip(title, tooltip, 'text-base', tooltipAlign) : <CardTitle className="text-base">{title}</CardTitle>}
        <ChartExportMenu containerRef={containerRef} data={rows ?? []} title={title} />
      </CardHeader>
      <CardContent className="pt-0 px-4 pb-4 flex-1 flex flex-col">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
          </div>
        ) : isError ? (
          <RetryError message={error?.message} onRetry={onRetry} />
        ) : data.length === 0 ? (
          <EmptyState title={emptyTitle} className="py-8" />
        ) : (
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={data} margin={{ top: 20, bottom: 30 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} interval={0} angle={-35} textAnchor="end" />
                <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={false} formatter={(value) => [Number(value).toLocaleString(), 'รายการ']} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} background={false}>
                  {data.map((_entry, index) => {
                    const minOpacity = 0.4;
                    const maxOpacity = 1.0;
                    const opacity = data.length > 1
                      ? maxOpacity - (index / (data.length - 1)) * (maxOpacity - minOpacity)
                      : maxOpacity;
                    return <Cell key={`cell-${index}`} fill={barColor || PRIMARY_BAR_COLOR} fillOpacity={opacity} />;
                  })}
                  <LabelList
                    dataKey="count"
                    position="top"
                    offset={10}
                    style={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                    formatter={(value: any) => Number(value).toLocaleString()}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const renderPieLegendCard = (
  title: string,
  rows: any[] | null,
  isLoading: boolean,
  isError: boolean,
  error: Error | null,
  emptyTitle: string,
  pieColors?: string[],
  containerRef?: React.RefObject<HTMLDivElement | null>,
  tooltip?: React.ReactNode,
  tooltipAlign: 'center' | 'right' = 'center',
  onRetry?: () => void,
) => {
  const data = Array.isArray(rows) ? rows.slice(0, 10) : []
  const total = data.reduce((sum, row) => sum + (Number(row.count) || 0), 0)
  return (
    <Card ref={containerRef} className="card-shadow h-full flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2 shrink-0">
        {tooltip ? renderCardTitleWithTooltip(title, tooltip, 'text-base', tooltipAlign) : <CardTitle className="text-base">{title}</CardTitle>}
        <ChartExportMenu containerRef={containerRef!} data={rows ?? []} title={title} />
      </CardHeader>
      <CardContent className="flex flex-1 flex-col pt-0 px-4 pb-4 gap-4 items-center">
        {isLoading ? (
          <Skeleton className="h-[200px] w-full" />
        ) : isError ? (
          <RetryError message={error?.message} onRetry={onRetry} />
        ) : data.length === 0 ? (
          <EmptyState title={emptyTitle} className="py-8" />
        ) : (
          <>
            <div className="w-full shrink-0" style={{ height: 180 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data} dataKey="count" nameKey="label" innerRadius="40%" outerRadius="80%" paddingAngle={2}>
                    {data.map((_, index) => <Cell key={`cell-${index}`} fill={(pieColors && pieColors.length > 0) ? pieColors[index % pieColors.length] : PIE_COLORS[index % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(value, name) => [`: ${Number(value).toLocaleString()}`, name]} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full flex-1 flex flex-col min-h-0">
              <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-2">
                {data.map((item, index) => (
                  <div key={index} className="flex items-center gap-2 text-xs">
                    <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: (pieColors && pieColors.length > 0) ? pieColors[index % pieColors.length] : PIE_COLORS[index % PIE_COLORS.length]} } />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <span className="shrink-0 font-bold text-muted-foreground">{item.count.toLocaleString()}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 text-xs text-muted-foreground border-t text-center mt-auto shrink-0">รวม {total.toLocaleString()} รายการ</div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

const renderRankedListCard = (
  title: string,
  rows: any[] | null,
  isLoading: boolean,
  isError: boolean,
  error: Error | null,
  emptyTitle: string,
  tableCountColor: string,
  containerRef: React.RefObject<HTMLDivElement | null>,
  tooltip?: React.ReactNode,
  tooltipAlign: 'center' | 'right' = 'center',
  onRetry?: () => void,
) => (
  <Card ref={containerRef} className="card-shadow h-full flex flex-col">
    <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
      {tooltip ? renderCardTitleWithTooltip(title, tooltip, 'text-base', tooltipAlign) : <CardTitle className="text-base">{title}</CardTitle>}
      <ChartExportMenu containerRef={containerRef} data={rows ?? []} title={title} />
    </CardHeader>
    <CardContent className="flex-1 min-h-0 pt-0 px-4 pb-4">
      {isLoading ? (
        <div className="space-y-2 pt-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
        </div>
      ) : isError ? (
        <RetryError message={error?.message} onRetry={onRetry} />
      ) : (rows?.length ?? 0) === 0 ? (
        <EmptyState title={emptyTitle} className="py-6" />
      ) : (
        <Table>
          <TableBody>
            {(rows ?? []).slice(0, 10).map((row, i) => (
              <TableRow key={i} className="hover:bg-muted/50">
                <TableCell className="text-[11px] p-2 truncate max-w-[200px]">{i + 1}. {row.label}</TableCell>
                <TableCell className={cn("text-[11px] p-2 text-right font-bold", tableCountColor || 'text-blue-600')}>
                  {Number(row.count).toLocaleString()}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </CardContent>
  </Card>
)

const renderWardRatioComposedCard = (
  title: string,
  rows: any[] | null,
  isLoading: boolean,
  isError: boolean,
  error: Error | null,
  emptyTitle: string,
  visibleSeries: { patient: boolean; doctor: boolean; ratio: boolean },
  onLegendClick: (key: 'patient' | 'doctor' | 'ratio') => void,
  patientColor: string,
  doctorColor: string,
  ratioColor: string,
  containerRef: React.RefObject<HTMLDivElement | null>,
  tooltip?: React.ReactNode,
  tooltipAlign: 'center' | 'right' = 'center',
  onRetry?: () => void,
) => {
  const data = Array.isArray(rows) ? rows.slice(0, 10) : []
  const legendItems = [
    { key: 'patient' as const, label: 'จำนวนผู้ป่วย', color: patientColor },
    { key: 'doctor' as const, label: 'จำนวนแพทย์', color: doctorColor },
    { key: 'ratio' as const, label: 'อัตราผู้ป่วย:แพทย์', color: ratioColor },
  ]

  return (
    <Card ref={containerRef} className="card-shadow h-full flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2 shrink-0">
        {tooltip ? renderCardTitleWithTooltip(title, tooltip, 'text-base', tooltipAlign) : <CardTitle className="text-base">{title}</CardTitle>}
        <ChartExportMenu containerRef={containerRef} data={rows ?? []} title={title} />
      </CardHeader>
      <CardContent className="pt-0 px-4 pb-4 flex-1 flex flex-col">
        {isLoading ? (
          <div className="space-y-2 pt-8">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
          </div>
        ) : isError ? (
          <RetryError message={error?.message} onRetry={onRetry} />
        ) : data.length === 0 ? (
          <EmptyState title={emptyTitle} className="py-8" />
        ) : (
          <div className="flex flex-1 gap-4 min-h-0">
            <div className="flex-1 min-h-0 py-2">
              <ResponsiveContainer width="100%" height={350}>
                <ComposedChart data={data} margin={{ top: 20, right: 20, bottom: 20, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} interval={0} angle={-25} textAnchor="end" />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} label={{ value: 'จำนวน (ราย)', angle: -90, position: 'insideLeft', fontSize: 10 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} label={{ value: 'อัตราส่วน', angle: 90, position: 'insideRight', fontSize: 10 }} />
                  <Tooltip 
                    cursor={{ fill: 'rgba(0,0,0,0.02)' }}
                    content={({ active, payload, label }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="bg-white dark:bg-slate-900 shadow-lg border border-slate-200 dark:border-slate-800 rounded-lg p-3 min-w-[180px]">
                            <p className="text-xs font-bold mb-2 border-b pb-1">{label}</p>
                            {payload.map((entry: any, i: number) => (
                              <div key={i} className="flex justify-between items-center gap-4">
                                <span className="text-[11px]" style={{ color: entry.color }}>{entry.name}:</span>
                                <span className="text-xs font-bold" style={{ color: entry.color }}>
                                  {entry.name.includes('อัตรา') ? Number(entry.value).toFixed(3) : Number(entry.value).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  {visibleSeries.patient && <Bar yAxisId="left" dataKey="patient_count" name="จำนวนผู้ป่วย" fill={patientColor} radius={[4, 4, 0, 0]} maxBarSize={30} />}
                  {visibleSeries.doctor && <Bar yAxisId="left" dataKey="doctor_count" name="จำนวนแพทย์" fill={doctorColor} radius={[4, 4, 0, 0]} maxBarSize={30} />}
                  {visibleSeries.ratio && <Line yAxisId="right" type="monotone" dataKey="ratio" name="อัตราผู้ป่วย:แพทย์" stroke={ratioColor} strokeWidth={3} dot={{ r: 4, fill: ratioColor }} activeDot={{ r: 6 }} />}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="w-32 shrink-0 pt-8 flex flex-col gap-2">
              {legendItems.map((item) => {
                const isVisible = visibleSeries[item.key]
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onLegendClick(item.key)}
                    className={cn(
                      'flex items-center gap-2 cursor-pointer px-2 py-1.5 rounded transition-all hover:bg-muted',
                      !isVisible && 'opacity-40',
                    )}
                  >
                    <div className="h-3 w-3 rounded-sm shrink-0" style={{ backgroundColor: isVisible ? item.color : 'hsl(var(--muted-foreground))' }} />
                    <span className="text-[11px] font-medium text-left leading-tight">{item.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const ComparisonTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white dark:bg-slate-900 shadow-lg border border-slate-200 dark:border-slate-800 rounded-lg p-3 min-w-[160px]">
        <p className="text-xs font-bold text-slate-500 mb-2 border-b pb-1">{label}</p>
        <div className="space-y-1">
          {payload.map((entry: any, index: number) => (
            <div key={index} className="flex justify-between items-center gap-3">
              <span className="text-xs font-semibold" style={{ color: entry.color }}>
                {entry.name}:
              </span>
              <span className="text-sm font-bold" style={{ color: entry.color }}>
                {Number(entry.value).toLocaleString()} ราย
              </span>
            </div>
          ))}
        </div>
      </div>
    )
  }
  return null
}

const renderComparisonBarChart = (
  title: string,
  rows: any[] | null,
  isLoading: boolean,
  isError: boolean,
  error: Error | null,
  emptyTitle: string,
  visibleSeries: { admit: boolean; discharge: boolean },
  onLegendClick: (key: 'admit' | 'discharge') => void,
  admitBarColor: string,
  dischargeBarColor: string,
  containerRef: React.RefObject<HTMLDivElement | null>,
  tooltip?: React.ReactNode,
  onRetry?: () => void,
) => {
  const data = (rows ?? [])
  const legendItems = [
    { key: 'admit' as const, label: 'Admit', color: admitBarColor },
    { key: 'discharge' as const, label: 'Discharge', color: dischargeBarColor },
  ]

  return (
    <Card ref={containerRef} className="card-shadow h-full flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2 shrink-0">
        {tooltip ? renderCardTitleWithTooltip(title, tooltip, 'text-base') : <CardTitle className="text-base">{title}</CardTitle>}
        <ChartExportMenu containerRef={containerRef} data={rows ?? []} title={title} />
      </CardHeader>
      <CardContent className="pt-0 px-4 pb-4 flex-1 flex flex-col">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
          </div>
        ) : isError ? (
          <RetryError message={error?.message} onRetry={onRetry} />
        ) : data.length === 0 ? (
          <EmptyState title={emptyTitle} className="py-8" />
        ) : (
          <div className="flex flex-1 gap-3 min-h-0">
            <div className="flex-1 min-h-0 py-2">
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={data}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={false} content={<ComparisonTooltip />} />
                  {visibleSeries.admit && <Bar dataKey="admit" fill={admitBarColor || '#f59e0b'} radius={[4, 4, 0, 0]} name="Admit" />}
                  {visibleSeries.discharge && <Bar dataKey="discharge" fill={dischargeBarColor || '#10b981'} radius={[4, 4, 0, 0]} name="Discharge" />}
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="w-28 shrink-0 pt-4 flex flex-col gap-2">
              {legendItems.map((item) => {
                const isVisible = visibleSeries[item.key]
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onLegendClick(item.key)}
                    className={cn(
                      'flex items-center gap-2 cursor-pointer px-2 py-1.5 rounded transition-opacity duration-200',
                      'hover:bg-gray-100 dark:hover:bg-gray-800',
                      !isVisible && 'opacity-50',
                    )}
                  >
                    <div
                      className="h-3 w-3 rounded-sm shrink-0"
                      style={{ backgroundColor: isVisible ? item.color : 'hsl(var(--muted-foreground))', opacity: isVisible ? 1 : 0.5 }}
                    />
                    <span className={cn('text-xs font-medium', !isVisible && 'text-muted-foreground')}>{item.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function IpdInpatient() {
  const { connectionConfig } = useBmsSessionContext()
  const { colorTheme } = useTheme()
  const [isRefreshing, setIsRefreshing] = useState(false)
  
  const doctorRef = useRef<HTMLDivElement>(null)
  const admitTypeRef = useRef<HTMLDivElement>(null)
  const wardRankRef = useRef<HTMLDivElement>(null)
  const priceGroupRef = useRef<HTMLDivElement>(null)
  const dchTypeRef = useRef<HTMLDivElement>(null)
  const dchStatusRef = useRef<HTMLDivElement>(null)
  const censusRef = useRef<HTMLDivElement>(null)
  const diagnosesRef = useRef<HTMLDivElement>(null)
  const wardRatioRef = useRef<HTMLDivElement>(null)
  const comparisonRef = useRef<HTMLDivElement>(null)

  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const isConnected = connectionConfig !== null
  const { startDate, endDate, setRange } = usePersistentDateRange('ipd-dashboard', 0)

  const [visibleComparison, setVisibleComparison] = useState({ admit: true, discharge: true })
  const [diagnosisMode, setDiagnosisMode] = useState<DiagnosisMode>('principal')
  const [visibleWardRatio, setVisibleWardRatio] = useState({ patient: true, doctor: true, ratio: true })

  const isBlueTheme = colorTheme === 'blue'

  // Theme-based colors for charts and KPIs
  const themedPieColors = useMemo(() => {
    if (isBlueTheme) {
      return ['#362FD9', '#537FE7', '#60A5FA', '#93C5FD', '#BFDBFE', '#DBEAFE']
    }
    return ['hsl(var(--chart-1))', 'hsl(var(--chart-2))', 'hsl(var(--chart-3))', 'hsl(var(--chart-4))', 'hsl(var(--chart-5))']
  }, [isBlueTheme])

  const themedKpiColors = useMemo(() => {
    if (isBlueTheme) {
      return {
        admit: { text: 'text-orange-500', bg: 'bg-orange-500/10', icon: 'text-orange-500' },
        discharge: { text: 'text-emerald-600', bg: 'bg-emerald-600/10', icon: 'text-emerald-600' },
        noDoctor: { text: 'text-purple-500', bg: 'bg-purple-500/10', icon: 'text-purple-500' },
        bedOccupancy: { text: 'text-blue-500', bg: 'bg-blue-500/10', icon: 'text-blue-500' },
        pttypeCheck: { text: 'text-blue-600', bg: 'bg-blue-600/10', icon: 'text-blue-600' },
        waitingSurgery: { text: 'text-rose-500', bg: 'bg-rose-500/10', icon: 'text-rose-500' },
        totalBeds: { text: 'text-indigo-500', bg: 'bg-indigo-500/10', icon: 'text-indigo-500' },
        realOccupied: { text: 'text-amber-600', bg: 'bg-amber-600/10', icon: 'text-amber-600' },
        occupancyRate: { text: 'text-teal-500', bg: 'bg-teal-500/10', icon: 'text-teal-500' },
        totalBedDays: { text: 'text-fuchsia-500', bg: 'bg-fuchsia-500/10', icon: 'text-fuchsia-500' },
      }
    }
    return {
      admit: { text: 'text-[hsl(var(--chart-3))]', bg: 'bg-[hsl(var(--chart-3))]/10', icon: 'text-[hsl(var(--chart-3))]' },
      discharge: { text: 'text-[hsl(var(--chart-2))]', bg: 'bg-[hsl(var(--chart-2))]/10', icon: 'text-[hsl(var(--chart-2))]' },
      noDoctor: { text: 'text-[hsl(var(--chart-5))]', bg: 'bg-[hsl(var(--chart-5))]/10', icon: 'text-[hsl(var(--chart-5))]' },
      bedOccupancy: { text: 'text-[hsl(var(--chart-1))]', bg: 'bg-[hsl(var(--chart-1))]/10', icon: 'text-[hsl(var(--chart-1))]' },
      pttypeCheck: { text: 'text-[hsl(var(--chart-6))]', bg: 'bg-[hsl(var(--chart-6))]/10', icon: 'text-[hsl(var(--chart-6))]' },
      waitingSurgery: { text: 'text-[hsl(var(--chart-4))]', bg: 'bg-[hsl(var(--chart-4))]/10', icon: 'text-[hsl(var(--chart-4))]' },
      totalBeds: { text: 'text-[hsl(var(--chart-5))]', bg: 'bg-[hsl(var(--chart-5))]/10', icon: 'text-[hsl(var(--chart-5))]' },
      realOccupied: { text: 'text-[hsl(var(--chart-3))]', bg: 'bg-[hsl(var(--chart-3))]/10', icon: 'text-[hsl(var(--chart-3))]' },
      occupancyRate: { text: 'text-[hsl(var(--chart-2))]', bg: 'bg-[hsl(var(--chart-2))]/10', icon: 'text-[hsl(var(--chart-2))]' },
      totalBedDays: { text: 'text-[hsl(var(--chart-4))]', bg: 'bg-[hsl(var(--chart-4))]/10', icon: 'text-[hsl(var(--chart-4))]' },
    }
  }, [isBlueTheme])

  const themedComparisonColors = useMemo(() => {
    if (isBlueTheme) {
      return { admit: '#f59e0b', discharge: '#10b981' }
    }
    return { admit: 'hsl(var(--chart-3))', discharge: 'hsl(var(--chart-2))' }
  }, [isBlueTheme])

  const primaryChartColor = isBlueTheme ? '#362FD9' : 'hsl(var(--primary))'
  const secondaryChartColor = isBlueTheme ? '#537FE7' : 'hsl(var(--accent))'

  const handleComparisonLegendClick = useCallback((key: 'admit' | 'discharge') => {
    setVisibleComparison((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }, [])

  const handleWardRatioLegendClick = useCallback((key: 'patient' | 'doctor' | 'ratio') => {
    setVisibleWardRatio((prev) => ({
      ...prev,
      [key]: !prev[key],
    }))
  }, [])

  // --- Data Fetching (ปรับให้รองรับโครงสร้าง .data จาก API) ---

  // 1. KPI
  const { data: kpiRaw, isError: isKpiError, error: kpiError, execute: executeKpi } = useQuery<any>({
    queryFn: useCallback(() => getIpdKpiSummary(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const kpi = useMemo(() => {
    const raw = kpiRaw?.data || kpiRaw;
    const firstRow = Array.isArray(raw) ? raw[0] : {};
    const metricErrors = firstRow && typeof firstRow._errors === 'object' && firstRow._errors !== null
      ? firstRow._errors as Record<string, string>
      : {};
    return { 
      admit_count: Number(firstRow?.admit_count ?? 0), 
      dch_count: Number(firstRow?.dch_count ?? 0), 
      current_admit_count: Number(firstRow?.current_admit_count ?? 0),
      no_doctor_count: Number(firstRow?.no_doctor_count ?? 0),
      pttype_check_count: Number(firstRow?.pttype_check_count ?? 0),
      waiting_surgery_count: Number(firstRow?.waiting_surgery_count ?? 0),
      total_real_beds: Number(firstRow?.total_real_beds ?? 0),
      real_occupied_beds: Number(firstRow?.real_occupied_beds ?? 0),
      errors: metricErrors,
    };
  }, [kpiRaw]);

  const getKpiMetricError = useCallback((metricKeys: string[]) => {
    for (const key of metricKeys) {
      const message = kpi.errors?.[key]
      if (message) return message
    }
    if (isKpiError) return kpiError?.message ?? 'โหลดข้อมูล KPI ผู้ป่วยในไม่สำเร็จ'
    return null
  }, [kpi.errors, isKpiError, kpiError])

  // 2. Doctor Rankings
  const { data: doctorRaw, isLoading: isDocLoading, isError: isDocError, execute: executeDoc } = useQuery<any>({
    queryFn: useCallback(() => getIpdRankings(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const doctorChartData = useMemo(() => {
    const rows = doctorRaw?.data || doctorRaw;
    return (Array.isArray(rows) ? rows : []).map((d: any) => {
      // หากข้อมูลถูกแยก field มาจาก Two-Step Query Pattern
      if (d.fn !== undefined || d.fname !== undefined || d.ln !== undefined || d.lname !== undefined) {
        const prefix = d.prefix || d.pname || ''
        const fn = d.fn || d.fname || ''
        const ln = d.ln || d.lname || ''
        return { label: maskPersonName(prefix, fn, ln), count: Number(d.patient_count || 0) }
      }
      
      // Fallback สำหรับกรณีที่ API ส่งกลับมาเป็น doctor_name อย่างเดียว
      let name = d.doctor_name || 'ไม่ระบุ'
      if (name !== 'ไม่ระบุ' && name.length > 4 && !name.endsWith('xxxx')) name = name.slice(0, -4) + 'xxxx'
      return { label: name, count: Number(d.patient_count || 0) }
    });
  }, [doctorRaw]);

  // 3. Ward Breakdown (fetched for refresh cycle only)
  const { execute: executeWard } = useQuery<any>({
    queryFn: useCallback(() => getIpdBreakdown(connectionConfig!, 'ward', startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })

  // 5. Ward Ranking List
  const { data: wardRankRaw, isLoading: isWardRankLoading, isError: isWardRankError, execute: executeWardRank } = useQuery<any>({
    queryFn: useCallback(() => getIpdWardRanking(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const wardRankList = useMemo(() => {
    const rows = wardRankRaw?.data || wardRankRaw;
    return (Array.isArray(rows) ? rows : []).map((w: any) => ({ label: w.ward_name || 'ไม่ระบุ', count: Number(w.patient_count || 0) }));
  }, [wardRankRaw]);

  // 6. Price Group Breakdown (สิทธิการรักษา)
  const { data: priceGroupRaw, isLoading: isPriceGroupLoading, isError: isPriceGroupError, execute: executePriceGroup } = useQuery<any>({
    queryFn: useCallback(() => getIpdPriceGroupBreakdown(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const priceGroupRows = useMemo(() => {
    const raw = priceGroupRaw?.data || priceGroupRaw;
    return Array.isArray(raw) ? raw : [];
  }, [priceGroupRaw]);

  // 7. Admit Type Breakdown
  const { data: admitTypeRaw, isLoading: isAdmitTypeLoading, isError: isAdmitTypeError, execute: executeAdmitType } = useQuery<any>({
    queryFn: useCallback(() => getIpdAdmitTypeBreakdown(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const admitTypeRows = useMemo(() => {
    const raw = admitTypeRaw?.data || admitTypeRaw;
    return Array.isArray(raw) ? raw : [];
  }, [admitTypeRaw]);

  // 8. Discharge Type Breakdown
  const { data: dchTypeRaw, isLoading: isDchTypeLoading, isError: isDchTypeError, execute: executeDchType } = useQuery<any>({
    queryFn: useCallback(() => getIpdDischargeTypeBreakdown(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const dchTypeRows = useMemo(() => {
    const raw = dchTypeRaw?.data || dchTypeRaw;
    return Array.isArray(raw) ? raw : [];
  }, [dchTypeRaw]);

  // 9. Discharge Status Breakdown
  const { data: dchStatusRaw, isLoading: isDchStatusLoading, isError: isDchStatusError, execute: executeDchStatus } = useQuery<any>({
    queryFn: useCallback(() => getIpdDischargeStatusBreakdown(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const dchStatusRows = useMemo(() => {
    const raw = dchStatusRaw?.data || dchStatusRaw;
    return Array.isArray(raw) ? raw : [];
  }, [dchStatusRaw]);

  // 10. Top Diagnoses
  const { data: diagnosesRaw, isLoading: isDiagnosesLoading, isError: isDiagnosesError, execute: executeDiagnoses } = useQuery<any>({
    queryFn: useCallback(() => getIpdBreakdown(connectionConfig!, diagnosisMode === 'principal' ? 'diagnosis_pdx' : 'diagnosis_all', startDate, endDate), [connectionConfig, diagnosisMode, startDate, endDate]),
    enabled: isConnected,
  })
  const diagnosesRows = useMemo(() => {
    const raw = diagnosesRaw?.data || diagnosesRaw;
    return Array.isArray(raw) ? raw : [];
  }, [diagnosesRaw]);

  // ปรับปรุง useEffect เพื่อป้องกัน Infinite Loop
  useEffect(() => {
    if (isConnected) {
      executeDiagnoses()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagnosisMode, isConnected])

  // 10. Daily Admit vs Discharge
  const { data: dailyComparisonRaw, isLoading: isDailyComparisonLoading, isError: isDailyComparisonError, execute: executeDailyComparison } = useQuery<any>({
    queryFn: useCallback(() => getIpdDailyAdmitDischargeComparison(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const dailyComparisonData = useMemo(() => {
    const raw = dailyComparisonRaw?.data || dailyComparisonRaw;
    const rows = Array.isArray(raw) ? raw : [];
    return rows.map((r: any) => ({ ...r, date: formatThaiShortBE(r?.date) }));
  }, [dailyComparisonRaw]);

  // 11. Ward Ratio Data
  const { data: wardRatioRaw, isLoading: isWardRatioLoading, isError: isWardRatioError, execute: executeWardRatio } = useQuery<any>({
    queryFn: useCallback(() => getIpdWardRatio(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const wardRatioData = useMemo(() => {
    const rows = wardRatioRaw?.data || wardRatioRaw;
    return (Array.isArray(rows) ? rows : []).map((r: any) => ({ label: r.label || 'ไม่ระบุ', patient_count: Number(r.patient_count || 0), doctor_count: Number(r.doctor_count || 0), ratio: Number(r.ratio || 0) }));
  }, [wardRatioRaw]);

  // 12. Census by Ward Data
  const { data: censusRaw, isLoading: isCensusLoading, isError: isCensusError, execute: executeCensus } = useQuery<any>({
    queryFn: useCallback(() => getIpdCensusByWard(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const censusByWardData = useMemo(() => {
    const raw = censusRaw?.data || censusRaw;
    return Array.isArray(raw) ? raw : [];
  }, [censusRaw]);

  // 13. Chart Summary Data
  const { data: chartSummaryRaw, isError: isChartSummaryError, error: chartSummaryError, execute: executeChartSummary } = useQuery<any>({
    queryFn: useCallback(() => getIpdChartSummary(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const chartSummary = useMemo(() => {
    const raw = chartSummaryRaw?.data || chartSummaryRaw;
    const firstRow = Array.isArray(raw) ? raw[0] : null;
    return firstRow || { 
      summarized_chart_count: 0,
      unsummarized_chart_count: 0,
    };
  }, [chartSummaryRaw]);

  // 14. Total Bed Days Data
  const { data: totalBedDaysRaw, isError: isTotalBedDaysError, error: totalBedDaysError, execute: executeTotalBedDays } = useQuery<any>({
    queryFn: useCallback(() => getIpdTotalBedDays(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const totalBedDays = useMemo(() => {
    const raw = totalBedDaysRaw?.data || totalBedDaysRaw;
    const firstRow = Array.isArray(raw) ? raw[0] : null;
    return firstRow?.cc ? Number(firstRow.cc) : 0;
  }, [totalBedDaysRaw]);

  const totalCharts = Number(chartSummary.summarized_chart_count ?? 0) + Number(chartSummary.unsummarized_chart_count ?? 0);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await Promise.all([
        executeKpi(),
        executeDoc(),
        executeWard(),
        executeWardRank(),
        executePriceGroup(),
        executeAdmitType(),
        executeDchType(),
        executeDchStatus(),
        executeDailyComparison(),
        executeDiagnoses(),
        executeWardRatio(),
        executeCensus(),
        executeChartSummary(),
        executeTotalBedDays()
      ])
      setLastUpdated(new Date())
    } finally {
      setIsRefreshing(false)
    }
  }, [isConnected, executeKpi, executeDoc, executeWard, executeWardRank, executePriceGroup, executeAdmitType, executeDchType, executeDchStatus, executeDailyComparison, executeDiagnoses, executeWardRatio, executeCensus, executeChartSummary, executeTotalBedDays])

  if (!isConnected) {
    return <EmptyState icon={<Send className="h-5 w-5" />} title="ยังไม่เชื่อมต่อ BMS Session" description="กรุณาเชื่อมต่อ Session ก่อนใช้งานแดชบอร์ด" />
  }

  return (
    <LocalErrorBoundary>
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-5">
          <div className="bg-primary/10 p-4 rounded-2xl shadow-md ring-1 ring-primary/20">
            <BedDouble className="h-10 w-10 text-primary" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-3xl font-bold tracking-tight">งานผู้ป่วยใน</h2>
            <p className="text-base text-muted-foreground">Inpatient Dashboard</p>
            <div className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(new Date())}</span>
              <span className="text-muted-foreground/40">|</span>
              <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> อัปเดตล่าสุด {formatDateTime(lastUpdated)}</span>
            </div>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing}>
          <RefreshCw className={cn('h-3.5 w-3.5 gap-1.5', isRefreshing && 'animate-spin')} /> รีเฟรช
        </Button>
      </div>

      <DateRangePicker startDate={startDate} endDate={endDate} onRangeChange={setRange} />

      {/* KPI Section */}
      {kpi.errors?.global && (
        <Card className="card-shadow">
          <CardContent className="py-4">
            <RetryError message={kpi.errors.global} onRetry={() => { void executeKpi() }} />
          </CardContent>
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.admit.bg, themedKpiColors.admit.icon)}>
                  <ArrowUpFromLine className="h-3.5 w-3.5" />
                </span>
                ผู้ป่วยรับใหม่
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนผู้ป่วยที่เข้ารับการรักษาในช่วงเวลาที่เลือก</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ใช้วันที่รับผู้ป่วยเข้าตึก (Admit Date) อยู่ในช่วงเวลาที่เลือก</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['admit_count']) ? (
              <RetryError message={getKpiMetricError(['admit_count']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.admit.text)}>{kpi.admit_count?.toLocaleString() ?? 0}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.discharge.bg, themedKpiColors.discharge.icon)}>
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                </span>
                ผู้ป่วยจำหน่าย
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนผู้ป่วยที่ปลดปล่อยออกจากโรงพยาบาล</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ใช้วันที่จำหน่ายผู้ป่วย (Discharge Date) อยู่ในช่วงเวลาที่เลือก</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['dch_count']) ? (
              <RetryError message={getKpiMetricError(['dch_count']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.discharge.text)}>{kpi.dch_count?.toLocaleString() ?? 0}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.noDoctor.bg, themedKpiColors.noDoctor.icon)}>
                  <Stethoscope className="h-3.5 w-3.5" />
                </span>
                ไม่มีแพทย์เจ้าของไข้
              </span>,
              <div className="flex flex-col gap-1">
                <span>ผู้ป่วยที่ยังไม่มีแพทย์เจ้าของไข้กำหนด ณ ปัจจุบัน</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ผู้ป่วยที่ยังไม่จำหน่าย และยังไม่ยืนยันการจำหน่าย และไม่มีแพทย์เจ้าของไข้ ที่รับแอดมิตตามวันที่เลือก</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['no_doctor_count']) ? (
              <RetryError message={getKpiMetricError(['no_doctor_count']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.noDoctor.text)}>{kpi.no_doctor_count?.toLocaleString() ?? 0}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-500/10 text-blue-500">
                  <UserRound className="h-3.5 w-3.5" />
                </span>
                ผู้ป่วยปัจจุบัน
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนผู้ป่วยในที่กำลังรักษาตัวอยู่ทั้งหมด ณ ปัจจุบัน</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ผู้ป่วยที่ยังไม่จำหน่าย (dchdate IS NULL) และยังไม่ยืนยันการจำหน่าย (ipt.confirm_discharge = 'N') โดยไม่จำกัดวันที่รับเข้า</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['current_admit_count']) ? (
              <RetryError message={getKpiMetricError(['current_admit_count']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.bedOccupancy.text)}>
                {kpi.current_admit_count?.toLocaleString() ?? 0}
              </p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.pttypeCheck.bg, themedKpiColors.pttypeCheck.icon)}>
                  <ClipboardCheck className="h-3.5 w-3.5" />
                </span>
                ตรวจสอบสิทธิแล้ว
              </span>,
              <div className="flex flex-col gap-1">
                <span>ตรวจสอบสิทธิแล้ว ณ ปัจจุบัน</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ผู้ป่วยที่กำลังแอดมิท (dchdate IS NULL) ผ่านการตรวจสอบสิทธิแล้ว และใช้วันที่รับแอดมิต (regdate) อยู่ในช่วงเวลาที่เลือก</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['pttype_check_count']) ? (
              <RetryError message={getKpiMetricError(['pttype_check_count']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.pttypeCheck.text)}>{kpi.pttype_check_count?.toLocaleString() ?? 0}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.waitingSurgery.bg, themedKpiColors.waitingSurgery.icon)}>
                  <Activity className="h-3.5 w-3.5" />
                </span>
                รอผ่าตัด
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนผู้ป่วยที่กำลังแอดมิทและรอผ่าตัด ณ ปัจจุบัน</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ผู้ป่วยที่กำลังแอดมิท (dchdate IS NULL) และสถานะรอผ่าตัด ไม่จำกัดช่วงวันที่รับเข้า</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['waiting_surgery_count']) ? (
              <RetryError message={getKpiMetricError(['waiting_surgery_count']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.waitingSurgery.text)}>{kpi.waiting_surgery_count?.toLocaleString() ?? 0}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.totalBeds.bg, themedKpiColors.totalBeds.icon)}>
                  <BedDouble className="h-3.5 w-3.5" />
                </span>
                เตียงจริงทั้งหมด
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนเตียงจริง (Real Bed) จากวอร์ดที่เปิดใช้งาน</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ดึงจากข้อมูล Master Data เตียงทั้งหมด (ไม่ขึ้นกับช่วงวันที่เลือก)</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['total_real_beds']) ? (
              <RetryError message={getKpiMetricError(['total_real_beds']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.totalBeds.text)}>{Number(kpi.total_real_beds ?? 0).toLocaleString()}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.realOccupied.bg, themedKpiColors.realOccupied.icon)}>
                  <Activity className="h-3.5 w-3.5" />
                </span>
                เตียงที่ใช้จริง
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนการใช้เตียงจริงอ้างอิงจาก iptadm วันนี้</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ยอดการใช้เตียงแบบ Real-time ณ ปัจจุบัน (ไม่ขึ้นกับช่วงวันที่เลือก)</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['real_occupied_beds']) ? (
              <RetryError message={getKpiMetricError(['real_occupied_beds']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.realOccupied.text)}>{Number(kpi.real_occupied_beds ?? 0).toLocaleString()}</p>
            )}
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.occupancyRate.bg, themedKpiColors.occupancyRate.icon)}>
                  <BedDouble className="h-3.5 w-3.5" />
                </span>
                ร้อยละการครองเตียง (จากเตียงจริง)
              </span>,
              <div className="flex flex-col gap-1">
                <span>คำนวณจาก (เตียงใช้จริง / เตียงจริงทั้งหมด) * 100</span>
                <span className="text-muted-foreground/70">เงื่อนไข: คำนวณจากยอดเตียงใช้จริง ณ ปัจจุบัน เทียบกับเตียงจริงทั้งหมด</span>
              </div>,
              'text-sm font-medium text-muted-foreground'
            )}
            {getKpiMetricError(['total_real_beds', 'real_occupied_beds']) ? (
              <RetryError message={getKpiMetricError(['total_real_beds', 'real_occupied_beds']) ?? 'โหลดข้อมูลไม่สำเร็จ'} onRetry={() => { void executeKpi() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.occupancyRate.text)}>
                {kpi.total_real_beds > 0 ? `${((kpi.real_occupied_beds / kpi.total_real_beds) * 100).toFixed(1)}%` : '0.0%'}
              </p>
            )}
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className={cn("inline-flex h-6 w-6 items-center justify-center rounded-full", themedKpiColors.totalBedDays.bg, themedKpiColors.totalBedDays.icon)}>
                  <CalendarDays className="h-3.5 w-3.5" />
                </span>
                จำนวนวันนอนรวม
              </span>,
              <div className="flex flex-col gap-1">
                <span>จำนวนวันนอนของผู้ป่วยในทั้งหมด</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ผู้ป่วยจำหน่ายในช่วงเวลาที่เลือก (นับจาก ward_admit_snapshot)</span>
              </div>,
      'text-sm font-medium text-muted-foreground',
      'right'
            )}
            {isTotalBedDaysError ? (
              <RetryError message={totalBedDaysError?.message} onRetry={() => { void executeTotalBedDays() }} />
            ) : (
              <p className={cn("text-3xl font-bold", themedKpiColors.totalBedDays.text)}>{totalBedDays.toLocaleString()}</p>
            )}
          </CardHeader>
        </Card>

        {/* Chart Summary Card */}
        <Card className="md:col-span-2 lg:col-span-2 xl:col-span-2">
          <CardHeader className="pb-2">
            {renderCardTitleWithTooltip(
              <span className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500/10 text-indigo-500">
                  <ClipboardCheck className="h-3.5 w-3.5" />
                </span>
                สถานะการสรุปชาร์ท (จากยอดจำหน่าย)
              </span>,
              <div className="flex flex-col gap-1">
                <span>แสดงสัดส่วนสรุปชาร์ทเทียบกับยังไม่สรุป</span>
                <span className="text-muted-foreground/70">เงื่อนไข: ใช้วันที่จำหน่ายผู้ป่วย (Discharge Date) อยู่ในช่วงเวลาที่เลือก โดยข้อมูลสรุปแล้ว จาก Status มากกว่าหรือเท่ากับ 3 และยังไม่สรุปจาก Status = 1</span>
              </div>,
      'text-sm font-medium text-muted-foreground',
      'right'
            )}
          </CardHeader>
          <CardContent className="pt-0">
            {isChartSummaryError ? (
              <RetryError message={chartSummaryError?.message} onRetry={() => { void executeChartSummary() }} />
            ) : (
              <div className="mt-1 grid grid-cols-2 gap-4 divide-x divide-border">
                <div className="flex flex-col justify-center pr-2">
                  <span className="text-xs text-muted-foreground mb-1">สรุปชาร์ทแล้ว</span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-emerald-600">{Number(chartSummary.summarized_chart_count ?? 0).toLocaleString()}</span>
                    <span className="text-sm font-medium text-emerald-600/80">
                      ({totalCharts > 0 ? ((Number(chartSummary.summarized_chart_count ?? 0) / totalCharts) * 100).toFixed(1) : '0.0'}%)
                    </span>
                  </div>
                </div>
                <div className="flex flex-col justify-center pl-4">
                  <span className="text-xs text-muted-foreground mb-1">ยังไม่สรุปชาร์ท</span>
                  <div className="flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-rose-500">{Number(chartSummary.unsummarized_chart_count ?? 0).toLocaleString()}</span>
                    <span className="text-sm font-medium text-rose-500/80">
                      ({totalCharts > 0 ? ((Number(chartSummary.unsummarized_chart_count ?? 0) / totalCharts) * 100).toFixed(1) : '0.0'}%)
                    </span>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Section */}
         <div className="grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-4">
        {renderHorizontalBarCard('อันดับแพทย์เจ้าของไข้', doctorChartData, isDocLoading, isDocError, null, 'ไม่มีข้อมูล', themedKpiColors.bedOccupancy.text, doctorRef, 'แสดงจำนวนผู้ป่วยรับใหม่แยกตามรายชื่อแพทย์เจ้าของไข้', 'center', () => { void executeDoc() })}
        {renderPieLegendCard('จำนวนผู้ป่วยแยกตามประเภท', admitTypeRows, isAdmitTypeLoading, isAdmitTypeError, null, 'ไม่มีข้อมูล', themedPieColors, admitTypeRef, 'สัดส่วนและจำนวนผู้ป่วยแยกตามประเภทการรับเข้า (Admit Type) เงื่อนไข: กรองจากวันที่รับแอดมิต (regdate) ในช่วงเวลาที่เลือก และยังไม่ได้ลงข้อมูลวันที่จำหน่าย', 'center', () => { void executeAdmitType() })}
        {renderRankedListCard('อันดับตึกที่มีผู้ป่วยสูงสุด', wardRankList, isWardRankLoading, isWardRankError, null, 'ไม่มีข้อมูล', themedKpiColors.bedOccupancy.text, wardRankRef, 'เรียงลำดับตึก/วอร์ดที่มีจำนวนผู้ป่วยเข้าพักรักษาตัวมากที่สุด', 'center', () => { void executeWardRank() })}
      {renderPieLegendCard('ผู้ป่วยแยกตามกลุ่มสิทธิการรักษา', priceGroupRows, isPriceGroupLoading, isPriceGroupError, null, 'ไม่มีข้อมูล', themedPieColors, priceGroupRef, 'สัดส่วนและจำนวนผู้ป่วยแยกตามกลุ่มสิทธิการรักษาหลัก (Price Group)', 'right', () => { void executePriceGroup() })}
      </div>

      {/* Additional Charts Section */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-4">
        <div className="md:col-span-1 xl:col-span-1">
          {renderVerticalBarCard('การจำหน่ายแยกตามประเภท', dchTypeRows, isDchTypeLoading, isDchTypeError, null, 'ไม่มีข้อมูล', primaryChartColor, dchTypeRef, 'เงื่อนไข: นับจากจำนวนผู้ป่วยที่จำหน่าย (Discharge) ออกจากโรงพยาบาลในช่วงเวลาที่เลือก', 'center', () => { void executeDchType() })}
        </div>
        <div className="md:col-span-1 xl:col-span-1">
          {renderVerticalBarCard('การจำหน่ายแยกตามสถานะภาพ', dchStatusRows, isDchStatusLoading, isDchStatusError, null, 'ไม่มีข้อมูล', primaryChartColor, dchStatusRef, 'เงื่อนไข: นับจากจำนวนผู้ป่วยที่จำหน่าย (Discharge) ออกจากโรงพยาบาลในช่วงเวลาที่เลือก', 'center', () => { void executeDchStatus() })}
        </div>
        <div className="md:col-span-2 xl:col-span-2">
        {renderVerticalBarCard('อันดับตึกตามจำนวนผู้ป่วยที่เข้าพัก', censusByWardData, isCensusLoading, isCensusError, null, 'ไม่มีข้อมูล', primaryChartColor, censusRef, 'เงื่อนไข: นับรวมผู้ป่วยที่กำลังแอดมิท และผู้ป่วยที่เคยย้ายเข้าตึกคาบเกี่ยวกับช่วงเวลาที่เลือก (นับ 1 คนต่อ 1 ตึก)', 'right', () => { void executeCensus() })}
        </div>
      </div>

      {/* Disease and Ward Ratio Section */}
      <div className="grid gap-4 grid-cols-1 xl:grid-cols-12">
        <Card ref={diagnosesRef} className="xl:col-span-5 card-shadow h-full flex flex-col">
          <CardHeader className="flex flex-row items-start justify-between space-y-0">
            <div>
              {renderCardTitleWithTooltip(
                <span className="flex items-center gap-2"><FileText className="h-4 w-4" />10 อันดับโรคที่พบบ่อย (IPD)</span>,
                <>อ้างอิงจากตาราง iptdiag เรียงตามจำนวนผู้ป่วยสูงสุด ({diagnosisMode === 'principal' ? 'เฉพาะ Principal Diagnosis' : 'รวมทุกประเภทการวินิจฉัย'})</>,
              )}
            </div>
            <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-md border bg-muted/30 p-1">
              <div className="flex items-center gap-1 rounded-md border bg-background/60 p-0.5">
                <button
                  type="button"
                  className={cn("rounded px-2 py-1 text-[10px] font-medium transition-colors", diagnosisMode === 'principal' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
                  onClick={() => setDiagnosisMode('principal')}
                >
                  PDx
                </button>
                <button
                  type="button"
                  className={cn("rounded px-2 py-1 text-[10px] font-medium transition-colors", diagnosisMode === 'all' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
                  onClick={() => setDiagnosisMode('all')}
                >
                  ทุกประเภท
                </button>
              </div>
            </div>
            <ChartExportMenu containerRef={diagnosesRef} data={diagnosesRows} title="10 อันดับโรคที่พบบ่อย (IPD)" />
            </div>
          </CardHeader>
          <CardContent className="flex-1 min-h-0 pt-0 px-4 pb-4">
            {isDiagnosesLoading ? (
              <div className="space-y-2 pt-4">
                {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />)}
              </div>
            ) : isDiagnosesError ? (
              <RetryError onRetry={() => { void executeDiagnoses() }} />
            ) : diagnosesRows.length === 0 ? (
              <EmptyState title="ไม่พบข้อมูลโรค" className="py-8" />
            ) : (
              <div className="h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={diagnosesRows.slice(0, 10)} layout="vertical" margin={{ left: 5, right: 50, top: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} vertical={true} />
                    <XAxis type="number" hide />
                    <YAxis 
                      dataKey="label" 
                      type="category" 
                      tick={{ fontSize: 10 }} 
                      width={160} 
                      axisLine={false} 
                      tickLine={false} 
                      tickFormatter={(value) => truncateText(value, 22)}
                    />
                    <Tooltip cursor={false} formatter={(value) => [Number(value).toLocaleString(), 'ราย']} />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {diagnosesRows.slice(0, 10).map((_entry, index, arr) => {
                      if (isBlueTheme) {
                        // ธีมสีน้ำเงิน: ไล่สีจากน้ำเงินเข้ม ไปฟ้าอ่อน (Blue to Cyan)
                        const blueCyanColors = [
                          '#1e3a8a', '#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa',
                          '#0ea5e9', '#38bdf8', '#06b6d4', '#22d3ee', '#67e8f9'
                        ];
                        return <Cell key={`cell-${index}`} fill={blueCyanColors[index % blueCyanColors.length]} fillOpacity={1} />;
                      }
                      
                      // ธีมอื่นๆ: ใช้สีหลัก (Primary) และไล่ระดับความโปร่งใส (Opacity) ลงมาเรื่อยๆ
                      const minOpacity = 0.4;
                      const maxOpacity = 1.0;
                      const opacity = arr.length > 1
                        ? maxOpacity - (index / (arr.length - 1)) * (maxOpacity - minOpacity)
                        : maxOpacity;
                      return <Cell key={`cell-${index}`} fill={primaryChartColor} fillOpacity={opacity} />;
                    })}
                      <LabelList dataKey="count" position="right" offset={10} style={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))', fontWeight: 500 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
        <div className="xl:col-span-7">
        {renderWardRatioComposedCard(
          'อันดับตึกแยกตามอัตราผู้ป่วยต่อแพทย์',
          wardRatioData,
          isWardRatioLoading,
          isWardRatioError,
          null,
          'ไม่มีข้อมูล',
          visibleWardRatio,
          handleWardRatioLegendClick,
          primaryChartColor,
          secondaryChartColor,
          '#f59e0b',
          wardRatioRef,
        'แสดงอัตราส่วนจำนวนผู้ป่วยที่ต้องดูแลต่อแพทย์ 1 คนในแต่ละตึก (คำนวณจากจำนวนผู้ป่วยทั้งหมดในตึกหารด้วยจำนวนแพทย์เจ้าของไข้)',
        'right',
        () => { void executeWardRatio() }
        )}
        </div>
      </div>

      {/* Comparison Section */}
      <div className="grid gap-4 grid-cols-1">
        {renderComparisonBarChart(
          'จำนวน Admit เทียบจำนวนจำหน่าย',
          dailyComparisonData,
          isDailyComparisonLoading,
          isDailyComparisonError,
          null,
          'ไม่มีข้อมูล',
          visibleComparison,
          handleComparisonLegendClick,
          themedComparisonColors.admit,
          themedComparisonColors.discharge,
          comparisonRef,
          'เปรียบเทียบยอดผู้ป่วยรับใหม่ (Admit) และจำหน่ายออก (Discharge) ในแต่ละวันในช่วงเวลาที่เลือก',
          () => { void executeDailyComparison() }
        )}
      </div>
    </div>
    </LocalErrorBoundary>
  )
}