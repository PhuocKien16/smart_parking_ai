import { useQuery } from '@tanstack/react-query'
import { deriveKpiSummary, deriveTrafficSeries } from '@/domain/parkingEngine'
import type { KpiSummary, TrafficPoint } from '@/domain/parkingEngine'
import type {
  ALPRLog,
  DateRangeFilter,
  DeviceInfo,
  GateDirection,
  LCDState,
  ParkingDomainState,
  ParkingSession,
  ParkingSlot,
  PaymentMethod,
  PaymentRecord,
  PricingSettings,
  SlotId,
  UserAccount,
  UserRole,
  Vehicle,
} from '@/domain/types'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from './config'
import { apiRequest } from './http'

export { API_CONFIG } from './config'

export interface HealthStatus {
  status: 'ok'
  database: string
  simulationMode: boolean
  hardwareOutputEnabled: boolean
  timezone: string
  currency: string
}

export interface GateEventRecord {
  id: string
  gateId: number
  recognitionId: string
  vehicleId: string | null
  licensePlate: string | null
  confidence: number | null
  direction: GateDirection
  status: 'PENDING' | 'NEEDS_REVIEW' | 'CONFIRMED' | 'CANCELLED' | 'REJECTED'
  resultCode: string | null
  resultMessage: string
  slotId: SlotId | null
  sessionId: string | null
  safetyBlocked: boolean
  passageSeen: boolean
  isDemo?: boolean
  createdAt: string
  finishedAt: string | null
}

export interface TrafficAnalyticsResponse {
  range: DateRangeFilter
  timezone: string
  totalIncoming: number
  totalOutgoing: number
  activeSessionsCount: number
  series: Array<{ label: string; incoming: number; outgoing: number }>
  slotUsage: Array<{ slotId: SlotId; sessionsCount: number }>
}

export interface RevenueAnalyticsResponse {
  range: DateRangeFilter
  timezone: string
  currency: string
  todayRevenueVnd: number
  yesterdayRevenueVnd: number
  periodPaidRevenueVnd: number
  totalPaidRevenueVnd: number
  pendingAmountVnd: number
  paidTransactionsCount: number
  pendingTransactionsCount: number
  byMethodVnd: Record<string, number>
  series: Array<{ label: string; revenueVnd: number }>
}

export interface DashboardOverviewResponse {
  kpi: KpiSummary
  traffic: TrafficPoint[]
  slotUsage?: Array<{ slotId: SlotId; sessionsCount: number }>
  lcd: LCDState
  syncedAt?: string
}

/**
 * Typed REST API service adapter for FastAPI backend on port 8888.
 */
export const parkingApi = {
  getHealth: () => apiRequest<HealthStatus>('/api/v1/health'),
  login: (email: string, password: string) =>
    apiRequest<{ accessToken: string; tokenType: string; user: UserAccount }>(
      '/api/v1/auth/login',
      'POST',
      { email, password },
    ),
  getMe: () => apiRequest<UserAccount>('/api/v1/auth/me'),
  getState: () => apiRequest<ParkingDomainState>('/api/v1/state'),
  getDashboardOverview: (range: DateRangeFilter = 'week') =>
    apiRequest<DashboardOverviewResponse>(`/api/v1/dashboard/overview?range=${range}`),
  getParkingSlots: () => apiRequest<ParkingSlot[]>('/api/v1/parking-slots'),
  getParkingSlotById: (id: SlotId) => apiRequest<ParkingSlot>(`/api/v1/parking-slots/${id}`),
  getVehicles: () => apiRequest<Vehicle[]>('/api/v1/vehicles'),
  getVehicleById: (id: string) => apiRequest<Vehicle>(`/api/v1/vehicles/${id}`),
  createVehicle: (vehicle: Omit<Vehicle, 'id' | 'createdAt'>) =>
    apiRequest<{ id: string } & Vehicle>('/api/v1/vehicles', 'POST', vehicle),
  getParkingSessions: () => apiRequest<ParkingSession[]>('/api/v1/parking-sessions'),
  getActiveParkingSessions: () => apiRequest<ParkingSession[]>('/api/v1/parking-sessions/active'),
  getParkingSessionById: (id: string) => apiRequest<ParkingSession>(`/api/v1/parking-sessions/${id}`),
  getRecognitionLogs: () => apiRequest<ALPRLog[]>('/api/v1/recognition-logs'),
  reviewRecognition: (
    recognitionId: string,
    payload: { decision: 'APPROVE' | 'REJECT'; licensePlate?: string; notes?: string },
  ) =>
    apiRequest<{ ok: boolean; code?: string; message: string; eventId: string; status: string }>(
      `/api/v1/recognition-logs/${recognitionId}/manual-review`,
      'POST',
      payload,
    ),
  getGateEvents: () => apiRequest<GateEventRecord[]>('/api/v1/gate-events'),
  getDevicesStatus: () => apiRequest<DeviceInfo[]>('/api/v1/devices/status'),
  getPayments: () => apiRequest<PaymentRecord[]>('/api/v1/payments'),
  markPaymentPaid: (paymentId: string) =>
    apiRequest<{ ok: boolean; paymentId: string }>(`/api/v1/payments/${paymentId}/pay`, 'POST'),
  getTrafficAnalytics: (range: DateRangeFilter = 'week') =>
    apiRequest<TrafficAnalyticsResponse>(`/api/v1/analytics/traffic?range=${range}`),
  getRevenueAnalytics: (range: DateRangeFilter = 'week') =>
    apiRequest<RevenueAnalyticsResponse>(`/api/v1/analytics/revenue?range=${range}`),
  updatePricing: (
    pricing: Pick<PricingSettings, 'baseFeeVnd' | 'hourlyFeeVnd' | 'monthlyFreeExit'>,
  ) => apiRequest<{ ok: boolean }>('/api/v1/settings/pricing', 'PATCH', pricing),
  updateUserRole: (userId: string, role: UserRole) =>
    apiRequest<{ ok: boolean }>(`/api/v1/users/${userId}/role`, 'PATCH', { role }),
  simulation: {
    recognizeGate: (params: {
      direction: GateDirection
      plateInput?: string
      forceFail?: boolean
      simulatedConfidence?: number
      vehicleColor?: string
      requestKey: string
    }) => apiRequest('/api/v1/simulation/gate/recognize', 'POST', params),
    setSafetyBeam: (eventId: string, blocked: boolean) =>
      apiRequest(`/api/v1/simulation/gate-events/${eventId}/safety`, 'PATCH', { blocked }),
    confirmPassage: (eventId: string, confirmationKey: string, paymentMethod: PaymentMethod) =>
      apiRequest(`/api/v1/simulation/gate-events/${eventId}/confirm`, 'POST', {
        confirmationKey,
        paymentMethod,
      }),
    toggleSlotSensor: (slotId: SlotId) =>
      apiRequest(`/api/v1/simulation/parking-slots/${slotId}/toggle-sensor`, 'POST'),
    setDeviceStatus: (deviceId: string, status: string) =>
      apiRequest(`/api/v1/simulation/devices/${deviceId}/status`, 'PATCH', { status }),
  },
}

/**
 * Dashboard & Analytics TanStack Query hooks.
 * - VITE_USE_MOCK=true -> deterministic shared local simulation store.
 * - VITE_USE_MOCK=false -> FastAPI port 8888 (/api/v1/dashboard/overview, /api/v1/analytics/*).
 */
export function useDashboardSummaryQuery(range: DateRangeFilter) {
  const revision = useParkingStore((s) => s.revision)
  const slots = useParkingStore((s) => s.slots)
  const sessions = useParkingStore((s) => s.sessions)
  const payments = useParkingStore((s) => s.payments)
  const currentUser = useParkingStore((s) => s.currentUser)

  return useQuery({
    queryKey: ['dashboard-summary', currentUser?.id, range, revision, slots, sessions.length, payments],
    queryFn: async () => {
      if (!API_CONFIG.useMock) {
        return parkingApi.getDashboardOverview(range)
      }
      const state = useParkingStore.getState()
      return {
        kpi: deriveKpiSummary(state),
        traffic: deriveTrafficSeries(state.sessions, state.payments, range),
        lcd: state.lcd,
      }
    },
    staleTime: 0,
    enabled: Boolean(currentUser),
  })
}

export function useTrafficAnalyticsQuery(range: DateRangeFilter) {
  const revision = useParkingStore((s) => s.revision)
  const sessions = useParkingStore((s) => s.sessions)
  const payments = useParkingStore((s) => s.payments)
  const currentUser = useParkingStore((s) => s.currentUser)

  return useQuery({
    queryKey: ['analytics-traffic', currentUser?.id, range, revision, sessions.length],
    queryFn: async (): Promise<TrafficAnalyticsResponse> => {
      if (!API_CONFIG.useMock) {
        return parkingApi.getTrafficAnalytics(range)
      }
      const series = deriveTrafficSeries(sessions, payments, range)
      return {
        range,
        timezone: 'Asia/Ho_Chi_Minh',
        totalIncoming: series.reduce((sum, p) => sum + p.incoming, 0),
        totalOutgoing: series.reduce((sum, p) => sum + p.outgoing, 0),
        activeSessionsCount: sessions.filter((s) => s.status === 'ACTIVE').length,
        series: series.map((p) => ({ label: p.label, incoming: p.incoming, outgoing: p.outgoing })),
        slotUsage: (['A01', 'A02', 'A03', 'A04'] as const).map((slotId) => ({
          slotId,
          sessionsCount: sessions.filter((s) => s.slotId === slotId).length,
        })),
      }
    },
    staleTime: 0,
    enabled: Boolean(currentUser),
  })
}

export function useRevenueAnalyticsQuery(range: DateRangeFilter) {
  const revision = useParkingStore((s) => s.revision)
  const sessions = useParkingStore((s) => s.sessions)
  const payments = useParkingStore((s) => s.payments)
  const currentUser = useParkingStore((s) => s.currentUser)

  return useQuery({
    queryKey: ['analytics-revenue', currentUser?.id, range, revision, payments.length],
    queryFn: async (): Promise<RevenueAnalyticsResponse> => {
      if (!API_CONFIG.useMock) {
        return parkingApi.getRevenueAnalytics(range)
      }
      const state = useParkingStore.getState()
      const kpi = deriveKpiSummary(state)
      const series = deriveTrafficSeries(sessions, payments, range)
      const paid = payments.filter((p) => p.status === 'PAID')
      const pending = payments.filter((p) => p.status === 'PENDING')
      return {
        range,
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VND',
        todayRevenueVnd: kpi.todayRevenueVnd,
        yesterdayRevenueVnd: kpi.yesterdayRevenueVnd,
        periodPaidRevenueVnd: series.reduce((sum, p) => sum + p.revenueVnd, 0),
        totalPaidRevenueVnd: paid.reduce((sum, p) => sum + p.amountVnd, 0),
        pendingAmountVnd: pending.reduce((sum, p) => sum + p.amountVnd, 0),
        paidTransactionsCount: paid.length,
        pendingTransactionsCount: pending.length,
        byMethodVnd: {
          CASH: paid.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amountVnd, 0),
          SIMULATED_QR: paid.filter((p) => p.method === 'SIMULATED_QR').reduce((s, p) => s + p.amountVnd, 0),
          MONTHLY_PASS: paid.filter((p) => p.method === 'MONTHLY_PASS').reduce((s, p) => s + p.amountVnd, 0),
        },
        series: series.map((p) => ({ label: p.label, revenueVnd: p.revenueVnd })),
      }
    },
    staleTime: 0,
    enabled: Boolean(currentUser),
  })
}
