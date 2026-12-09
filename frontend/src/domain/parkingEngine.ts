import { buildLcdState } from './lcdUtils'
import { DEMO_SAMPLE_PLATES, isValidVnPlate, normalizeLicensePlate } from './plateUtils'
import type {
  ActivityEventType,
  ActivityLog,
  ALPRLog,
  DateRangeFilter,
  DeviceId,
  DeviceStatus,
  GateDirection,
  NotificationItem,
  OperationResult,
  ParkingDomainState,
  ParkingSession,
  PaymentMethod,
  PaymentRecord,
  SlotId,
} from './types'

export interface KpiSummary {
  totalSlots: number
  availableSlots: number
  occupiedSlots: number
  occupancyPercent: number
  todayEntries: number
  yesterdayEntries: number
  entriesTrendPercent: number
  todayRevenueVnd: number
  yesterdayRevenueVnd: number
  revenueTrendPercent: number
  activeSessionsCount: number
  entrySparkline: number[]
  revenueSparkline: number[]
}

export interface TrafficPoint {
  label: string
  incoming: number
  outgoing: number
  revenueVnd: number
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

function isSameCalendarDay(iso: string, refDate: Date): boolean {
  const d = new Date(iso)
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  )
}

function countFreeSlots(state: ParkingDomainState): number {
  return state.slots.filter((s) => !s.occupied).length
}

function pushActivity(
  activities: ActivityLog[],
  entry: Omit<ActivityLog, 'id' | 'timestamp'> & { timestamp?: string },
): ActivityLog[] {
  const item: ActivityLog = {
    id: uid('ACT'),
    timestamp: entry.timestamp ?? new Date().toISOString(),
    ...entry,
  }
  return [item, ...activities].slice(0, 120)
}

function pushNotification(
  notifications: NotificationItem[],
  entry: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>,
): NotificationItem[] {
  const item: NotificationItem = {
    id: uid('NOTI'),
    timestamp: new Date().toISOString(),
    read: false,
    ...entry,
  }
  return [item, ...notifications].slice(0, 30)
}

export function getOfflineRequiredDevices(state: ParkingDomainState) {
  return state.devices.filter((d) => d.requiredForGate && d.status === 'OFFLINE')
}

export function calculateParkingFee(
  entryIso: string,
  exitIso: string,
  state: ParkingDomainState,
  licensePlate: string,
): { durationMinutes: number; feeVnd: number } {
  const start = new Date(entryIso).getTime()
  const end = new Date(exitIso).getTime()
  const durationMinutes = Math.max(1, Math.round((end - start) / 60_000))

  const registered = state.vehicles.find((v) => v.licensePlate === licensePlate)
  if (registered?.ticketType === 'MONTHLY' && state.settings.monthlyFreeExit) {
    return { durationMinutes, feeVnd: 0 }
  }

  const extraHours = Math.max(0, Math.ceil(durationMinutes / 60) - 1)
  const feeVnd = state.settings.baseFeeVnd + extraHours * state.settings.hourlyFeeVnd
  return { durationMinutes, feeVnd }
}

/**
 * Tính 4 KPI chính hoàn toàn từ dữ liệu dùng chung (Single Source of Truth).
 */
export function deriveKpiSummary(state: ParkingDomainState, referenceDate = new Date()): KpiSummary {
  const totalSlots = state.slots.length
  const occupiedSlots = state.slots.filter((s) => s.occupied).length
  const availableSlots = totalSlots - occupiedSlots
  const occupancyPercent = totalSlots > 0 ? Math.round((availableSlots / totalSlots) * 100) : 0

  const yesterday = new Date(referenceDate)
  yesterday.setDate(yesterday.getDate() - 1)

  const todaySessions = state.sessions.filter((s) => isSameCalendarDay(s.entryTime, referenceDate))
  const yesterdaySessions = state.sessions.filter((s) => isSameCalendarDay(s.entryTime, yesterday))

  const todayEntries = todaySessions.length
  const yesterdayEntries = yesterdaySessions.length
  const entriesTrendPercent =
    yesterdayEntries > 0
      ? Math.round(((todayEntries - yesterdayEntries) / yesterdayEntries) * 100)
      : 0

  const todayRevenueVnd = state.payments
    .filter((p) => p.status === 'PAID' && p.paidAt && isSameCalendarDay(p.paidAt, referenceDate))
    .reduce((sum, p) => sum + p.amountVnd, 0)

  const yesterdayRevenueVnd = state.payments
    .filter((p) => p.status === 'PAID' && p.paidAt && isSameCalendarDay(p.paidAt, yesterday))
    .reduce((sum, p) => sum + p.amountVnd, 0)

  const revenueTrendPercent =
    yesterdayRevenueVnd > 0
      ? Math.round(((todayRevenueVnd - yesterdayRevenueVnd) / yesterdayRevenueVnd) * 100)
      : 0

  const activeSessionsCount = state.sessions.filter((s) => s.status === 'ACTIVE').length

  // Mini sparklines cho 7 ngày gần nhất
  const entrySparkline: number[] = []
  const revenueSparkline: number[] = []
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(referenceDate)
    day.setDate(day.getDate() - offset)
    entrySparkline.push(state.sessions.filter((s) => isSameCalendarDay(s.entryTime, day)).length)
    revenueSparkline.push(
      state.payments
        .filter((p) => p.status === 'PAID' && p.paidAt && isSameCalendarDay(p.paidAt, day))
        .reduce((acc, p) => acc + p.amountVnd, 0),
    )
  }

  return {
    totalSlots,
    availableSlots,
    occupiedSlots,
    occupancyPercent,
    todayEntries,
    yesterdayEntries,
    entriesTrendPercent,
    todayRevenueVnd,
    yesterdayRevenueVnd,
    revenueTrendPercent,
    activeSessionsCount,
    entrySparkline,
    revenueSparkline,
  }
}

/**
 * Tính dữ liệu biểu đồ lưu lượng phương tiện (vào / ra) trực tiếp từ danh sách phiên gửi xe.
 */
export function deriveTrafficSeries(
  sessions: ParkingSession[],
  payments: PaymentRecord[],
  range: DateRangeFilter,
  referenceDate = new Date(),
): TrafficPoint[] {
  if (range === 'day') {
    const buckets = [
      { label: '00–04h', start: 0, end: 4 },
      { label: '04–08h', start: 4, end: 8 },
      { label: '08–12h', start: 8, end: 12 },
      { label: '12–16h', start: 12, end: 16 },
      { label: '16–20h', start: 16, end: 20 },
      { label: '20–24h', start: 20, end: 24 },
    ]
    return buckets.map((b) => {
      const incoming = sessions.filter((s) => {
        if (!isSameCalendarDay(s.entryTime, referenceDate)) return false
        const h = new Date(s.entryTime).getHours()
        return h >= b.start && h < b.end
      }).length
      const outgoing = sessions.filter((s) => {
        if (!s.exitTime || !isSameCalendarDay(s.exitTime, referenceDate)) return false
        const h = new Date(s.exitTime).getHours()
        return h >= b.start && h < b.end
      }).length
      const revenueVnd = payments
        .filter((p) => {
          if (p.status !== 'PAID' || !p.paidAt || !isSameCalendarDay(p.paidAt, referenceDate)) return false
          const h = new Date(p.paidAt).getHours()
          return h >= b.start && h < b.end
        })
        .reduce((sum, p) => sum + p.amountVnd, 0)
      return { label: b.label, incoming, outgoing, revenueVnd }
    })
  }

  if (range === 'week') {
    const dayLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']
    const points: TrafficPoint[] = []
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(referenceDate)
      d.setDate(d.getDate() - offset)
      const incoming = sessions.filter((s) => isSameCalendarDay(s.entryTime, d)).length
      const outgoing = sessions.filter((s) => s.exitTime && isSameCalendarDay(s.exitTime, d)).length
      const revenueVnd = payments
        .filter((p) => p.status === 'PAID' && p.paidAt && isSameCalendarDay(p.paidAt, d))
        .reduce((sum, p) => sum + p.amountVnd, 0)
      points.push({
        label: offset === 0 ? `${dayLabels[d.getDay()]} (Nay)` : dayLabels[d.getDay()],
        incoming,
        outgoing,
        revenueVnd,
      })
    }
    return points
  }

  // Month: 4 tuần gần nhất
  const weeks: TrafficPoint[] = []
  for (let w = 3; w >= 0; w--) {
    const end = new Date(referenceDate)
    end.setDate(end.getDate() - w * 7)
    end.setHours(23, 59, 59, 999)
    const start = new Date(end)
    start.setDate(start.getDate() - 6)
    start.setHours(0, 0, 0, 0)

    const incoming = sessions.filter((s) => {
      const t = new Date(s.entryTime).getTime()
      return t >= start.getTime() && t <= end.getTime()
    }).length
    const outgoing = sessions.filter((s) => {
      if (!s.exitTime) return false
      const t = new Date(s.exitTime).getTime()
      return t >= start.getTime() && t <= end.getTime()
    }).length
    const revenueVnd = payments
      .filter((p) => {
        if (p.status !== 'PAID' || !p.paidAt) return false
        const t = new Date(p.paidAt).getTime()
        return t >= start.getTime() && t <= end.getTime()
      })
      .reduce((sum, p) => sum + p.amountVnd, 0)

    weeks.push({
      label: w === 0 ? 'Tuần này' : `Tuần -${w}`,
      incoming,
      outgoing,
      revenueVnd,
    })
  }
  return weeks
}

/**
 * Bước 1 của luồng cổng chung: Nhận diện biển số và mở thanh chắn (chưa chốt phiên gửi xe!).
 * Bảo đảm toàn bộ ràng buộc nghiệp vụ:
 *  - Chỉ xử lý 1 xe tại cổng tại một thời điểm
 *  - Không tự mở cổng nếu thiết bị bắt buộc đang OFFLINE
 *  - Không cho xe vào khi bãi đầy (0/4 trống)
 *  - Không tạo phiên gửi xe đang hoạt động trùng lặp
 */
export function initiateGateRecognition(
  state: ParkingDomainState,
  params: {
    direction: GateDirection
    plateInput?: string
    forceFail?: boolean
    vehicleColor?: string
  },
): OperationResult {
  const nowIso = new Date().toISOString()
  const freeSlots = countFreeSlots(state)

  // Ràng buộc 1: Chỉ xử lý 1 xe tại cổng chung tại một thời điểm
  if (state.gate.stage !== 'IDLE') {
    return {
      ok: false,
      code: 'GATE_BUSY',
      message: 'Cổng chung đang xử lý một phương tiện khác. Vui lòng xác nhận xe qua cổng trước.',
      nextState: state,
    }
  }

  // Ràng buộc 2: Không tự động mở cổng khi thiết bị bắt buộc đang OFFLINE
  const offlineDevices = getOfflineRequiredDevices(state)
  if (offlineDevices.length > 0) {
    const names = offlineDevices.map((d) => d.name).join(', ')
    const nextState: ParkingDomainState = {
      ...state,
      lcd: buildLcdState('OFFLINE', freeSlots, state.slots.length),
      gate: {
        ...state.gate,
        lastError: `Thiết bị ngoại tuyến: ${names}`,
      },
      activities: pushActivity(state.activities, {
        type: 'DEVICE_DISCONNECTED',
        title: 'Từ chối mở cổng do thiết bị ngoại tuyến',
        description: `Không thể vận hành cổng tự động khi ${names} đang ngoại tuyến`,
        status: 'ERROR',
      }),
      notifications: pushNotification(state.notifications, {
        title: 'Không thể mở cổng tự động',
        message: `Thiết bị bắt buộc đang ngoại tuyến: ${names}`,
        severity: 'ERROR',
      }),
    }
    return {
      ok: false,
      code: 'DEVICE_OFFLINE',
      message: `Không thể tự động mở cổng vì thiết bị ngoại tuyến: ${names}.`,
      nextState,
    }
  }

  // Xử lý lỗi nhận diện biển số (mô phỏng)
  const rawPlate = params.plateInput?.trim() ?? ''
  const normalizedPlate = rawPlate ? normalizeLicensePlate(rawPlate) : ''
  const recognitionFailed = params.forceFail || (rawPlate !== '' && !isValidVnPlate(normalizedPlate))

  if (recognitionFailed) {
    const failLog: ALPRLog = {
      id: uid('AI'),
      licensePlate: null,
      confidence: 0.38,
      direction: params.direction,
      timestamp: nowIso,
      processingMs: 196,
      status: 'FAILED',
      errorReason: params.forceFail
        ? 'Mô phỏng lỗi nhận diện: ảnh mờ / lóa sáng trước camera cổng'
        : `Định dạng biển số "${rawPlate}" không hợp lệ`,
      isSimulated: true,
      vehicleColor: params.vehicleColor ?? '#64748B',
    }
    const nextState: ParkingDomainState = {
      ...state,
      alprLogs: [failLog, ...state.alprLogs],
      lcd: buildLcdState('PLATE_ERROR', freeSlots, state.slots.length),
      gate: {
        ...state.gate,
        lastError: failLog.errorReason ?? 'Nhận diện biển số thất bại',
      },
      activities: pushActivity(state.activities, {
        type: 'RECOGNITION_FAILED',
        title: 'Nhận diện biển số thất bại (DEMO)',
        description: failLog.errorReason ?? 'Không thể đọc biển số phương tiện tại cổng',
        status: 'WARNING',
      }),
      notifications: pushNotification(state.notifications, {
        title: 'Lỗi nhận diện biển số',
        message: failLog.errorReason ?? 'Không thể đọc biển số xe tại cổng.',
        severity: 'WARNING',
      }),
    }
    return {
      ok: false,
      code: 'PLATE_RECOGNITION_FAILED',
      message: failLog.errorReason ?? 'Nhận diện biển số thất bại.',
      nextState,
    }
  }

  // Chọn biển số phù hợp nếu không nhập tay
  const activePlates = new Set(
    state.sessions.filter((s) => s.status === 'ACTIVE').map((s) => s.licensePlate),
  )

  let targetPlate = normalizedPlate
  let vehicleColor = params.vehicleColor ?? '#334155'

  if (!targetPlate) {
    if (params.direction === 'EXIT') {
      const firstActive = state.sessions.find((s) => s.status === 'ACTIVE')
      if (!firstActive) {
        return {
          ok: false,
          code: 'ACTIVE_SESSION_NOT_FOUND',
          message: 'Hiện không có phương tiện nào đang đỗ trong bãi để mô phỏng xe ra.',
          nextState: state,
        }
      }
      targetPlate = firstActive.licensePlate
      const v = state.vehicles.find((item) => item.licensePlate === targetPlate)
      vehicleColor = v?.color ?? '#334155'
    } else {
      const candidate =
        DEMO_SAMPLE_PLATES.find((p) => !activePlates.has(p.plate)) ?? DEMO_SAMPLE_PLATES[0]
      targetPlate = candidate.plate
      vehicleColor = candidate.color
    }
  } else {
    const known = state.vehicles.find((v) => v.licensePlate === targetPlate)
    if (known) vehicleColor = known.color
  }

  const confidence = Number((0.945 + Math.random() * 0.045).toFixed(3))
  const processingMs = Math.floor(118 + Math.random() * 52)

  // Luồng XE VÀO
  if (params.direction === 'ENTRY') {
    // Ràng buộc 3: Không tạo phiên gửi xe đang hoạt động trùng lặp
    const duplicate = state.sessions.find(
      (s) => s.status === 'ACTIVE' && s.licensePlate === targetPlate,
    )
    if (duplicate) {
      const log: ALPRLog = {
        id: uid('AI'),
        licensePlate: targetPlate,
        confidence,
        direction: 'ENTRY',
        timestamp: nowIso,
        processingMs,
        status: 'FAILED',
        errorReason: `Biển số ${targetPlate} đã có phiên đang hoạt động tại vị trí ${duplicate.slotId}`,
        isSimulated: true,
        vehicleColor,
      }
      const nextState: ParkingDomainState = {
        ...state,
        alprLogs: [log, ...state.alprLogs],
        lcd: buildLcdState('PLATE_ERROR', freeSlots, state.slots.length),
        gate: {
          ...state.gate,
          lastError: log.errorReason ?? null,
        },
        activities: pushActivity(state.activities, {
          type: 'RECOGNITION_FAILED',
          title: 'Từ chối xe vào do trùng phiên hoạt động',
          description: `Biển số ${targetPlate} hiện đang ở trong bãi (${duplicate.slotId})`,
          licensePlate: targetPlate,
          slotId: duplicate.slotId,
          status: 'WARNING',
        }),
      }
      return {
        ok: false,
        code: 'DUPLICATE_ACTIVE_SESSION',
        message: `Biển số ${targetPlate} đã có phiên gửi xe đang hoạt động tại ${duplicate.slotId}.`,
        nextState,
      }
    }

    // Ràng buộc 4: Không cho xe vào khi bãi đỗ đã đầy
    const availableSlot = state.slots.find((s) => !s.occupied)
    if (!availableSlot) {
      const log: ALPRLog = {
        id: uid('AI'),
        licensePlate: targetPlate,
        confidence,
        direction: 'ENTRY',
        timestamp: nowIso,
        processingMs,
        status: 'SUCCESS',
        isSimulated: true,
        vehicleColor,
      }
      const nextState: ParkingDomainState = {
        ...state,
        alprLogs: [log, ...state.alprLogs],
        lcd: buildLcdState('FULL', 0, state.slots.length),
        gate: {
          ...state.gate,
          lastError: 'Bãi đỗ xe đã đầy (0/4). Không thể mở cổng.',
        },
        activities: pushActivity(state.activities, {
          type: 'PLATE_RECOGNIZED',
          title: 'Từ chối xe vào — Bãi đã đầy (0/4)',
          description: `Đã nhận diện ${targetPlate} nhưng không còn vị trí trống`,
          licensePlate: targetPlate,
          status: 'WARNING',
        }),
        notifications: pushNotification(state.notifications, {
          title: 'Bãi đỗ xe đã đầy (4/4)',
          message: `Từ chối mở cổng cho phương tiện ${targetPlate}.`,
          severity: 'WARNING',
        }),
      }
      return {
        ok: false,
        code: 'PARKING_FULL',
        message: 'Bãi đỗ xe đã đầy (0/4 vị trí trống). Không thể mở cổng cho xe vào.',
        nextState,
      }
    }

    // Hợp lệ -> Mở thanh chắn & đợi xác nhận xe đi qua cổng (chưa chốt session!)
    const aiLog: ALPRLog = {
      id: uid('AI'),
      licensePlate: targetPlate,
      confidence,
      direction: 'ENTRY',
      timestamp: nowIso,
      processingMs,
      status: 'SUCCESS',
      isSimulated: true,
      vehicleColor,
    }

    let activities = pushActivity(state.activities, {
      type: 'PLATE_RECOGNIZED',
      title: 'Nhận diện biển số xe vào (DEMO)',
      description: `Biển số ${targetPlate} (${(confidence * 100).toFixed(1)}%, ${processingMs}ms) — Gợi ý ${availableSlot.id}`,
      licensePlate: targetPlate,
      slotId: availableSlot.id,
      status: 'INFO',
    })
    activities = pushActivity(activities, {
      type: 'GATE_OPENED',
      title: 'Mở thanh chắn cho xe vào',
      description: `Servo 90° — Chờ cảm biến IR-G2 xác nhận xe ${targetPlate} đi qua cổng`,
      licensePlate: targetPlate,
      slotId: availableSlot.id,
      status: 'INFO',
    })

    const nextState: ParkingDomainState = {
      ...state,
      alprLogs: [aiLog, ...state.alprLogs],
      gate: {
        stage: 'GATE_OPEN_ENTRY',
        barrierOpen: true,
        entrySensorTriggered: true,
        safetySensorBlocked: true, // Xe đang tiến vào vùng cảm biến an toàn dưới thanh chắn
        pendingDirection: 'ENTRY',
        pendingPlate: targetPlate,
        pendingSlotId: availableSlot.id,
        pendingSessionId: null,
        pendingConfidence: confidence,
        pendingVehicleColor: vehicleColor,
        startedAt: nowIso,
        lastError: null,
      },
      lcd: buildLcdState('IN', freeSlots, state.slots.length, targetPlate),
      activities,
    }

    return {
      ok: true,
      message: `Đã nhận diện ${targetPlate} và mở cổng vào ${availableSlot.id}. Vui lòng xác nhận vùng an toàn thông thoáng để hoàn tất.`,
      nextState,
    }
  }

  // Luồng XE RA
  const activeSession = state.sessions.find(
    (s) => s.status === 'ACTIVE' && s.licensePlate === targetPlate,
  )
  if (!activeSession) {
    const log: ALPRLog = {
      id: uid('AI'),
      licensePlate: targetPlate,
      confidence,
      direction: 'EXIT',
      timestamp: nowIso,
      processingMs,
      status: 'FAILED',
      errorReason: `Không tìm thấy phiên gửi xe đang hoạt động cho biển số ${targetPlate}`,
      isSimulated: true,
      vehicleColor,
    }
    const nextState: ParkingDomainState = {
      ...state,
      alprLogs: [log, ...state.alprLogs],
      lcd: buildLcdState('PLATE_ERROR', freeSlots, state.slots.length),
      gate: {
        ...state.gate,
        lastError: log.errorReason ?? null,
      },
      activities: pushActivity(state.activities, {
        type: 'RECOGNITION_FAILED',
        title: 'Không tìm thấy phiên gửi xe khi ra',
        description: `Biển số ${targetPlate} không khớp với xe nào đang đỗ trong bãi`,
        licensePlate: targetPlate,
        status: 'WARNING',
      }),
    }
    return {
      ok: false,
      code: 'ACTIVE_SESSION_NOT_FOUND',
      message: `Không tìm thấy phiên gửi xe đang hoạt động cho biển số ${targetPlate}.`,
      nextState,
    }
  }

  const aiLog: ALPRLog = {
    id: uid('AI'),
    licensePlate: targetPlate,
    confidence,
    direction: 'EXIT',
    timestamp: nowIso,
    processingMs,
    status: 'SUCCESS',
    sessionId: activeSession.id,
    isSimulated: true,
    vehicleColor,
  }

  let activities = pushActivity(state.activities, {
    type: 'PLATE_RECOGNIZED',
    title: 'Nhận diện biển số xe ra (DEMO)',
    description: `Khớp phiên ${activeSession.id} (${activeSession.slotId}) — Độ tin cậy ${(confidence * 100).toFixed(1)}%`,
    licensePlate: targetPlate,
    slotId: activeSession.slotId,
    status: 'INFO',
  })
  activities = pushActivity(activities, {
    type: 'GATE_OPENED',
    title: 'Mở thanh chắn cho xe ra',
    description: `Servo 90° — Chờ xác nhận xe ${targetPlate} rời khỏi vùng an toàn cổng`,
    licensePlate: targetPlate,
    slotId: activeSession.slotId,
    status: 'INFO',
  })

  const nextState: ParkingDomainState = {
    ...state,
    alprLogs: [aiLog, ...state.alprLogs],
    gate: {
      stage: 'GATE_OPEN_EXIT',
      barrierOpen: true,
      entrySensorTriggered: true,
      safetySensorBlocked: true,
      pendingDirection: 'EXIT',
      pendingPlate: targetPlate,
      pendingSlotId: activeSession.slotId,
      pendingSessionId: activeSession.id,
      pendingConfidence: confidence,
      pendingVehicleColor: vehicleColor,
      startedAt: nowIso,
      lastError: null,
    },
    lcd: buildLcdState('OUT', freeSlots, state.slots.length, targetPlate),
    activities,
  }

  return {
    ok: true,
    message: `Đã khớp biển số ${targetPlate} (${activeSession.slotId}) và mở cổng ra. Chờ xác nhận xe qua cổng để hoàn tất thanh toán.`,
    nextState,
  }
}

/**
 * Cập nhật cảm biến an toàn vùng thanh chắn (IR-G2).
 */
export function setSafetySensorBlocked(
  state: ParkingDomainState,
  blocked: boolean,
): ParkingDomainState {
  return {
    ...state,
    gate: {
      ...state.gate,
      safetySensorBlocked: blocked,
      lastError: blocked ? state.gate.lastError : null,
    },
  }
}

/**
 * Bước 2: Xác nhận xe đã qua vùng an toàn -> đóng thanh chắn & chốt phiên gửi xe / thanh toán.
 * Ràng buộc: KHÔNG được đóng thanh chắn khi `safetySensorBlocked === true`!
 */
export function confirmVehiclePassage(
  state: ParkingDomainState,
  paymentMethod: PaymentMethod = 'SIMULATED_QR',
): OperationResult {
  const nowIso = new Date().toISOString()

  if (state.gate.stage !== 'GATE_OPEN_ENTRY' && state.gate.stage !== 'GATE_OPEN_EXIT') {
    return {
      ok: false,
      code: 'NO_PENDING_GATE_ACTION',
      message: 'Hiện không có phương tiện nào đang chờ xác nhận qua cổng.',
      nextState: state,
    }
  }

  // Ràng buộc an toàn cơ khí: không đóng thanh chắn khi vùng qua cổng chưa thông thoáng
  if (state.gate.safetySensorBlocked) {
    const nextState: ParkingDomainState = {
      ...state,
      gate: {
        ...state.gate,
        lastError: 'Cảm biến IR-G2 vẫn phát hiện vật cản dưới thanh chắn — từ chối hạ barrier!',
      },
      activities: pushActivity(state.activities, {
        type: 'GATE_OPENED',
        title: 'Giữ nguyên trạng thái mở barrier (An toàn)',
        description: 'Vùng an toàn IR-G2 chưa thông thoáng, hệ thống không cho phép đóng thanh chắn',
        licensePlate: state.gate.pendingPlate ?? undefined,
        status: 'WARNING',
      }),
    }
    return {
      ok: false,
      code: 'PASSAGE_NOT_CLEAR',
      message: 'Vùng an toàn dưới thanh chắn (IR-G2) chưa thông thoáng. Không thể đóng thanh chắn!',
      nextState,
    }
  }

  // CHỐT PHIÊN XE VÀO
  if (
    state.gate.stage === 'GATE_OPEN_ENTRY' &&
    state.gate.pendingPlate &&
    state.gate.pendingSlotId
  ) {
    const plate = state.gate.pendingPlate
    const slotId = state.gate.pendingSlotId
    const newSessionId = uid('SES')

    const newSession: ParkingSession = {
      id: newSessionId,
      licensePlate: plate,
      slotId,
      entryTime: nowIso,
      exitTime: null,
      durationMinutes: 1,
      feeVnd: state.settings.baseFeeVnd,
      status: 'ACTIVE',
      entryConfidence: state.gate.pendingConfidence,
    }

    // Đảm bảo xe tồn tại trong sổ đăng ký phương tiện
    const existsVehicle = state.vehicles.some((v) => v.licensePlate === plate)
    const nextVehicles = existsVehicle
      ? state.vehicles
      : [
          {
            id: uid('VEH'),
            licensePlate: plate,
            ownerName: 'Khách vãng lai',
            phone: 'Chưa cập nhật',
            vehicleType: 'CAR' as const,
            ticketType: 'VISITOR' as const,
            color: state.gate.pendingVehicleColor,
            createdAt: nowIso,
          },
          ...state.vehicles,
        ]

    const nextSlots = state.slots.map((s) =>
      s.id === slotId
        ? {
            ...s,
            occupied: true,
            activeSessionId: newSessionId,
            vehicleColor: state.gate.pendingVehicleColor,
            updatedAt: nowIso,
          }
        : s,
    )

    const nextFree = nextSlots.filter((s) => !s.occupied).length

    // Gắn sessionId vào bản ghi ALPR mới nhất
    const nextAlprLogs = state.alprLogs.map((l, idx) =>
      idx === 0 && l.licensePlate === plate ? { ...l, sessionId: newSessionId } : l,
    )

    let activities = pushActivity(state.activities, {
      type: 'GATE_CLOSED',
      title: 'Đã đóng thanh chắn cổng chung',
      description: `IR-G2 xác nhận thông thoáng — Servo trở về góc 0°`,
      licensePlate: plate,
      slotId,
      status: 'INFO',
    })
    activities = pushActivity(activities, {
      type: 'SLOT_CHANGED',
      title: `Vị trí ${slotId} chuyển trạng thái Có xe`,
      description: `Cảm biến vị trí xác nhận xe đã đỗ và liên kết phiên ${newSessionId}`,
      licensePlate: plate,
      slotId,
      status: 'INFO',
    })
    activities = pushActivity(activities, {
      type: 'VEHICLE_ENTRY',
      title: 'Hoàn tất xe vào bãi',
      description: `Phương tiện ${plate} bắt đầu phiên gửi xe ${newSessionId} tại ${slotId}`,
      licensePlate: plate,
      slotId,
      status: 'SUCCESS',
    })

    const nextState: ParkingDomainState = {
      ...state,
      slots: nextSlots,
      vehicles: nextVehicles,
      sessions: [newSession, ...state.sessions],
      alprLogs: nextAlprLogs,
      gate: {
        stage: 'IDLE',
        barrierOpen: false,
        entrySensorTriggered: false,
        safetySensorBlocked: false,
        pendingDirection: null,
        pendingPlate: null,
        pendingSlotId: null,
        pendingSessionId: null,
        pendingConfidence: 0,
        pendingVehicleColor: '#334155',
        startedAt: null,
        lastError: null,
      },
      lcd: buildLcdState('IN', nextFree, nextSlots.length, plate),
      activities,
      notifications: pushNotification(state.notifications, {
        title: `Xe ${plate} đã vào ${slotId}`,
        message: `Còn trống ${nextFree}/${nextSlots.length} vị trí.`,
        severity: 'SUCCESS',
      }),
    }

    return {
      ok: true,
      message: `Đã xác nhận xe ${plate} qua cổng vào ${slotId} và đóng thanh chắn an toàn.`,
      nextState,
    }
  }

  // CHỐT PHIÊN XE RA + TẠO GIAO DỊCH THANH TOÁN NHẤT QUÁN
  if (
    state.gate.stage === 'GATE_OPEN_EXIT' &&
    state.gate.pendingPlate &&
    state.gate.pendingSessionId
  ) {
    const plate = state.gate.pendingPlate
    const sessionId = state.gate.pendingSessionId
    const targetSession = state.sessions.find((s) => s.id === sessionId)
    if (!targetSession) {
      return {
        ok: false,
        code: 'ACTIVE_SESSION_NOT_FOUND',
        message: 'Không tìm thấy phiên gửi xe cần hoàn tất.',
        nextState: state,
      }
    }

    const { durationMinutes, feeVnd } = calculateParkingFee(
      targetSession.entryTime,
      nowIso,
      state,
      plate,
    )
    const paymentId = uid('PAY')

    const nextSessions = state.sessions.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            exitTime: nowIso,
            durationMinutes,
            feeVnd,
            status: 'COMPLETED' as const,
            exitConfidence: state.gate.pendingConfidence,
            paymentId,
          }
        : s,
    )

    const newPayment: PaymentRecord = {
      id: paymentId,
      sessionId,
      licensePlate: plate,
      slotId: targetSession.slotId,
      amountVnd: feeVnd,
      method: feeVnd === 0 ? 'MONTHLY_PASS' : paymentMethod,
      status: 'PAID',
      createdAt: nowIso,
      paidAt: nowIso,
    }

    const nextSlots = state.slots.map((s) =>
      s.id === targetSession.slotId
        ? {
            ...s,
            occupied: false,
            activeSessionId: null,
            updatedAt: nowIso,
          }
        : s,
    )

    const nextFree = nextSlots.filter((s) => !s.occupied).length

    let activities = pushActivity(state.activities, {
      type: 'GATE_CLOSED',
      title: 'Đã đóng thanh chắn sau khi xe ra',
      description: `IR-G2 xác nhận thông thoáng — Servo trở về góc 0°`,
      licensePlate: plate,
      slotId: targetSession.slotId,
      status: 'INFO',
    })
    activities = pushActivity(activities, {
      type: 'PAYMENT_COMPLETED',
      title: 'Hoàn tất thanh toán mô phỏng',
      description: `Thu phí ${feeVnd.toLocaleString('vi-VN')}đ cho phiên ${sessionId} (${durationMinutes} phút)`,
      licensePlate: plate,
      slotId: targetSession.slotId,
      status: 'SUCCESS',
    })
    activities = pushActivity(activities, {
      type: 'VEHICLE_EXIT',
      title: 'Hoàn tất xe rời bãi',
      description: `Phương tiện ${plate} đã rời khỏi vị trí ${targetSession.slotId} — Còn trống ${nextFree}/4`,
      licensePlate: plate,
      slotId: targetSession.slotId,
      status: 'SUCCESS',
    })

    const nextState: ParkingDomainState = {
      ...state,
      slots: nextSlots,
      sessions: nextSessions,
      payments: [newPayment, ...state.payments],
      gate: {
        stage: 'IDLE',
        barrierOpen: false,
        entrySensorTriggered: false,
        safetySensorBlocked: false,
        pendingDirection: null,
        pendingPlate: null,
        pendingSlotId: null,
        pendingSessionId: null,
        pendingConfidence: 0,
        pendingVehicleColor: '#334155',
        startedAt: null,
        lastError: null,
      },
      lcd: buildLcdState('OUT', nextFree, nextSlots.length, plate),
      activities,
      notifications: pushNotification(state.notifications, {
        title: `Xe ${plate} đã ra khỏi ${targetSession.slotId}`,
        message: `Phí gửi xe: ${feeVnd.toLocaleString('vi-VN')}đ (mô phỏng). Còn trống ${nextFree}/4.`,
        severity: 'SUCCESS',
      }),
    }

    return {
      ok: true,
      message: `Xe ${plate} đã ra khỏi ${targetSession.slotId}. Phí thu: ${feeVnd.toLocaleString('vi-VN')}đ.`,
      nextState,
    }
  }

  return {
    ok: false,
    code: 'NO_PENDING_GATE_ACTION',
    message: 'Trạng thái cổng không hợp lệ.',
    nextState: state,
  }
}

/**
 * Hủy tiến trình cổng nếu xe quay đầu trước khi đi qua thanh chắn (chỉ khi IR-G2 thông thoáng).
 */
export function cancelPendingGate(state: ParkingDomainState): OperationResult {
  if (state.gate.stage === 'IDLE') {
    return { ok: true, message: 'Cổng đang ở trạng thái chờ.', nextState: state }
  }
  if (state.gate.safetySensorBlocked) {
    return {
      ok: false,
      code: 'PASSAGE_NOT_CLEAR',
      message: 'Vùng an toàn IR-G2 đang có vật cản. Hãy giải phóng vùng an toàn trước khi đóng cổng.',
      nextState: state,
    }
  }
  const freeSlots = countFreeSlots(state)
  const nextState: ParkingDomainState = {
    ...state,
    gate: {
      stage: 'IDLE',
      barrierOpen: false,
      entrySensorTriggered: false,
      safetySensorBlocked: false,
      pendingDirection: null,
      pendingPlate: null,
      pendingSlotId: null,
      pendingSessionId: null,
      pendingConfidence: 0,
      pendingVehicleColor: '#334155',
      startedAt: null,
      lastError: null,
    },
    lcd: buildLcdState('READY', freeSlots, state.slots.length),
    activities: pushActivity(state.activities, {
      type: 'GATE_CLOSED',
      title: 'Đóng thanh chắn (hủy lượt qua cổng)',
      description: 'Phương tiện không đi qua cổng; không ghi nhận phiên gửi xe mới',
      licensePlate: state.gate.pendingPlate ?? undefined,
      status: 'INFO',
    }),
  }
  return {
    ok: true,
    message: 'Đã đóng cổng và hủy lượt chờ.',
    nextState,
  }
}

/**
 * Bật/tắt cảm biến hồng ngoại vị trí đỗ (IR-S1..S4).
 * Ràng buộc quan trọng: KHÔNG tự suy diễn biển số xe trực tiếp từ cảm biến IR!
 */
export function toggleSlotIrSensor(
  state: ParkingDomainState,
  slotId: SlotId,
): ParkingDomainState {
  const nowIso = new Date().toISOString()
  const target = state.slots.find((s) => s.id === slotId)
  if (!target) return state

  const nextOccupied = !target.occupied
  const nextSlots = state.slots.map((s) =>
    s.id === slotId
      ? {
          ...s,
          occupied: nextOccupied,
          // Khi bật IR thủ công mà chưa có phiên AI -> giữ activeSessionId = null (KHÔNG bịa biển số!)
          activeSessionId: nextOccupied ? s.activeSessionId : null,
          updatedAt: nowIso,
        }
      : s,
  )

  const freeSlots = nextSlots.filter((s) => !s.occupied).length
  const eventType: ActivityEventType = 'SLOT_CHANGED'

  return {
    ...state,
    slots: nextSlots,
    lcd: buildLcdState('READY', freeSlots, nextSlots.length),
    activities: pushActivity(state.activities, {
      type: eventType,
      title: `Cảm biến ${target.sensorId} (${slotId}): ${nextOccupied ? 'Phát hiện vật thể' : 'Trống'}`,
      description: nextOccupied
        ? 'Cảm biến IR chỉ xác nhận vật lý có xe, không suy diễn biển số khi chưa quét Camera AI'
        : `Vị trí ${slotId} đã trở về trạng thái trống`,
      slotId,
      status: 'INFO',
    }),
  }
}

/**
 * Cập nhật trạng thái thiết bị trong Simulation Mode.
 */
export function updateDeviceStatus(
  state: ParkingDomainState,
  deviceId: DeviceId,
  status: DeviceStatus,
): ParkingDomainState {
  const nowIso = new Date().toISOString()
  const target = state.devices.find((d) => d.id === deviceId)
  if (!target) return state

  const nextDevices = state.devices.map((d) =>
    d.id === deviceId ? { ...d, status, lastSyncAt: nowIso } : d,
  )

  const nextSlots =
    deviceId === 'ir_slots'
      ? state.slots.map((s) => ({ ...s, sensorStatus: status }))
      : state.slots

  const offlineRequired = nextDevices.filter((d) => d.requiredForGate && d.status === 'OFFLINE')
  const freeSlots = nextSlots.filter((s) => !s.occupied).length

  let nextLcd = state.lcd
  if (offlineRequired.length > 0 || deviceId === 'esp32' && status === 'OFFLINE') {
    nextLcd = buildLcdState('OFFLINE', freeSlots, nextSlots.length)
  } else if (state.lcd.mode === 'OFFLINE') {
    nextLcd = buildLcdState('READY', freeSlots, nextSlots.length)
  }

  return {
    ...state,
    devices: nextDevices,
    slots: nextSlots,
    lcd: nextLcd,
    activities: pushActivity(state.activities, {
      type: 'DEVICE_DISCONNECTED',
      title:
        status === 'ONLINE'
          ? `Thiết bị ${target.name} đã trực tuyến trở lại`
          : `Thiết bị ${target.name} chuyển trạng thái ${status}`,
      description:
        status === 'OFFLINE' && target.requiredForGate
          ? 'Cổng tự động sẽ bị khóa an toàn cho đến khi thiết bị hoạt động trở lại'
          : `Đồng bộ trạng thái mô phỏng lúc ${new Date(nowIso).toLocaleTimeString('vi-VN')}`,
      status: status === 'OFFLINE' ? 'ERROR' : status === 'WARNING' ? 'WARNING' : 'SUCCESS',
    }),
    notifications:
      status === 'OFFLINE'
        ? pushNotification(state.notifications, {
            title: `Mất kết nối ${target.name}`,
            message: target.requiredForGate
              ? 'Hệ thống đã tạm khóa tự động mở cổng để đảm bảo an toàn.'
              : 'Vui lòng kiểm tra kết nối thiết bị.',
            severity: 'ERROR',
          })
        : state.notifications,
  }
}
