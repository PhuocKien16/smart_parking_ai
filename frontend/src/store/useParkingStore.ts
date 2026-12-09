import { create } from 'zustand'
import {
  cancelPendingGate,
  confirmVehiclePassage,
  initiateGateRecognition,
  setSafetySensorBlocked,
  toggleSlotIrSensor,
  updateDeviceStatus,
} from '@/domain/parkingEngine'
import { createInitialDomainState } from '@/domain/seedData'
import { createEmptyDomainState } from '@/domain/emptyState'
import { API_CONFIG } from '@/services/config'
import { ApiError, apiRequest, getAccessToken, setAccessToken } from '@/services/http'
import type {
  DateRangeFilter,
  DeviceId,
  DeviceStatus,
  GateDirection,
  OperationResult,
  ParkingDomainState,
  PaymentMethod,
  PricingSettings,
  SlotId,
  UserAccount,
  UserRole,
  Vehicle,
} from '@/domain/types'

export type ThemeMode = 'light' | 'dark'

interface ParkingStoreState extends ParkingDomainState {
  connection: 'mock' | 'connecting' | 'online' | 'offline'
  connectionError: string | null
  lastSyncedAt: string | null
  dataLoaded: boolean
  authLoading: boolean
  busy: boolean
  revision: number
  wsConnected: boolean
  login: (email: string, password: string) => Promise<boolean>
  restoreSession: () => Promise<void>
  refreshFromApi: () => Promise<void>
  // UI state
  theme: ThemeMode
  sidebarCollapsed: boolean
  dateRange: DateRangeFilter
  cameraPreviewPaused: boolean
  currentUser: UserAccount | null
  lastToast: { id: number; type: 'success' | 'error' | 'warning' | 'info'; message: string } | null

  // Actions — UI & Auth
  setTheme: (theme: ThemeMode) => void
  toggleTheme: () => void
  toggleSidebar: () => void
  setDateRange: (range: DateRangeFilter) => void
  toggleCameraPreviewPaused: () => void
  loginDemoUser: (email: string) => boolean
  logout: () => void
  markAllNotificationsRead: () => void
  clearToast: () => void

  // Actions — Parking Domain
  triggerGateRecognition: (params: {
    direction: GateDirection
    plateInput?: string
    forceFail?: boolean
    simulatedConfidence?: number
    vehicleColor?: string
  }) => OperationResult | Promise<OperationResult>
  reviewRecognition: (params: {
    recognitionId: string
    decision: 'APPROVE' | 'REJECT'
    licensePlate?: string
    notes?: string
  }) => OperationResult | Promise<OperationResult>
  setSafetySensor: (blocked: boolean) => void
  confirmPassage: (paymentMethod?: PaymentMethod) => OperationResult | Promise<OperationResult>
  cancelGateProcess: () => OperationResult | Promise<OperationResult>
  toggleSlotSensor: (slotId: SlotId) => void
  setDeviceStatus: (deviceId: DeviceId, status: DeviceStatus) => void

  // Actions — Management CRUD
  addVehicle: (vehicle: Omit<Vehicle, 'id' | 'createdAt'>) => boolean | Promise<boolean>
  markPaymentPaid: (paymentId: string) => void
  updateUserRole: (userId: string, role: UserRole) => void
  updateSettings: (partial: Partial<PricingSettings>) => void
  resetDemoData: () => void
}

const initialDomain = API_CONFIG.useMock ? createInitialDomainState() : createEmptyDomainState()

function showApiError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Thao tác API thất bại.'
  if (error instanceof ApiError && error.status === 401) {
    setAccessToken(null)
    useParkingStore.setState({ ...createEmptyDomainState(), currentUser: null, dataLoaded: false })
  }
  useParkingStore.setState({ lastToast: { id: Date.now(), type: 'error', message } })
  return message
}

async function remoteMutation(path: string, method = 'POST', body?: unknown): Promise<OperationResult> {
  const store = useParkingStore.getState()
  if (store.busy || store.connection !== 'online') {
    const message = store.busy ? 'Đang xử lý thao tác trước.' : 'Cần kết nối Backend trước khi thao tác.'
    showApiError(new Error(message))
    return { ok: false, message, nextState: store }
  }
  useParkingStore.setState({ busy: true })
  try {
    const result = await apiRequest<{ ok?: boolean; message?: string }>(path, method, body)
    await useParkingStore.getState().refreshFromApi()
    const synced = useParkingStore.getState().connection === 'online'
    const message = synced ? result.message ?? 'Đã cập nhật dữ liệu trên Backend.' : 'Backend đã trả kết quả thao tác, nhưng chưa tải lại được trạng thái. Hãy kết nối lại để kiểm tra.'
    useParkingStore.setState({ lastToast: { id: Date.now(), type: result.ok === false || !synced ? 'warning' : 'success', message } })
    return { ok: result.ok !== false, message, nextState: useParkingStore.getState() }
  } catch (error) {
    return { ok: false, message: showApiError(error), nextState: useParkingStore.getState() }
  } finally {
    useParkingStore.setState({ busy: false })
  }
}

let refreshPromise: Promise<void> | null = null

export const useParkingStore = create<ParkingStoreState>((set, get) => ({
  ...initialDomain,
  connection: API_CONFIG.useMock ? 'mock' : 'connecting',
  connectionError: null,
  lastSyncedAt: API_CONFIG.useMock ? new Date().toISOString() : null,
  dataLoaded: API_CONFIG.useMock,
  authLoading: !API_CONFIG.useMock && Boolean(getAccessToken()),
  busy: false,
  revision: 0,
  wsConnected: false,

  theme: 'light',
  sidebarCollapsed: false,
  dateRange: 'week',
  cameraPreviewPaused: false,
  currentUser: API_CONFIG.useMock ? initialDomain.users[0] : null,
  lastToast: null,

  login: async (email, password) => {
    if (API_CONFIG.useMock) return get().loginDemoUser(email)
    try {
      const result = await apiRequest<{ accessToken: string; user: UserAccount }>('/api/v1/auth/login', 'POST', { email, password })
      setAccessToken(result.accessToken)
      set({ currentUser: result.user, authLoading: false, connection: 'connecting' })
      await get().refreshFromApi()
      return true
    } catch (error) { showApiError(error); return false }
  },

  restoreSession: async () => {
    if (API_CONFIG.useMock || !getAccessToken()) return
    try {
      const user = await apiRequest<UserAccount>('/api/v1/auth/me')
      set({ currentUser: user })
      await get().refreshFromApi()
    } catch (error) { showApiError(error) }
    finally { set({ authLoading: false }) }
  },

  refreshFromApi: async () => {
    if (API_CONFIG.useMock || !getAccessToken()) return
    if (refreshPromise) return refreshPromise
    const requestedToken = getAccessToken()
    refreshPromise = (async () => {
      try {
        const state = await apiRequest<ParkingDomainState>('/api/v1/state')
        if (getAccessToken() !== requestedToken) return
        if (!state || !Array.isArray(state.slots) || state.slots.length !== 4 || !state.gate || !Array.isArray(state.sessions)) {
          throw new ApiError('Snapshot Backend không đúng contract.', 502)
        }
        set((s) => ({ ...state, settings: { ...state.settings, apiBaseUrl: API_CONFIG.baseUrl, wsUrl: API_CONFIG.wsUrl },
          currentUser: state.users.find((u) => u.id === s.currentUser?.id) ?? s.currentUser,
          lastSyncedAt: state.syncedAt ?? new Date().toISOString(),
          connection: 'online', connectionError: null, dataLoaded: true, revision: s.revision + 1 }))
      } catch (error) {
        if (getAccessToken() !== requestedToken) return
        const message = showApiError(error)
        set({ connection: 'offline', connectionError: message })
      }
    })().finally(() => { refreshPromise = null })
    return refreshPromise
  },

  setTheme: (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    set({ theme })
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light'
    document.documentElement.classList.toggle('dark', next === 'dark')
    set({ theme: next })
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  setDateRange: (dateRange) => set({ dateRange }),

  toggleCameraPreviewPaused: () =>
    set((s) => ({ cameraPreviewPaused: !s.cameraPreviewPaused })),

  loginDemoUser: (email) => {
    if (!API_CONFIG.useMock) return false
    const found = get().users.find((u) => u.email.toLowerCase() === email.toLowerCase())
    if (!found) return false
    const nowIso = new Date().toISOString()
    const updatedUsers = get().users.map((u) =>
      u.id === found.id ? { ...u, lastLoginAt: nowIso } : u,
    )
    set({
      currentUser: { ...found, lastLoginAt: nowIso },
      users: updatedUsers,
      lastToast: {
        id: Date.now(),
        type: 'success',
        message: `Đăng nhập thành công với tài khoản ${found.fullName}`,
      },
    })
    return true
  },

  logout: () => {
    setAccessToken(null)
    set({
      ...(!API_CONFIG.useMock ? createEmptyDomainState() : {}),
      currentUser: null,
      dataLoaded: API_CONFIG.useMock,
      connection: API_CONFIG.useMock ? 'mock' : 'offline',
      wsConnected: false,
      lastToast: { id: Date.now(), type: 'info', message: 'Đã đăng xuất khỏi hệ thống.' },
    })
  },

  markAllNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    })),

  clearToast: () => set({ lastToast: null }),

  triggerGateRecognition: (params) => {
    if (!API_CONFIG.useMock) return remoteMutation('/api/v1/gate/recognize', 'POST', { ...params, requestKey: crypto.randomUUID() })
    const res = initiateGateRecognition(get(), params)
    set({
      ...res.nextState,
      lastSyncedAt: new Date().toISOString(),
      lastToast: {
        id: Date.now(),
        type: res.ok ? 'success' : res.code === 'DEVICE_OFFLINE' ? 'error' : 'warning',
        message: res.message,
      },
    })
    return res
  },

  reviewRecognition: ({ recognitionId, decision, licensePlate, notes }) => {
    if (!API_CONFIG.useMock) {
      return remoteMutation(`/api/v1/recognition-logs/${recognitionId}/manual-review`, 'POST', {
        decision,
        licensePlate,
        notes,
      })
    }
    const message = 'Chức năng duyệt thủ công chỉ hoạt động ở Real API Mode.'
    return { ok: false, message, nextState: get() }
  },

  setSafetySensor: (blocked) => {
    if (!API_CONFIG.useMock) { void remoteMutation(`/api/v1/gate/events/${get().gate.eventId}/safety`, 'PATCH', { blocked }); return }
    const next = setSafetySensorBlocked(get(), blocked)
    set({
      ...next,
      lastToast: {
        id: Date.now(),
        type: blocked ? 'warning' : 'info',
        message: blocked
          ? 'IR-G2 phát hiện phương tiện đang ở vùng an toàn dưới thanh chắn.'
          : 'IR-G2 xác nhận vùng an toàn đã thông thoáng. Có thể xác nhận đóng cổng.',
      },
    })
  },

  confirmPassage: (paymentMethod = 'SIMULATED_QR') => {
    if (!API_CONFIG.useMock) return remoteMutation(`/api/v1/gate/events/${get().gate.eventId}/confirm`, 'POST', {
      confirmationKey: crypto.randomUUID(), paymentMethod: paymentMethod === 'SIMULATED_QR' && !get().settings.simulationMode ? 'CASH' : paymentMethod,
    })
    const res = confirmVehiclePassage(get(), paymentMethod)
    set({
      ...res.nextState,
      lastToast: {
        id: Date.now(),
        type: res.ok ? 'success' : 'error',
        message: res.message,
      },
    })
    return res
  },

  cancelGateProcess: () => {
    if (!API_CONFIG.useMock) return remoteMutation(`/api/v1/gate/events/${get().gate.eventId}/cancel`)
    const res = cancelPendingGate(get())
    set({
      ...res.nextState,
      lastToast: {
        id: Date.now(),
        type: res.ok ? 'info' : 'error',
        message: res.message,
      },
    })
    return res
  },

  toggleSlotSensor: (slotId) => {
    if (!API_CONFIG.useMock) { void remoteMutation(`/api/v1/slots/${slotId}/toggle-sensor`); return }
    const next = toggleSlotIrSensor(get(), slotId)
    set({
      ...next,
      lastToast: {
        id: Date.now(),
        type: 'info',
        message: `Đã cập nhật tín hiệu cảm biến hồng ngoại vị trí ${slotId}.`,
      },
    })
  },

  setDeviceStatus: (deviceId, status) => {
    if (!API_CONFIG.useMock) { void remoteMutation(`/api/v1/devices/${deviceId}`, 'PATCH', { status }); return }
    const next = updateDeviceStatus(get(), deviceId, status)
    set({
      ...next,
      lastToast: {
        id: Date.now(),
        type: status === 'OFFLINE' ? 'error' : status === 'WARNING' ? 'warning' : 'success',
        message: `Đã chuyển trạng thái thiết bị sang ${status}.`,
      },
    })
  },

  addVehicle: (vehicle) => {
    if (!API_CONFIG.useMock) return remoteMutation('/api/v1/vehicles', 'POST', vehicle).then((r) => r.ok)
    const newVeh: Vehicle = {
      ...vehicle,
      id: `VEH-${Date.now().toString(36).toUpperCase()}`,
      createdAt: new Date().toISOString(),
    }
    set((s) => ({
      vehicles: [newVeh, ...s.vehicles],
      lastToast: {
        id: Date.now(),
        type: 'success',
        message: `Đã thêm phương tiện ${newVeh.licensePlate} vào hệ thống.`,
      },
    }))
    return true
  },

  markPaymentPaid: (paymentId) => {
    if (!API_CONFIG.useMock) { void remoteMutation(`/api/v1/payments/${paymentId}/pay`); return }
    const nowIso = new Date().toISOString()
    set((s) => ({
      payments: s.payments.map((p) =>
        p.id === paymentId ? { ...p, status: 'PAID', paidAt: nowIso } : p,
      ),
      lastToast: {
        id: Date.now(),
        type: 'success',
        message: `Đã xác nhận thanh toán giao dịch ${paymentId}.`,
      },
    }))
  },

  updateUserRole: (userId, role) => {
    if (!API_CONFIG.useMock) { void remoteMutation(`/api/v1/users/${userId}/role`, 'PATCH', { role }); return }
    set((s) => ({
      users: s.users.map((u) => (u.id === userId ? { ...u, role } : u)),
      lastToast: {
        id: Date.now(),
        type: 'success',
        message: `Đã cập nhật vai trò người dùng thành ${role}.`,
      },
    }))
  },

  updateSettings: (partial) => {
    if (!API_CONFIG.useMock) {
      const settings = { ...get().settings, ...partial }
      void remoteMutation('/api/v1/settings/pricing', 'PATCH', {
        baseFeeVnd: settings.baseFeeVnd, hourlyFeeVnd: settings.hourlyFeeVnd, monthlyFreeExit: settings.monthlyFreeExit,
      })
      return
    }
    set((s) => ({
      settings: { ...s.settings, ...partial },
      lastToast: {
        id: Date.now(),
        type: 'success',
        message: 'Đã lưu cấu hình hệ thống.',
      },
    }))
  },

  resetDemoData: () => {
    if (!API_CONFIG.useMock) { showApiError(new Error('Chỉ có thể đặt lại dữ liệu ở chế độ Mock.')); return }
    const fresh = createInitialDomainState()
    set({
      ...fresh,
      currentUser: get().currentUser ?? fresh.users[0],
      lastToast: {
        id: Date.now(),
        type: 'info',
        message: 'Đã đặt lại toàn bộ dữ liệu mô phỏng về trạng thái ban đầu.',
      },
    })
  },
}))
