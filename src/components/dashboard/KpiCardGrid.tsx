// =============================================================================
// BMS Session KPI Dashboard - KPI Card Grid Component (Redesigned)
// =============================================================================

import { useCallback } from 'react'
import { IpdKpiCard } from '@/components/dashboard/IpdKpiCard'
import { useBmsSessionContext } from '@/contexts/BmsSessionContext'
import { useQuery } from '@/hooks/useQuery'
import { getIpdVisitDetail } from '@/services/kpiService'

export function KpiCardGrid() {
  const { connectionConfig, session } = useBmsSessionContext()
  const enabled = connectionConfig !== null && session !== null


  const ipdFn = useCallback(
    () => getIpdVisitDetail(connectionConfig!, session!.databaseType),
    [connectionConfig, session],
  )
  const {
    data: ipdDetail,
    isLoading: isIpdLoading,
    isError: isIpdError,
    error: ipdError,
    execute: retryIpd,
  } = useQuery<Awaited<ReturnType<typeof getIpdVisitDetail>>>({
    queryFn: ipdFn,
    enabled,
  })

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <IpdKpiCard
        data={ipdDetail ?? null}
        isLoading={isIpdLoading}
        isError={isIpdError}
        error={ipdError?.message}
        onRetry={retryIpd}
      />
    </div>
  )
}
