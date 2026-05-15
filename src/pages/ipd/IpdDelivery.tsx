// =============================================================================
// IPD: ห้องคลอด
// =============================================================================

import { useCallback, useMemo, useState, Component, useRef } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Baby, CalendarDays, Clock, RefreshCw, AlertCircle, Info, Send, Activity, HeartPulse, AlertTriangle, Scale, UserRound, ShieldAlert, TrendingUp, RotateCcw, Users, Syringe, HeartHandshake } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, PieChart, Pie, Cell, LabelList, Legend, LineChart, Line } from 'recharts'
import { useBmsSessionContext } from '@/contexts/BmsSessionContext'
import { usePersistentDateRange } from '@/hooks/usePersistentDateRange'
import { useQuery } from '@/hooks/useQuery'
import { DateRangePicker } from '@/components/dashboard/DateRangePicker'
import { EmptyState } from '@/components/dashboard/EmptyState'
import { ChartExportMenu } from '@/components/dashboard/ChartExportMenu'
import { useTheme } from '@/contexts/ThemeContext'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'
import { formatDate, formatDateTime } from '@/utils/dateUtils'
import { cn } from '@/lib/utils'
import { getDeliveryMethods, getDeliveryKpis, getDeliveryDailyTrend, getDetailedBirthWeights, getApgarScores, getNewbornSexDistribution, getNewbornCare, getNewbornResuscitation, getInfantDischargeStatus, getMaternalAgeDistribution, getInfantDeliveryTypes } from '@/services/deliveryService'

// --- Error Boundary Component ---
class LocalErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean, errorMsg: string }> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false, errorMsg: '' }
  }
  static getDerivedStateFromError(error: Error) { return { hasError: true, errorMsg: error.message } }
  componentDidCatch(error: Error, errorInfo: ErrorInfo) { console.error('IPD Delivery Dashboard Crash:', error, errorInfo) }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6">
          <Card className="border-destructive/50 bg-destructive/5">
            <CardHeader><CardTitle className="flex items-center gap-2 text-destructive"><AlertCircle className="h-5 w-5" />พบข้อผิดพลาดในการแสดงผลหน้าแดชบอร์ด</CardTitle></CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-4">ระบบไม่สามารถประมวลผลข้อมูลหน้าแดชบอร์ดได้: {this.state.errorMsg}</p>
              <Button variant="outline" size="sm" onClick={() => window.location.reload()} className="gap-2"><RefreshCw className="h-4 w-4" /> รีเฟรชหน้าจอ</Button>
            </CardContent>
          </Card>
        </div>
      )
    }
    return this.props.children
  }
}

// --- Helper: Tooltip Info ---
const renderTooltipInfo = (description: ReactNode, align: 'center' | 'right' | 'left' = 'center') => (
  <span className="group relative inline-flex ml-1 align-middle">
    <span className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-primary">
      <Info className="h-3 w-3" />
    </span>
    <span className={cn(
      "pointer-events-none absolute top-full z-50 mt-1 w-56 rounded-md border bg-popover p-2 text-xs font-normal text-popover-foreground opacity-0 shadow-md transition-opacity duration-200 group-hover:opacity-100 text-left leading-relaxed",
      align === 'right' ? "right-0" : align === 'left' ? "left-0" : "left-1/2 -translate-x-1/2"
    )}>
      {description}
    </span>
  </span>
)

// --- Date Formatters for Charts ---
const formatAxisDate = (val: string | number) => {
  if (!val) return '';
  const str = String(val).split('T')[0];
  const parts = str.split('-');
  if (parts.length >= 3) return `${parts[2]}/${parts[1]}`;
  return str;
};

// --- Helper: เติมวันที่หายไปให้เป็น 0 (Frontend) ---
const fillMissingDates = <T extends { delivery_date: string }>(
  data: T[] | null | undefined,
  startDate: string | Date,
  endDate: string | Date,
  emptyTemplate: Omit<T, 'delivery_date'>
): T[] => {
  if (!startDate || !endDate) return data || [];
  const result: T[] = [];
  const current = new Date(startDate);
  const end = new Date(endDate);
  current.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  const dataMap = new Map((data || []).map(item => {
    const dStr = item.delivery_date ? item.delivery_date.split('T')[0] : '';
    return [dStr, item];
  }));

  let safetyCounter = 0;
  while (current <= end && safetyCounter < 1000) {
    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, '0');
    const day = String(current.getDate()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;

    if (dataMap.has(dateStr)) {
      result.push(dataMap.get(dateStr)!);
    } else {
      result.push({ delivery_date: dateStr, ...emptyTemplate } as T);
    }
    current.setDate(current.getDate() + 1);
    safetyCounter++;
  }
  return result;
};

// --- Helper: Card Title With Tooltip ---
const renderCardTitleWithTooltip = (title: ReactNode, description: ReactNode, className = 'text-base font-semibold', align: 'center' | 'right' = 'center') => (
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

function IpdDeliveryContent() {
  const { connectionConfig, session } = useBmsSessionContext()
  const { colorTheme } = useTheme()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date())

  // --- Theme Colors Setup ---
  const isBlueTheme = colorTheme === 'blue'
  const primaryChartColor = isBlueTheme ? '#362FD9' : 'hsl(var(--primary))'
  const secondaryChartColor = isBlueTheme ? '#537FE7' : 'hsl(var(--chart-2))'
  const tertiaryChartColor = isBlueTheme ? '#60A5FA' : 'hsl(var(--chart-4))'
  
  const themedPieColors = useMemo(() => {
    if (isBlueTheme) return ['#362FD9', '#537FE7', '#60A5FA', '#93C5FD', '#BFDBFE']
    return ['hsl(var(--chart-1))', 'hsl(var(--chart-2))', 'hsl(var(--chart-3))', 'hsl(var(--chart-4))', 'hsl(var(--chart-5))']
  }, [isBlueTheme])

  // --- Export Refs ---
  const dailyTrendRef = useRef<HTMLDivElement>(null)
  const detailedWeightRef = useRef<HTMLDivElement>(null)
  const maternalAgeRef = useRef<HTMLDivElement>(null)
  const apgarRef = useRef<HTMLDivElement>(null)
  const sexRef = useRef<HTMLDivElement>(null)
  const careRef = useRef<HTMLDivElement>(null)
  const resusRef = useRef<HTMLDivElement>(null)
  const dischargeRef = useRef<HTMLDivElement>(null)
  const infantDeliveryRef = useRef<HTMLDivElement>(null)

  const { startDate, endDate, setRange } = usePersistentDateRange('ipd-delivery', 0)
  const isConnected = connectionConfig !== null && session !== null
  const today = formatDate(new Date())

  // --- API Queries ---
  const { execute: executeMethods } = useQuery<any>({
    queryFn: useCallback(() => getDeliveryMethods(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })

  const { data: kpiDataRaw, isLoading: isKpiLoading, isError: isKpiError, error: kpiError, execute: executeKpis } = useQuery<any>({
    queryFn: useCallback(() => getDeliveryKpis(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const kpiData = useMemo(() => {
    const raw = kpiDataRaw?.data || kpiDataRaw;
    return Array.isArray(raw) ? (raw[0] || {}) : (raw || {});
  }, [kpiDataRaw])

  const { data: dailyTrendRaw, isLoading: isDailyTrendLoading, isError: isDailyTrendError, error: dailyTrendError, execute: executeDailyTrend } = useQuery<any>({
    queryFn: useCallback(() => {
      return getDeliveryDailyTrend(connectionConfig!, session!.databaseType, startDate, endDate)
    }, [connectionConfig, session, startDate, endDate]),
    enabled: isConnected,
  })
  const dailyTrendData = useMemo(() => {
    // 1. Raw Data Debugging: ดูข้อมูลดิบจาก API
    console.log('--- Debug: Daily Delivery Trend ---')
    console.log('1. Raw API Response:', dailyTrendRaw)

    // 2. Check Object Nesting: ค้นหา Array ข้อมูลที่อาจซ้อนกันหลายชั้น
    let raw: any[] = []
    if (Array.isArray(dailyTrendRaw)) {
      raw = dailyTrendRaw
    } else if (dailyTrendRaw && typeof dailyTrendRaw === 'object') {
      if (Array.isArray(dailyTrendRaw.data)) {
        raw = dailyTrendRaw.data
      } else if (Array.isArray(dailyTrendRaw.items)) {
        raw = dailyTrendRaw.items
      } else if (dailyTrendRaw.data && Array.isArray(dailyTrendRaw.data.items)) {
        raw = dailyTrendRaw.data.items
      }
    }
    console.log('2. Extracted Array Data:', raw)

    // 3. Data Mapping Validation & Date Alignment Check
    const mapped = raw.map((d: any) => {
      const rawDate = d.delivery_date || d.deliveryDate || d.date || d.vstdate || d.DATE || ''
      const formattedDate = typeof rawDate === 'string' ? rawDate.split('T')[0] : ''
      return {
        ...d,
        delivery_date: formattedDate,
        pregnancies: Number(d.pregnancies ?? d.pregnancy_count ?? d.mother_count ?? d.total_pregnancies ?? d.Pregnancies ?? d.PREGNANCIES ?? 0),
        newborns: Number(d.newborns ?? d.newborn_count ?? d.infant_count ?? d.total_births ?? d.Newborns ?? d.NEWBORNS ?? 0)
      }
    })
    console.log('3. Mapped Data (Before Fill):', mapped)

    const filledData = fillMissingDates(mapped, startDate, endDate, { pregnancies: 0, newborns: 0 })
    console.log('4. Formatted Chart Data (After Fill):', filledData)
    console.log('-----------------------------------')

    return filledData
  }, [dailyTrendRaw, startDate, endDate])

  const { data: detailedWeightRaw, isLoading: isDetailedWeightLoading, isError: isDetailedWeightError, error: detailedWeightError, execute: executeDetailedWeights } = useQuery<any>({
    queryFn: useCallback(() => getDetailedBirthWeights(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const detailedWeightData = useMemo(() => Array.isArray(detailedWeightRaw?.data) ? detailedWeightRaw.data : (Array.isArray(detailedWeightRaw) ? detailedWeightRaw : []), [detailedWeightRaw])

  const { data: apgarDataRaw, isLoading: isApgarLoading, isError: isApgarError, error: apgarError, execute: executeApgar } = useQuery<any>({
    queryFn: useCallback(() => getApgarScores(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const apgarData = useMemo(() => Array.isArray(apgarDataRaw?.data) ? apgarDataRaw.data : (Array.isArray(apgarDataRaw) ? apgarDataRaw : []), [apgarDataRaw])

  const { data: maternalAgeRaw, isLoading: isMaternalAgeLoading, isError: isMaternalAgeError, error: maternalAgeError, execute: executeMaternalAge } = useQuery<any>({
    queryFn: useCallback(() => getMaternalAgeDistribution(connectionConfig!, session!.databaseType, startDate, endDate), [connectionConfig, session, startDate, endDate]),
    enabled: isConnected,
  })
  const maternalAgeData = useMemo(() => Array.isArray(maternalAgeRaw?.data) ? maternalAgeRaw.data : (Array.isArray(maternalAgeRaw) ? maternalAgeRaw : []), [maternalAgeRaw])

  const { data: sexDataRaw, isLoading: isSexLoading, isError: isSexError, error: sexError, execute: executeSex } = useQuery<any>({
    queryFn: useCallback(() => getNewbornSexDistribution(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const sexData = useMemo(() => Array.isArray(sexDataRaw?.data) ? sexDataRaw.data : (Array.isArray(sexDataRaw) ? sexDataRaw : []), [sexDataRaw])

  const { data: careDataRaw, isLoading: isCareLoading, isError: isCareError, error: careError, execute: executeCare } = useQuery<any>({
    queryFn: useCallback(() => getNewbornCare(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const careData = useMemo(() => Array.isArray(careDataRaw?.data) ? careDataRaw.data : (Array.isArray(careDataRaw) ? careDataRaw : []), [careDataRaw])

  const { data: resusDataRaw, isLoading: isResusLoading, isError: isResusError, error: resusError, execute: executeResus } = useQuery<any>({
    queryFn: useCallback(() => getNewbornResuscitation(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const resusData = useMemo(() => Array.isArray(resusDataRaw?.data) ? resusDataRaw.data : (Array.isArray(resusDataRaw) ? resusDataRaw : []), [resusDataRaw])

  const { data: dischargeDataRaw, isLoading: isDischargeLoading, isError: isDischargeError, error: dischargeError, execute: executeDischarge } = useQuery<any>({
    queryFn: useCallback(() => getInfantDischargeStatus(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const dischargeData = useMemo(() => Array.isArray(dischargeDataRaw?.data) ? dischargeDataRaw.data : (Array.isArray(dischargeDataRaw) ? dischargeDataRaw : []), [dischargeDataRaw])
  const totalDischarge = useMemo(() => dischargeData.reduce((acc: number, cur: any) => acc + Number(cur.count), 0), [dischargeData])

  const { data: infantDeliveryRaw, isLoading: isInfantDeliveryLoading, isError: isInfantDeliveryError, error: infantDeliveryError, execute: executeInfantDelivery } = useQuery<any>({
    queryFn: useCallback(() => getInfantDeliveryTypes(connectionConfig!, startDate, endDate), [connectionConfig, startDate, endDate]),
    enabled: isConnected,
  })
  const infantDeliveryData = useMemo(() => Array.isArray(infantDeliveryRaw?.data) ? infantDeliveryRaw.data : (Array.isArray(infantDeliveryRaw) ? infantDeliveryRaw : []), [infantDeliveryRaw])

  // --- แยกกลุ่ม KPI มารดาและทารก ---
  const motherKpis = useMemo(() => {
    const maternalDeathAlert = (kpiData?.maternalDeath ?? 0) > 0;
    const list = [
      { id: 'totalPregnancies', title: 'จำนวนมารดาคลอด', unit: 'ราย', icon: UserRound, color: 'text-purple-500', bg: 'bg-purple-500/10', description: 'จำนวนมารดาคลอดทั้งหมด (ประเภท Admit = คลอดบุตร) ในช่วงเวลาที่เลือก' },
      { id: 'pph', title: 'อัตราตกเลือด (PPH)', unit: '%', icon: HeartPulse, color: 'text-red-500', bg: 'bg-red-500/10', description: 'ร้อยละมารดาตกเลือดหลังคลอดทางช่องคลอด' },
      { id: 'maternalDeath', title: 'มารดาเสียชีวิต', unit: 'ราย', icon: AlertTriangle, color: maternalDeathAlert ? 'text-red-600 animate-pulse' : 'text-slate-700 dark:text-slate-300', bg: maternalDeathAlert ? 'bg-red-500/20' : 'bg-slate-500/10', description: 'จำนวนมารดาที่เสียชีวิต (อ้างอิงจากสถานะจำหน่ายผู้ป่วยใน = เสียชีวิต)' },
    ]
    return list.map(k => ({ ...k, value: k.unit === '%' ? Number(kpiData?.[k.id] ?? 0).toFixed(1) : Number(kpiData?.[k.id] ?? 0).toLocaleString() }))
  }, [kpiData])

  const infantKpis = useMemo(() => {
    const list = [
      { id: 'totalNewborns', title: 'จำนวนทารกเกิด', unit: 'ราย', icon: Baby, color: 'text-blue-500', bg: 'bg-blue-500/10', description: 'จำนวนทารกแรกเกิดทั้งหมด (ประเภท Admit = เด็กแรกเกิด) ในช่วงเวลาที่เลือก' },
      { id: 'birthAsphyxia', title: 'Birth Asphyxia', unit: '%', icon: Activity, color: 'text-rose-500', bg: 'bg-rose-500/10', description: 'ร้อยละทารกขาดออกซิเจนแรกเกิด' },
      { id: 'lowBirthWeight', title: 'น้ำหนักน้อย (LBW)', unit: '%', icon: Scale, color: 'text-orange-500', bg: 'bg-orange-500/10', description: 'ร้อยละทารกน้ำหนักตัว < 2,500 กรัม' },
      { id: 'newbornInfection', title: 'การติดเชื้อในทารก', unit: '%', icon: ShieldAlert, color: 'text-yellow-600', bg: 'bg-yellow-600/10', description: 'ร้อยละทารกแรกเกิดที่มีภาวะติดเชื้อ (อ้างอิงจากการวินิจฉัยโรคผู้ป่วยในด้วยรหัส ICD-10 ที่ขึ้นต้นด้วย P36, P38 หรือ P39)' },
    ]
    return list.map(k => ({ ...k, value: k.unit === '%' ? Number(kpiData?.[k.id] ?? 0).toFixed(1) : Number(kpiData?.[k.id] ?? 0).toLocaleString() }))
  }, [kpiData])

  const newbornKpi = infantKpis.find(k => k.id === 'totalNewborns')
  const pregnancyKpi = motherKpis.find(k => k.id === 'totalPregnancies')
  
  const otherKpis = [
    ...motherKpis.filter(k => k.id !== 'totalPregnancies'),
    ...infantKpis.filter(k => k.id !== 'totalNewborns')
  ]

  const renderKpiValue = (kpi: typeof motherKpis[0] | undefined) => {
    if (!kpi || isKpiLoading) return <Skeleton className="h-7 w-12" />;
    if (kpi.value === 'ERROR') return <div className="flex items-center gap-1 text-destructive bg-destructive/10 px-1.5 py-0.5 rounded-md"><AlertTriangle className="h-3 w-3" /><span className="text-[10px] font-semibold">ผิดพลาด</span></div>;
    return <><p className={cn("text-xl font-bold tracking-tight", kpi.color)}>{kpi.value}</p><span className="text-[10px] font-medium text-muted-foreground">{kpi.unit}</span></>;
  };

  const getCardErrorMessage = useCallback(
    (error: Error | null) => {
      if (!isConnected) {
        return 'การเชื่อมต่อขาดหาย กรุณาเชื่อมต่อ BMS Session แล้วลองอีกครั้ง'
      }
      return error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'
    },
    [isConnected],
  )

  const renderRetryAction = (onRetry: () => void, error: Error | null) => (
    <div className="flex min-h-[140px] h-full items-center justify-center">
      <div className="flex flex-col items-center gap-2 text-center">
        <div className="flex items-center gap-1.5 text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <p className="text-sm">{getCardErrorMessage(error)}</p>
        </div>
        <Button variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={onRetry}>
          <RotateCcw className="h-3 w-3" /> ลองอีกครั้ง
        </Button>
      </div>
    </div>
  )

  const handleRefresh = useCallback(async () => {
    if (!isConnected) return;
    setIsRefreshing(true)
    try {
      await Promise.all([
        executeMethods(),
        executeKpis(),
        executeDailyTrend(),
        executeDetailedWeights(),
        executeApgar(),
        executeSex(),
        executeCare(),
        executeResus(),
        executeDischarge(),
        executeMaternalAge(),
        executeInfantDelivery()
      ])
      setLastUpdated(new Date())
    } finally {
      setIsRefreshing(false)
    }
  }, [isConnected, executeMethods, executeKpis, executeDailyTrend, executeDetailedWeights, executeApgar, executeSex, executeCare, executeResus, executeDischarge, executeMaternalAge, executeInfantDelivery])

  if (!isConnected) {
    return (
      <EmptyState
        icon={<Send className="h-5 w-5" />}
        title="ยังไม่เชื่อมต่อ BMS Session"
        description="กรุณาเชื่อมต่อ Session ก่อนใช้งานแดชบอร์ดห้องคลอด"
      />
    )
  }

  return (
      <div className="space-y-6 animate-fade-in">

        {/* Header */}
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 via-primary/10 to-primary/5 shadow-md ring-1 ring-primary/20">
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-white/30 to-transparent" />
              <Baby className="relative h-10 w-10 text-primary drop-shadow-sm" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-3xl font-bold tracking-tight">ห้องคลอด</h2>
              <p className="text-base text-muted-foreground">Labour & Delivery Room</p>
              <div className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> {today}</span>
                <span className="text-muted-foreground/40">|</span>
                <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> อัปเดตล่าสุด {formatDateTime(lastUpdated)}</span>
              </div>
            </div>
          </div>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleRefresh} 
            disabled={isRefreshing || !isConnected}
            className="mt-2 gap-1.5 sm:mt-0 text-blue dark:text-white dark:bg-pink-500/5 dark:border-pink-400/60 dark:hover:bg-pink-500/15 dark:hover:border-pink-300"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} /> รีเฟรช
          </Button>
        </div>

        {/* FILTER */}
        <DateRangePicker 
          startDate={startDate} 
          endDate={endDate} 
          onRangeChange={setRange} 
          isLoading={isRefreshing}
        />

      {/* KPIs Section */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          {/* Combined Card */}
          {newbornKpi && pregnancyKpi && (
            <Card className={cn("card-shadow flex flex-col justify-center col-span-2 sm:col-span-2 lg:col-span-2", isKpiError && "border-l-4 border-l-destructive")}>
              {isKpiError ? (
                renderRetryAction(executeKpis, kpiError)
              ) : (
                <div className="flex divide-x h-full">
                  {/* Left side: Newborns */}
                  <div className="flex-1 p-3 flex flex-col items-center text-center justify-center">
                    <div className="flex items-center gap-2">
                      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", newbornKpi.bg, newbornKpi.color)}>
                        {(() => {
                          const Icon = newbornKpi.icon;
                          return <Icon className="h-4 w-4" />;
                        })()}
                      </span>
                      <p className="text-xs font-medium text-muted-foreground">ทารกแรกเกิด</p>
                      {renderTooltipInfo(newbornKpi.description)}
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-2">
                      {renderKpiValue(newbornKpi)}
                    </div>
                  </div>
                  {/* Right side: Pregnancies */}
                  <div className="flex-1 p-3 flex flex-col items-center text-center justify-center">
                    <div className="flex items-center gap-2">
                      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", pregnancyKpi.bg, pregnancyKpi.color)}>
                        {(() => {
                          const Icon = pregnancyKpi.icon;
                          return <Icon className="h-4 w-4" />;
                        })()}
                      </span>
                      <p className="text-xs font-medium text-muted-foreground">มารดาคลอด</p>
                      {renderTooltipInfo(pregnancyKpi.description, 'right')}
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-2">
                      {renderKpiValue(pregnancyKpi)}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Other KPIs */}
          {otherKpis.map((kpi, index) => {
            const Icon = kpi.icon;
            const gridIndex = index + 2; // 0,1 are combined card
            const align = (gridIndex >= 4) ? 'right' : 'left';
            const isAlert = kpi.id === 'maternalDeath' && (kpiData?.maternalDeath ?? 0) > 0;
            return (
              <Card key={kpi.id} className={cn("card-shadow flex flex-col justify-center p-3 transition-colors", isKpiError && "border-l-4 border-l-destructive", isAlert && "border-2 border-red-500 bg-red-50 dark:bg-red-950/20")}>
                {isKpiError ? (
                  <div className="flex flex-col justify-between h-full">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[10px] font-medium uppercase text-muted-foreground leading-tight line-clamp-2 flex-1">{kpi.title}</p>
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                        <Icon className="h-3 w-3" />
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" className="mt-2 h-6 w-full gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive px-2 justify-start" onClick={executeKpis}>
                      <RotateCcw className="h-3 w-3 shrink-0" />
                      <span className="text-[10px] font-medium">ลองอีกครั้ง</span>
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full", kpi.bg, kpi.color)}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <p className="text-xs font-medium text-muted-foreground leading-tight line-clamp-2 flex-1">{kpi.title}</p>
                      {renderTooltipInfo(kpi.description, align)}
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-2 pl-9">
                      {renderKpiValue(kpi)}
                    </div>
                  </>
                )}
              </Card>
            )
          })}
        </div>

        {/* Charts Section */}
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">

          {/* Row 1: Discharge, APGAR, Sex */}
          {/* Chart 7: สถานะการจำหน่ายทารก */}
          <Card ref={dischargeRef} className="card-shadow flex flex-col h-[350px] col-span-1 overflow-hidden">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip(
                    <span className="flex items-center gap-2"><Activity className="h-4 w-4" /> สถานะการจำหน่ายทารก</span>, 
                    'แสดงสถานะการจำหน่ายทารกแรกเกิด (กลับบ้าน, ส่งต่อ, เสียชีวิต ฯลฯ)'
                  )}
                </div>
                <ChartExportMenu containerRef={dischargeRef} data={dischargeData} title="สถานะการจำหน่ายทารก" />
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-row px-4 pb-4 pt-0 gap-3 items-stretch min-h-0">
              {isDischargeLoading ? <Skeleton className="h-[250px] w-full" /> : isDischargeError ? (
                renderRetryAction(executeDischarge, dischargeError)
              ) : dischargeData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <>
                  {/* Left: Donut Chart */}
                  <div className="flex-[1.4] min-w-0 h-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={dischargeData} dataKey="count" nameKey="label" cx="50%" cy="50%" innerRadius="50%" outerRadius="90%" paddingAngle={2}>
                          {dischargeData.map((_entry: any, index: number) => <Cell key={`cell-${index}`} fill={themedPieColors[index % themedPieColors.length]} />)}
                        </Pie>
                        <RechartsTooltip formatter={(value: any, name: any) => [`${Number(value).toLocaleString()} ราย`, name]} contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  {/* Right: Legend */}
                  <div className="flex-1 min-w-0 flex flex-col min-h-0">
                    <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 gap-x-2 gap-y-1.5 pr-1 content-start">
                      {dischargeData.map((item: any, index: number) => {
                        const totalNewborns = kpiData?.totalNewborns || totalDischarge;
                        const pct = totalNewborns > 0 ? ((Number(item.count) / totalNewborns) * 100).toFixed(1) : '0.0';
                        return (
                          <div key={index} className="flex items-center gap-1.5 text-[11px]" title={`${item.label}: ${Number(item.count).toLocaleString()} ราย (${pct}%)`}>
                            <span className="h-2 w-2 rounded-sm shrink-0" style={{ backgroundColor: themedPieColors[index % themedPieColors.length] }} />
                            <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.label}</span>
                            <div className="flex items-baseline justify-end gap-1 shrink-0 text-right">
                              <span className="font-bold text-foreground/80 tabular-nums">{Number(item.count).toLocaleString()}</span>
                              <span className="text-muted-foreground tabular-nums text-[10px]">({pct}%)</span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    <div className="pt-1.5 text-[10px] leading-tight text-muted-foreground border-t text-center mt-auto shrink-0">
                      รวม {totalDischarge.toLocaleString()} ราย (จากทารกทั้งหมด {(kpiData?.totalNewborns || totalDischarge).toLocaleString()} ราย)
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Chart 5: APGAR Score */}
          <Card ref={apgarRef} className="card-shadow flex flex-col h-[350px] col-span-1">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip('การประเมินสุขภาพทารกแรกเกิด (APGAR Score)', 'เปรียบเทียบคะแนน APGAR Score ที่ 1 นาที และ 5 นาที (คะแนน < 7 ถือเป็นกลุ่มเสี่ยง)')}
                </div>
                <ChartExportMenu containerRef={apgarRef} data={apgarData} title="APGAR Score" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isApgarLoading ? <Skeleton className="h-full w-full" /> : isApgarError ? (
                renderRetryAction(executeApgar, apgarError)
              ) : apgarData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <div className="flex flex-col h-full">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
                    {apgarData.map((item: any, index: number) => {
                      const minuteData = [
                        { name: 'ปกติ (≥ 7)', value: item.normal, color: primaryChartColor },
                        { name: 'เสี่ยง (< 7)', value: item.low, color: 'hsl(var(--destructive))' }
                      ];
                      const total = item.normal + item.low;
                      const riskPct = total > 0 ? (item.low / total) * 100 : 0;

                      return (
                        <div key={index} className="flex flex-col items-center justify-center gap-2">
                          <div className="relative w-full h-[140px]">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie data={minuteData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius="60%" outerRadius="85%" paddingAngle={2}>
                                  {minuteData.map((entry, i) => <Cell key={`cell-${i}`} fill={entry.color} />)}
                                </Pie>
                                <RechartsTooltip formatter={(value: any, name: any) => [`${Number(value).toLocaleString()} ราย`, name]} contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                              </PieChart>
                            </ResponsiveContainer>
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                              <span className="text-2xl font-bold text-destructive">{riskPct.toFixed(1)}%</span>
                            </div>
                          </div>
                          <p className="text-sm font-medium text-muted-foreground">{item.label}</p>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-center items-center gap-6 mt-4 pt-4 border-t shrink-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: primaryChartColor }}></span>
                      <span>ปกติ (≥ 7)</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="h-3 w-3 rounded-full bg-destructive"></span>
                      <span>เสี่ยง (&lt; 7)</span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Chart 6: สัดส่วนทารกแยกตามเพศ */}
          <Card ref={sexRef} className="card-shadow flex flex-col h-[350px] col-span-1">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip(
                    <span className="flex items-center gap-2"><Users className="h-4 w-4" /> สัดส่วนทารกแรกเกิดตามเพศ</span>, 
                    'จำนวนทารกแรกเกิดแยกตามเพศ (ชาย, หญิง) และแสดงน้ำหนักแรกเกิดเฉลี่ย'
                  )}
                </div>
                <ChartExportMenu containerRef={sexRef} data={sexData} title="สัดส่วนทารกแรกเกิดตามเพศ" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isSexLoading ? <Skeleton className="h-full w-full" /> : isSexError ? (
                renderRetryAction(executeSex, sexError)
              ) : sexData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <div className="flex flex-col gap-2 h-full">
                  {sexData.map((item: any, i: number) => {
                    const totalSex = sexData.reduce((acc: number, cur: any) => acc + Number(cur.count), 0);
                    const pct = totalSex > 0 ? ((Number(item.count) / totalSex) * 100).toFixed(1) : '0.0';
                    return (
                      <div key={i} className="flex-1 flex flex-col justify-center gap-1 rounded-xl border p-2.5 bg-gradient-to-br from-muted/30 to-muted/10 shadow-sm">
                        <div className="font-semibold text-sm flex items-center gap-2">
                          <span className={cn("w-2.5 h-2.5 rounded-full inline-block shrink-0", item.label === 'ชาย' ? 'bg-blue-500' : item.label === 'หญิง' ? 'bg-pink-500' : 'bg-slate-400')}></span>
                          ทารกเพศ{item.label}
                          <span className="text-muted-foreground font-normal text-xs ml-auto">
                            ({Number(item.count).toLocaleString()} ราย — {pct}%)
                          </span>
                        </div>
                        <div className="pl-4 flex items-baseline gap-2">
                          <span className="text-[11px] text-muted-foreground shrink-0">น้ำหนักแรกเกิดเฉลี่ย</span>
                          <span className="text-lg font-bold text-slate-700 dark:text-slate-200">
                            {Number(item.avgWeight).toLocaleString(undefined, { maximumFractionDigits: 1 })}
                          </span>
                          <span className="text-xs text-muted-foreground">กรัม</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Chart 4: ช่วงน้ำหนักทารกแรกเกิดแบบละเอียด */}
          <Card ref={detailedWeightRef} className="card-shadow flex flex-col h-[350px] col-span-1">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip('ช่วงน้ำหนักทารก', 'แสดงจำนวนทารกแรกเกิดแยกตามช่วงน้ำหนักแบบละเอียด รวมถึงกลุ่มเสี่ยงอย่าง VLBW (Very Low Birth Weight)')}
                </div>
                <ChartExportMenu containerRef={detailedWeightRef} data={detailedWeightData} title="ช่วงน้ำหนักทารก" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isDetailedWeightLoading ? <Skeleton className="h-full w-full" /> : isDetailedWeightError ? (
                renderRetryAction(executeDetailedWeights, detailedWeightError)
              ) : detailedWeightData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={detailedWeightData} margin={{ top: 20, right: 10, left: -20, bottom: 35 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-muted" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} angle={-30} textAnchor="end" />
                    <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <RechartsTooltip cursor={{ fill: 'transparent' }} formatter={(value: any) => [value, 'ราย']} contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Bar dataKey="count" fill={tertiaryChartColor} radius={[4, 4, 0, 0]} maxBarSize={50}>
                      <LabelList dataKey="count" position="top" style={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Row 3: Care, Resus & Infant Delivery */}
          {/* Chart 8: การดูแลทารกแรกเกิด (Newborn Care) */}
          <Card ref={careRef} className="card-shadow flex flex-col h-[350px] col-span-1">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip(
                    <span className="flex items-center gap-2"><Syringe className="h-4 w-4" /> การดูแลและการให้วัคซีนทารก</span>, 
                    'สถิติการให้วิตามินเค, ป้ายตา, วัคซีน BCG และวัคซีนตับอักเสบบีในทารกแรกเกิด'
                  )}
                </div>
                <ChartExportMenu containerRef={careRef} data={careData} title="การดูแลและการให้วัคซีน" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isCareLoading ? <Skeleton className="h-full w-full" /> : isCareError ? (
                renderRetryAction(executeCare, careError)
              ) : careData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={careData} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-muted" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <RechartsTooltip cursor={{ fill: 'transparent' }} formatter={(value: any) => [value, 'ราย']} contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Bar dataKey="count" fill={secondaryChartColor} radius={[4, 4, 0, 0]} maxBarSize={50}>
                      <LabelList dataKey="count" position="top" style={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Chart 9: การกู้ชีพทารกแรกเกิด (Resuscitation) */}
          <Card ref={resusRef} className="card-shadow flex flex-col h-[350px] col-span-1">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip(
                    <span className="flex items-center gap-2"><HeartHandshake className="h-4 w-4" /> การกู้ชีพทารกแรกเกิด (Resuscitation)</span>, 
                    'จำนวนทารกที่ได้รับการกู้ชีพด้วยวิธีต่างๆ (PPV, ET Tube, Chest Compression)'
                  )}
                </div>
                <ChartExportMenu containerRef={resusRef} data={resusData} title="การกู้ชีพทารกแรกเกิด" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isResusLoading ? <Skeleton className="h-full w-full" /> : isResusError ? (
                renderRetryAction(executeResus, resusError)
              ) : resusData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={resusData} layout="vertical" margin={{ top: 20, right: 30, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} className="stroke-muted" />
                    <XAxis type="number" hide />
                    <YAxis dataKey="label" type="category" tick={{ fontSize: 11 }} width={120} axisLine={false} tickLine={false} />
                    <RechartsTooltip cursor={{ fill: 'transparent' }} formatter={(value: any) => [value, 'ราย']} contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Bar dataKey="count" fill={tertiaryChartColor} radius={[0, 4, 4, 0]} maxBarSize={40}>
                      <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Charts: Maternal Age + Infant Delivery (paired 50/50) */}
          <div className="col-span-1 md:col-span-2 xl:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card ref={maternalAgeRef} className="card-shadow flex flex-col h-[350px]">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip('การกระจายตัวของอายุมารดา', 'แสดงจำนวนมารดาคลอดแยกตามกลุ่มอายุ')}
                </div>
                <ChartExportMenu containerRef={maternalAgeRef} data={maternalAgeData} title="การกระจายตัวของอายุมารดา" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isMaternalAgeLoading ? <Skeleton className="h-full w-full" /> : isMaternalAgeError ? (
                renderRetryAction(executeMaternalAge, maternalAgeError)
              ) : maternalAgeData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={maternalAgeData} margin={{ top: 20, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-muted" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <RechartsTooltip cursor={{ fill: 'transparent' }} formatter={(value: any) => [value, 'ราย']} contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Bar dataKey="count" fill={primaryChartColor} radius={[4, 4, 0, 0]} maxBarSize={50}>
                      <LabelList dataKey="count" position="top" style={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Chart 11: วิธีคลอด (รายทารก) */}
          <Card ref={infantDeliveryRef} className="card-shadow flex flex-col h-[350px]">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip('วิธีคลอด (รายทารก)', 'อันดับวิธีการคลอดของทารกแรกเกิด เรียงลำดับจากมากไปน้อย')}
                </div>
                <ChartExportMenu containerRef={infantDeliveryRef} data={infantDeliveryData} title="วิธีคลอดของทารก" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0 overflow-y-auto">
              {isInfantDeliveryLoading ? <Skeleton className="h-full w-full" /> : isInfantDeliveryError ? (
                renderRetryAction(executeInfantDelivery, infantDeliveryError)
              ) : infantDeliveryData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" />
              ) : (
                <Table>
                  <TableBody>
                    {infantDeliveryData.map((row: any, i: number) => (
                      <TableRow key={i} className={cn("hover:bg-muted/50", i % 2 === 0 ? "bg-muted/30" : "")}>
                        <TableCell className="text-[12px] p-2 truncate">{i + 1}. {row.label}</TableCell>
                        <TableCell className="text-[12px] p-2 text-right font-bold text-primary">
                          {Number(row.count).toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
          </div>

          {/* Chart: Daily Delivery Trend */}
          <Card ref={dailyTrendRef} className="card-shadow flex flex-col h-[350px] col-span-1 md:col-span-2 xl:col-span-3">
            <CardHeader className="px-4 pt-4 pb-2 shrink-0">
              <div className="flex items-start justify-between">
                <div>
                  {renderCardTitleWithTooltip(
                    <span className="flex items-center gap-2"><TrendingUp className="h-4 w-4" /> แนวโน้มการคลอดรายวัน</span>,
                    'แสดงจำนวนการคลอด (มารดา) และจำนวนทารกแรกเกิดในแต่ละวัน'
                  )}
                </div>
                <ChartExportMenu containerRef={dailyTrendRef} data={dailyTrendData} title="แนวโน้มการคลอดรายวัน" />
              </div>
            </CardHeader>
            <CardContent className="flex-1 min-h-0 px-4 pb-4 pt-0">
              {isDailyTrendLoading ? <Skeleton className="h-full w-full" /> : isDailyTrendError ? (
                renderRetryAction(executeDailyTrend, dailyTrendError)
              ) : dailyTrendData.length === 0 ? (
                <EmptyState title="ไม่มีข้อมูล" description="ไม่พบข้อมูลแนวโน้มการคลอดในช่วงเวลาที่เลือก" />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dailyTrendData} margin={{ top: 20, right: 20, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-muted" />
                    <XAxis dataKey="delivery_date" tickFormatter={formatAxisDate} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <RechartsTooltip
                      contentStyle={{ borderRadius: '8px', fontSize: '12px' }}
                      labelFormatter={(label) => `วันที่: ${formatDate(label)}`}
                      formatter={(value: any, name: any) => [`${Number(value).toLocaleString()} ราย`, name]}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                    <Line type="monotone" dataKey="pregnancies" name="มารดาคลอด" stroke={primaryChartColor} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 6 }} />
                    <Line type="monotone" dataKey="newborns" name="ทารกเกิด" stroke={secondaryChartColor} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
  )
}

export default function IpdDelivery() {
  return (
    <LocalErrorBoundary>
      <IpdDeliveryContent />
    </LocalErrorBoundary>
  )
}
