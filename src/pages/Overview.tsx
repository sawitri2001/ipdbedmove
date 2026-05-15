// =============================================================================
// BMS Session KPI Dashboard - Overview Page (Rich Command Center)
// =============================================================================

import { useState, useCallback, useMemo, useRef} from 'react'
import {
  RefreshCw,
  Clock,
  CalendarDays,
  BedDouble,
  Activity,
  HeartPulse,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  Tooltip,
} from 'recharts'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { KpiCardGrid } from '@/components/dashboard/KpiCardGrid'
import { ChartExportMenu } from '@/components/dashboard/ChartExportMenu'
import { InfoTooltip } from '@/components/dashboard/InfoTooltip'
import { RetryError } from '@/components/dashboard/RetryError'
import { InpatientWardChart } from '@/components/charts/InpatientWardChart'
import { PttypeDistributionCard } from '@/components/dashboard/PttypeDistributionCard'
import { useBmsSessionContext } from '@/contexts/BmsSessionContext'
import { useQuery } from '@/hooks/useQuery'
import {
  getWeeklyMiniTrend,
  getTodayVisitsByClinic,
  getThisMonthIPDDischarges,
  getIpdWardDistribution,
  getBedStats,
  getBedOccupancyStats,
  getAdjRwThisMonth,
} from '@/services/kpiService'
import { formatDate, formatDateTime } from '@/utils/dateUtils'
import { cn } from '@/lib/utils'


// (AutoCompactNumber removed)

export default function Overview() {
  const { session, connectionConfig, refreshSession } = useBmsSessionContext()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())
  const [clinicsPage, setClinicsPage] = useState(0)
  const weeklyTrendRef = useRef<HTMLDivElement>(null)

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await refreshSession()
      setLastUpdated(new Date())
    } finally {
      // Small delay so the user sees the spinner
      setTimeout(() => setIsRefreshing(false), 600)
    }
  }, [refreshSession])

  const today = formatDate(new Date())
  const isConnected = connectionConfig !== null && session !== null

  // ---------------------------------------------------------------------------
  // Data queries
  // ---------------------------------------------------------------------------

  const weeklyTrendFn = useCallback(
    () => getWeeklyMiniTrend(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: weeklyTrend,
    isLoading: isTrendLoading,
    isError: isTrendError,
    error: trendError,
    execute: retryTrend,
  } = useQuery<Awaited<ReturnType<typeof getWeeklyMiniTrend>>>({
    queryFn: weeklyTrendFn,
    enabled: isConnected,
  })

  const todayClinicsFn = useCallback(
    () => getTodayVisitsByClinic(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: todayClinics,
    isLoading: isClinicsLoading,
    isError: isClinicsError,
    error: clinicsError,
    execute: retryClinics,
  } = useQuery<Awaited<ReturnType<typeof getTodayVisitsByClinic>>>({
    queryFn: todayClinicsFn,
    enabled: isConnected,
  })

  const ipdWardFn = useCallback(
    () => getIpdWardDistribution(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: ipdWardDistribution,
    isLoading: isWardLoading,
    isError: isWardError,
    error: wardError,
    execute: retryWardData,
  } = useQuery<Awaited<ReturnType<typeof getIpdWardDistribution>>>({
    queryFn: ipdWardFn,
    enabled: isConnected,
  })


  const bedStatsFn = useCallback(
    () => getBedStats(connectionConfig!),
    [connectionConfig],
  )
  const {
    data: bedStats,
    isLoading: isBedStatsLoading,
    isError: isBedStatsError,
    error: bedStatsError,
    execute: retryBedStats,
  } = useQuery<Awaited<ReturnType<typeof getBedStats>>>({
    queryFn: bedStatsFn,
    enabled: isConnected,
  })

  const bedOccupancyFn = useCallback(
    () => getBedOccupancyStats(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: bedOccupancy,
    isLoading: isBedOccupancyLoading,
    isError: isBedOccupancyError,
    error: bedOccupancyError,
    execute: retryBedOccupancy,
  } = useQuery<Awaited<ReturnType<typeof getBedOccupancyStats>>>({
    queryFn: bedOccupancyFn,
    enabled: isConnected,
  })

  const adjRwFn = useCallback(
    () => getAdjRwThisMonth(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: adjRwData,
    isLoading: isAdjRwLoading,
    isError: isAdjRwError,
    error: adjRwError,
    execute: retryAdjRw,
  } = useQuery<Awaited<ReturnType<typeof getAdjRwThisMonth>>>({
    queryFn: adjRwFn,
    enabled: isConnected,
  })



  const ipdDischargesFn = useCallback(
    () => getThisMonthIPDDischarges(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: ipdDischarges,
    isLoading: isIPDDischargesLoading,
    isError: isIPDDischargesError,
    error: ipdDischargesError,
    execute: retryIpdDischargesData,
  } = useQuery<Awaited<ReturnType<typeof getThisMonthIPDDischarges>>>({
    queryFn: ipdDischargesFn,
    enabled: isConnected,
  })

  // ---------------------------------------------------------------------------
  // Derived values
  // ---------------------------------------------------------------------------
  const weeklyTotal = useMemo(
    () => weeklyTrend?.reduce((sum, d) => sum + d.visitCount, 0) ?? 0,
    [weeklyTrend],
  )


  // ...existing code...

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="flex flex-col gap-6">
      {/* ------------------------------------------------------------------- */}
      {/* 1. Welcome Banner                                                    */}
      {/* ------------------------------------------------------------------- */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            ภาพรวมแดชบอร์ด
          </h1>
          <div className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="h-3.5 w-3.5" />
              {today}
            </span>
            <span className="text-muted-foreground/40">|</span>
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              อัปเดตล่าสุด {formatDateTime(lastUpdated)}
            </span>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="mt-2 gap-1.5 sm:mt-0 text-blue dark:text-white dark:bg-orange-500/5 dark:border-orange-400/60 dark:hover:bg-orange-500/15 dark:hover:border-orange-300"
          onClick={handleRefresh}
          disabled={isRefreshing}
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')}
          />
          รีเฟรช
        </Button>
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* 2. KPI Card Grid                                                     */}
      {/* ------------------------------------------------------------------- */}
      <KpiCardGrid />

      {/* ------------------------------------------------------------------- */}
      {/* 3. Stats Row - Refer card + 5 mini stat cards                        */}
      {/* ------------------------------------------------------------------- */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">

        {/* จำนวนเตียงว่าง */}
        <Card className="p-3">
          <CardContent className="flex h-full flex-col justify-between p-0">
            <div className="flex items-center gap-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-cyan-100 text-cyan-600 dark:bg-cyan-500/10">
                <BedDouble className="h-4 w-4" />
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                เตียงว่างวันนี้
                <InfoTooltip description="จำนวนเตียงที่ไม่มีผู้ป่วยกำลังแอดมิทอยู่ (regdate ≤ วันนี้ AND (dchdate IS NULL OR dchdate ≥ วันนี้)) จากตาราง bedhead × ipt" />
              </p>
            </div>
            {isBedStatsLoading ? (
              <Skeleton className="h-8 w-full" />
            ) : isBedStatsError ? (
              <RetryError compact message={bedStatsError?.message} onRetry={retryBedStats} />
            ) : (
              <div className="mt-2 flex flex-col items-center gap-0.5">
                <p className="text-lg font-bold tabular-nums sm:text-xl lg:text-2xl">
                  {(bedStats?.availableBeds ?? 0).toLocaleString()}
                </p>
                <span className="text-xs text-muted-foreground">
                  เตียงในระบบ {(bedStats?.systemBeds ?? 0).toLocaleString()} เตียง
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* อัตราครองเตียงเดือนนี้ */}
        <Card className="p-3">
          <CardContent className="flex h-full flex-col justify-between p-0">
            <div className="flex items-center gap-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/10">
                <Activity className="h-4 w-4" />
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                ครองเตียงเดือนนี้
                <InfoTooltip description="อัตราการครองเตียง (Bed Occupancy Rate) เดือนนี้ = (วันนอนรวม × 100) ÷ (จำนวนวันในเดือน × จำนวนเตียงตามกรอบ) จาก ipt × bedhead" />
              </p>
            </div>
            {isBedOccupancyLoading ? (
              <Skeleton className="h-8 w-full" />
            ) : isBedOccupancyError ? (
              <RetryError compact message={bedOccupancyError?.message} onRetry={retryBedOccupancy} />
            ) : (
              <div className="mt-2 flex flex-col items-center gap-0.5">
                <p className="text-lg font-bold tabular-nums sm:text-xl lg:text-2xl">
                  {(bedOccupancy?.occupancyRate ?? 0).toFixed(1)}
                  <span className="text-base lg:text-lg">%</span>
                </p>
                <span className="text-xs text-muted-foreground text-center leading-relaxed" title={`(${(bedOccupancy?.admitDays ?? 0).toLocaleString()} วันนอน × 100) ÷ (${bedOccupancy?.daysInPeriod ?? 0} วัน × ${bedOccupancy?.totalBeds ?? 0} เตียง)`}>
                  {(bedOccupancy?.admitDays ?? 0).toLocaleString()} วันนอน{' '}
                  / {bedOccupancy?.daysInPeriod ?? 0} วัน{' '}
                  / {(bedOccupancy?.totalBeds ?? 0).toLocaleString()} เตียงตามกรอบ
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* AdjRW เดือนนี้ */}
        <Card className="p-3">
          <CardContent className="flex h-full flex-col p-0">
            <div className="flex items-center gap-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-100 text-rose-600 dark:bg-rose-500/10">
                <HeartPulse className="h-4 w-4" />
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                AdjRW เดือนนี้
                <InfoTooltip description="ผลรวม Adjusted Relative Weight (AdjRW) ของผู้ป่วย IPD ที่จำหน่ายในเดือนนี้ จาก an_stat (ค่า adjrw จาก DRG grouper)" />
              </p>
            </div>
            {isAdjRwLoading ? (
              <Skeleton className="h-8 w-full mt-2" />
            ) : isAdjRwError ? (
              <RetryError compact message={adjRwError?.message} onRetry={retryAdjRw} />
            ) : (
              <div className="flex flex-1 items-center justify-center">
                <p className="text-lg font-bold tabular-nums sm:text-xl lg:text-2xl">
                  {(adjRwData?.adjRwTotal ?? 0).toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 3 })}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* 4. OPD Donut + Weekly Trend + Top Doctors  (3 / 6 / 3)             */}
      {/* ------------------------------------------------------------------- */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">


        {/* Weekly Visit Trend (5/12) */}
        <Card ref={weeklyTrendRef} className="lg:col-span-5 flex flex-col">
          <CardHeader className="flex flex-row items-start justify-between space-y-0 shrink-0">
            <div>
              <CardTitle className="text-lg flex items-center gap-1">
                การเข้ารับบริการสัปดาห์นี้
                <InfoTooltip description="จำนวน Visit OPD รายวัน 7 วันที่ผ่านมา จากตาราง ovst กรอง vstdate ≥ (วันนี้ - 6 วัน)" />
              </CardTitle>
              <CardDescription>
                {isTrendLoading
                  ? 'กำลังโหลดข้อมูลแนวโน้ม...'
                  : `${weeklyTotal.toLocaleString()} จำนวนการเข้ารับบริการใน 7 วันที่ผ่านมา`}
              </CardDescription>
            </div>
            <ChartExportMenu
              containerRef={weeklyTrendRef}
              data={weeklyTrend ?? []}
              title="การเข้ารับบริการสัปดาห์นี้"
            />
          </CardHeader>
          <CardContent className="flex-1 flex flex-col min-h-0 pb-4">
            {isTrendLoading ? (
              <div className="flex flex-1 items-center justify-center">
                <Skeleton className="h-full w-full" />
              </div>
            ) : isTrendError ? (
              <div className="flex flex-1 items-center justify-center">
                <RetryError compact message={trendError?.message} onRetry={retryTrend} />
              </div>
            ) : weeklyTrend && weeklyTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weeklyTrend}>
                  <defs>
                    <linearGradient id="weeklyVisitGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--chart-1))" stopOpacity={0.7} />
                      <stop offset="95%" stopColor="hsl(var(--chart-1))" stopOpacity={0.05} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    tickFormatter={(val: string) => {
                      const parts = val.split('-')
                      if (parts.length === 3) {
                        const d = new Date(val)
                        return d.toLocaleDateString('th-TH', {
                          month: 'short',
                          day: 'numeric',
                        })
                      }
                      return val
                    }}
                    tick={{ fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={((value: unknown) => [Number(value).toLocaleString(), 'ครั้ง']) as never}
                    labelFormatter={((label: unknown) => `วันที่: ${String(label)}`) as never}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid hsl(var(--border))',
                      background: 'hsl(var(--card))',
                      fontSize: '12px',
                    }}
                    cursor={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="visitCount"
                    stroke="hsl(var(--chart-1))"
                    strokeWidth={2}
                    fill="url(#weeklyVisitGradient)"
                    dot={{ r: 3, fill: 'hsl(var(--chart-1))', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: 'hsl(var(--chart-1))' }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
                ไม่มีข้อมูลการเข้ารับบริการใน 7 วันที่ผ่านมา
              </div>
            )}
          </CardContent>
        </Card>

        {/* Today's OPD visits by clinic (3/12) */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-1">
              ผู้ป่วยมารับบริการวันนี้
              <InfoTooltip description="รายชื่อแพทย์และจำนวนผู้ป่วย OPD ที่มารับบริการ (มี ovst ส่งตรวจแล้ว) วันนี้ เรียงจากจำนวนผู้รับบริการมากที่สุด" />
            </CardTitle>
            <CardDescription>เรียงตามจำนวนผู้รับบริการ (ตามที่ส่งตรวจ)</CardDescription>
          </CardHeader>
          <CardContent>
            {isClinicsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-6 w-6 rounded-full" />
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="ml-auto h-4 w-12" />
                  </div>
                ))}
              </div>
            ) : isClinicsError ? (
              <RetryError compact message={clinicsError?.message} onRetry={retryClinics} />
            ) : todayClinics && todayClinics.length > 0 ? (
              <>
                <div className="space-y-3">
                  {todayClinics.slice(clinicsPage * 5, (clinicsPage + 1) * 5).map((clinic, index) => (
                    <div key={clinic.clinicName} className="flex items-center gap-3">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">
                        {clinicsPage * 5 + index + 1}
                      </div>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {clinic.clinicName}
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-muted-foreground">
                        {clinic.visitCount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
                {todayClinics.length > 5 && (
                  <div className="flex items-center justify-between pt-3 text-sm text-muted-foreground">
                    <span>หน้า {clinicsPage + 1} / {Math.ceil(todayClinics.length / 5)}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => setClinicsPage((p: number) => p - 1)}
                        disabled={clinicsPage === 0}
                        className="flex h-7 w-7 items-center justify-center rounded border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setClinicsPage((p: number) => p + 1)}
                        disabled={clinicsPage >= Math.ceil(todayClinics.length / 5) - 1}
                        className="flex h-7 w-7 items-center justify-center rounded border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                ไม่มีข้อมูลการรับบริการวันนี้
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* 6. Department Workload + Recent Visits                               */}
      {/* ------------------------------------------------------------------- */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* OPD Department Donut (4/12) */}


        {/* Middle: Inpatient Ward Distribution (1/4 width) */}
        <InpatientWardChart
          data={ipdWardDistribution ?? []}
          isLoading={isWardLoading}
          error={isWardError ? wardError : null}
          onRetry={retryWardData}
          className="lg:col-span-5"
        />

        {/* Right: IPD Discharges this month (3/12 width) */}
        <PttypeDistributionCard
          data={ipdDischarges ?? null}
          isLoading={isIPDDischargesLoading}
          isError={isIPDDischargesError}
          error={isIPDDischargesError ? ipdDischargesError : null}
          onRetry={retryIpdDischargesData}
          title="ผู้ป่วยใน ที่จำหน่ายในเดือนนี้"
          description="แยกตามกลุ่มสิทธิ์การรักษา"
          emptyText="ไม่มีข้อมูลผู้ป่วยในที่จำหน่ายในเดือนนี้"
          className="lg:col-span-3"
          tooltip="จำนวนผู้ป่วยใน (IPD) ที่จำหน่ายในเดือนนี้ แยกตามกลุ่มสิทธิ์การรักษา (pttype_price_group) จาก ipt × pttype × pttype_price_group กรอง dchdate ระหว่างวันที่ 1 ของเดือน ถึงวันนี้"
        />
      </div>

      {/* ...existing code... */}
    </div>
  )
}
