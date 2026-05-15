import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { BmsSessionProvider } from '@/contexts/BmsSessionContext'
import { NotificationsProvider } from '@/contexts/NotificationsContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { SessionValidator } from '@/components/session/SessionValidator'
import { LoadingSpinner } from '@/components/layout/LoadingSpinner'
import { AppLayout } from '@/components/layout/AppLayout'
import { Toasts } from '@/components/ui/Toasts'

const Overview = lazy(() => import('@/pages/Overview'))

// งานผู้ป่วยใน IPD
const IpdDashboard = lazy(() => import('@/pages/ipd/IpdDashboard'))
const IpdInpatient = lazy(() => import('@/pages/ipd/IpdInpatient'))
const IpdDelivery = lazy(() => import('@/pages/ipd/IpdDelivery'))

function AppRoutes() {
  return (
    <Suspense fallback={<LoadingSpinner size="lg" message="กำลังโหลดหน้า..." className="min-h-[50vh]" />}>
      <Routes>
        <Route path="/" element={<Overview />} />

        {/* งานผู้ป่วยใน IPD */}
        <Route path="/ipd" element={<IpdDashboard />} />
        <Route path="/ipd/inpatient" element={<IpdInpatient />} />
        <Route path="/ipd/delivery" element={<IpdDelivery />} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <BmsSessionProvider>
          <NotificationsProvider>
            <Toasts />
            <SessionValidator>
              <AppLayout>
                <AppRoutes />
              </AppLayout>
            </SessionValidator>
          </NotificationsProvider>
        </BmsSessionProvider>
      </ThemeProvider>
    </BrowserRouter>
  )
}
