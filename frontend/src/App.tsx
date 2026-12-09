import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { AiLogsPage } from '@/pages/AiLogsPage'
import { AlprPage } from '@/pages/AlprPage'
import { AnalyticsPage } from '@/pages/AnalyticsPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { HistoryPage } from '@/pages/HistoryPage'
import { LiveMonitoringPage } from '@/pages/LiveMonitoringPage'
import { LoginPage } from '@/pages/LoginPage'
import { PaymentsPage } from '@/pages/PaymentsPage'
import { SessionsPage } from '@/pages/SessionsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { SlotsPage } from '@/pages/SlotsPage'
import { UsersPage } from '@/pages/UsersPage'
import { VehiclesPage } from '@/pages/VehiclesPage'
import { useBackendConnection } from '@/services/useBackendConnection'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BackendConnection />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/live-monitoring" element={<LiveMonitoringPage />} />
            <Route path="/slots" element={<SlotsPage />} />
            <Route path="/vehicles" element={<VehiclesPage />} />
            <Route path="/sessions" element={<SessionsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/alpr" element={<AlprPage />} />
            <Route path="/ai-logs" element={<AiLogsPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

function BackendConnection() {
  useBackendConnection()
  return null
}

export default App
