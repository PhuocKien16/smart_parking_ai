import { buildLcdState } from './lcdUtils'
import type {
  ActivityLog,
  ALPRLog,
  DeviceInfo,
  NotificationItem,
  ParkingDomainState,
  ParkingSession,
  ParkingSlot,
  PaymentRecord,
  SlotId,
  UserAccount,
  Vehicle,
} from './types'

const SLOT_IDS: SlotId[] = ['A01', 'A02', 'A03', 'A04']

function makeIsoOffset(daysAgo: number, hours: number, minutes: number): string {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hours, minutes, 0, 0)
  // Không để timestamp vượt quá thời điểm hiện tại trong ngày hôm nay
  if (daysAgo === 0 && d.getTime() > Date.now() - 60_000) {
    return new Date(Date.now() - Math.max(2, minutes) * 60_000).toISOString()
  }
  return d.toISOString()
}

export function createInitialDomainState(): ParkingDomainState {
  const nowIso = new Date().toISOString()

  const vehicles: Vehicle[] = [
    {
      id: 'VEH-01',
      licensePlate: '51A-123.45',
      ownerName: 'Nguyễn Minh Quân',
      phone: '0903 456 781',
      vehicleType: 'CAR',
      ticketType: 'VISITOR',
      color: '#334155',
      notes: 'Khách thường xuyên khung giờ sáng',
      createdAt: makeIsoOffset(14, 8, 15),
    },
    {
      id: 'VEH-02',
      licensePlate: '30E-684.22',
      ownerName: 'Trần Thị Hải Yến',
      phone: '0918 224 910',
      vehicleType: 'SUV',
      ticketType: 'MONTHLY',
      color: '#2563EB',
      notes: 'Vé tháng khu A',
      createdAt: makeIsoOffset(20, 9, 0),
    },
    {
      id: 'VEH-03',
      licensePlate: '51G-889.10',
      ownerName: 'Lê Hoàng Phúc',
      phone: '0987 654 321',
      vehicleType: 'EV',
      ticketType: 'VISITOR',
      color: '#059669',
      createdAt: makeIsoOffset(10, 10, 30),
    },
    {
      id: 'VEH-04',
      licensePlate: '43A-512.79',
      ownerName: 'Phạm Quốc Bảo',
      phone: '0935 112 889',
      vehicleType: 'CAR',
      ticketType: 'VISITOR',
      color: '#475569',
      createdAt: makeIsoOffset(9, 11, 20),
    },
    {
      id: 'VEH-05',
      licensePlate: '51K-345.67',
      ownerName: 'Võ Thảo Vy',
      phone: '0971 330 442',
      vehicleType: 'CAR',
      ticketType: 'MONTHLY',
      color: '#0284C7',
      createdAt: makeIsoOffset(18, 14, 0),
    },
    {
      id: 'VEH-06',
      licensePlate: '29A-771.09',
      ownerName: 'Đặng Tuấn Kiệt',
      phone: '0909 881 203',
      vehicleType: 'SUV',
      ticketType: 'VISITOR',
      color: '#1E293B',
      createdAt: makeIsoOffset(6, 15, 10),
    },
  ]

  const sessions: ParkingSession[] = []
  const payments: PaymentRecord[] = []

  // Tạo dữ liệu lịch sử 6 ngày trước (nhất quán 100% giữa session và payment)
  const pastDayCounts = [18, 25, 20, 27, 22, 26] // 6 ngày trước -> hôm qua
  const poolPlates = ['51G-889.10', '43A-512.79', '51K-345.67', '29A-771.09', '51H-204.88', '51A-123.45']
  let seq = 1

  pastDayCounts.forEach((count, idx) => {
    const daysAgo = pastDayCounts.length - idx
    for (let i = 0; i < count; i++) {
      const id = `SES-H-${String(seq).padStart(3, '0')}`
      const payId = `PAY-H-${String(seq).padStart(3, '0')}`
      const plate = poolPlates[(seq + i) % poolPlates.length]
      const slotId = SLOT_IDS[i % 4]
      const startHour = 7 + (i % 12)
      const duration = 35 + ((i * 17) % 85)
      const fee = 5000
      const entryTime = makeIsoOffset(daysAgo, startHour, (i * 7) % 50)
      const exitTime = new Date(new Date(entryTime).getTime() + duration * 60_000).toISOString()

      sessions.push({
        id,
        licensePlate: plate,
        slotId,
        entryTime,
        exitTime,
        durationMinutes: duration,
        feeVnd: fee,
        status: 'COMPLETED',
        entryConfidence: 0.94 + ((i % 5) * 0.01),
        exitConfidence: 0.95 + ((i % 4) * 0.01),
        paymentId: payId,
      })

      payments.push({
        id: payId,
        sessionId: id,
        licensePlate: plate,
        slotId,
        amountVnd: fee,
        method: i % 3 === 0 ? 'CASH' : 'SIMULATED_QR',
        status: 'PAID',
        createdAt: exitTime,
        paidAt: exitTime,
      })
      seq++
    }
  })

  // Tạo dữ liệu HÔM NAY: 26 lượt đã ra + 2 lượt đang đỗ = 28 lượt xe hôm nay
  // Tổng doanh thu hôm nay từ 26 lượt đã thanh toán = 140.000đ (24 lượt * 5.000đ + 2 lượt * 10.000đ)
  const todayCompletedCount = 26
  const nowMs = Date.now()
  const startOfToday = new Date()
  startOfToday.setHours(0, 1, 0, 0)
  const startMs = startOfToday.getTime()
  const elapsedTodayMs = Math.max(todayCompletedCount * 60_000, nowMs - startMs)

  for (let i = 0; i < todayCompletedCount; i++) {
    const id = `SES-T-${String(i + 1).padStart(3, '0')}`
    const payId = `PAY-T-${String(i + 1).padStart(3, '0')}`
    const plate = poolPlates[i % poolPlates.length]
    const slotId = SLOT_IDS[i % 4]
    const fee = i < 2 ? 10000 : 5000 // 2*10.000 + 24*5.000 = 140.000đ
    const duration = i < 2 ? 125 : 42 + ((i * 9) % 45)
    // Phân bổ đều trong khoảng thời gian đã trôi qua hôm nay (luôn thuộc đúng ngày hôm nay kể cả lúc 00:xx)
    const ratio = (i + 1) / (todayCompletedCount + 2)
    const exitMs = Math.min(nowMs - 60_000, Math.round(startMs + elapsedTodayMs * ratio))
    const entryMs = Math.max(startMs, exitMs - Math.min(duration * 60_000, Math.max(60_000, exitMs - startMs)))
    const safeEntry = new Date(entryMs)
    const safeExit = new Date(Math.max(entryMs + 30_000, exitMs))

    sessions.push({
      id,
      licensePlate: plate,
      slotId,
      entryTime: safeEntry.toISOString(),
      exitTime: safeExit.toISOString(),
      durationMinutes: duration,
      feeVnd: fee,
      status: 'COMPLETED',
      entryConfidence: Number((0.93 + ((i % 6) * 0.01)).toFixed(3)),
      exitConfidence: Number((0.94 + ((i % 5) * 0.01)).toFixed(3)),
      paymentId: payId,
    })

    payments.push({
      id: payId,
      sessionId: id,
      licensePlate: plate,
      slotId,
      amountVnd: fee,
      method: i % 4 === 0 ? 'CASH' : 'SIMULATED_QR',
      status: 'PAID',
      createdAt: safeExit.toISOString(),
      paidAt: safeExit.toISOString(),
    })
  }

  // 2 phiên đang hoạt động khớp với ảnh tham chiếu: A01 (51A-123.45) & A03 (30E-684.22)
  const activeSession1Entry = new Date(Math.max(startMs + 60_000, nowMs - 48 * 60_000)).toISOString()
  const activeSession2Entry = new Date(Math.max(startMs + 120_000, nowMs - 22 * 60_000)).toISOString()

  const activeSessionA01: ParkingSession = {
    id: 'SES-ACT-001',
    licensePlate: '51A-123.45',
    slotId: 'A01',
    entryTime: activeSession1Entry,
    exitTime: null,
    durationMinutes: 48,
    feeVnd: 5000,
    status: 'ACTIVE',
    entryConfidence: 0.982,
  }

  const activeSessionA03: ParkingSession = {
    id: 'SES-ACT-002',
    licensePlate: '30E-684.22',
    slotId: 'A03',
    entryTime: activeSession2Entry,
    exitTime: null,
    durationMinutes: 22,
    feeVnd: 5000,
    status: 'ACTIVE',
    entryConfidence: 0.967,
  }

  sessions.push(activeSessionA03, activeSessionA01)

  const slots: ParkingSlot[] = [
    {
      id: 'A01',
      label: 'Vị trí A01',
      sensorId: 'IR-S1',
      occupied: true,
      sensorStatus: 'ONLINE',
      activeSessionId: activeSessionA01.id,
      vehicleColor: '#334155',
      updatedAt: activeSession1Entry,
    },
    {
      id: 'A02',
      label: 'Vị trí A02',
      sensorId: 'IR-S2',
      occupied: false,
      sensorStatus: 'ONLINE',
      activeSessionId: null,
      vehicleColor: '#059669',
      updatedAt: nowIso,
    },
    {
      id: 'A03',
      label: 'Vị trí A03',
      sensorId: 'IR-S3',
      occupied: true,
      sensorStatus: 'ONLINE',
      activeSessionId: activeSessionA03.id,
      vehicleColor: '#2563EB',
      updatedAt: activeSession2Entry,
    },
    {
      id: 'A04',
      label: 'Vị trí A04',
      sensorId: 'IR-S4',
      occupied: false,
      sensorStatus: 'ONLINE',
      activeSessionId: null,
      vehicleColor: '#475569',
      updatedAt: nowIso,
    },
  ]

  const alprLogs: ALPRLog[] = [
    {
      id: 'AI-LOG-005',
      licensePlate: '51A-123.45',
      confidence: 0.982,
      direction: 'ENTRY',
      timestamp: new Date(nowMs - 4 * 60_000).toISOString(),
      processingMs: 142,
      status: 'SUCCESS',
      sessionId: activeSessionA01.id,
      isSimulated: true,
      vehicleColor: '#334155',
    },
    {
      id: 'AI-LOG-004',
      licensePlate: '30E-684.22',
      confidence: 0.967,
      direction: 'ENTRY',
      timestamp: activeSession2Entry,
      processingMs: 158,
      status: 'SUCCESS',
      sessionId: activeSessionA03.id,
      isSimulated: true,
      vehicleColor: '#2563EB',
    },
    {
      id: 'AI-LOG-003',
      licensePlate: '51G-889.10',
      confidence: 0.954,
      direction: 'EXIT',
      timestamp: new Date(nowMs - 34 * 60_000).toISOString(),
      processingMs: 164,
      status: 'SUCCESS',
      sessionId: 'SES-T-026',
      isSimulated: true,
      vehicleColor: '#059669',
    },
    {
      id: 'AI-LOG-002',
      licensePlate: null,
      confidence: 0.41,
      direction: 'ENTRY',
      timestamp: new Date(nowMs - 55 * 60_000).toISOString(),
      processingMs: 215,
      status: 'FAILED',
      errorReason: 'Biển số bị lóa sáng hoặc lệch góc camera (mô phỏng)',
      isSimulated: true,
      vehicleColor: '#64748B',
    },
    {
      id: 'AI-LOG-001',
      licensePlate: '43A-512.79',
      confidence: 0.941,
      direction: 'EXIT',
      timestamp: new Date(nowMs - 72 * 60_000).toISOString(),
      processingMs: 149,
      status: 'SUCCESS',
      sessionId: 'SES-T-025',
      isSimulated: true,
      vehicleColor: '#475569',
    },
  ]

  const devices: DeviceInfo[] = [
    {
      id: 'esp32',
      name: 'ESP32',
      category: 'CONTROLLER',
      status: 'ONLINE',
      detail: 'Vi điều khiển trung tâm ESP32 DevKit V1 (Simulation Mode)',
      gpioOrEndpoint: 'WiFi 2.4GHz • Mô phỏng',
      requiredForGate: true,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'camera_ai',
      name: 'Camera AI',
      category: 'VISION',
      status: 'ONLINE',
      detail: 'Webcam ANPR cổng chung (Chế độ DEMO mô phỏng)',
      gpioOrEndpoint: '1280×720 • DEMO',
      requiredForGate: true,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'ir_slots',
      name: '4 cảm biến vị trí',
      category: 'SENSOR',
      status: 'ONLINE',
      detail: 'IR-S1 (A01), IR-S2 (A02), IR-S3 (A03), IR-S4 (A04)',
      gpioOrEndpoint: 'GPIO 25, 26, 27, 14',
      requiredForGate: false,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'ir_gate',
      name: '2 cảm biến cổng',
      category: 'SENSOR',
      status: 'ONLINE',
      detail: 'IR-G1 (trước cổng vào/ra) & IR-G2 (an toàn dưới barrier)',
      gpioOrEndpoint: 'GPIO 32, GPIO 33',
      requiredForGate: true,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'servo_barrier',
      name: 'Thanh chắn Servo',
      category: 'ACTUATOR',
      status: 'ONLINE',
      detail: '1 Servo cổng chung vào/ra (0° Đóng / 90° Mở)',
      gpioOrEndpoint: 'GPIO 13 (PWM 50Hz)',
      requiredForGate: true,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'lcd_1602',
      name: 'Màn hình LCD 1602',
      category: 'DISPLAY',
      status: 'ONLINE',
      detail: 'LCD 1602 I2C hiển thị 2 dòng × 16 ký tự tại cổng',
      gpioOrEndpoint: 'I2C 0x27 (GPIO 21/22)',
      requiredForGate: false,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'backend_api',
      name: 'Backend FastAPI',
      category: 'NETWORK',
      status: 'ONLINE',
      detail: 'Mock API Adapter sẵn sàng chuyển sang FastAPI :8888',
      gpioOrEndpoint: 'http://localhost:8888',
      requiredForGate: false,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
    {
      id: 'websocket',
      name: 'Kết nối WebSocket',
      category: 'NETWORK',
      status: 'ONLINE',
      detail: 'Kênh đẩy sự kiện thời gian thực (chế độ mô phỏng cục bộ)',
      gpioOrEndpoint: 'ws://localhost:8888/ws',
      requiredForGate: false,
      lastSyncAt: nowIso,
      isSimulated: true,
    },
  ]

  const activities: ActivityLog[] = [
    {
      id: 'ACT-008',
      type: 'VEHICLE_ENTRY',
      title: 'Xe vào bãi thành công',
      description: 'Đã xác nhận xe qua cổng chung và đỗ vào vị trí A01',
      licensePlate: '51A-123.45',
      slotId: 'A01',
      timestamp: new Date(nowMs - 4 * 60_000).toISOString(),
      status: 'SUCCESS',
    },
    {
      id: 'ACT-007',
      type: 'PLATE_RECOGNIZED',
      title: 'Nhận diện biển số (DEMO)',
      description: 'Camera AI nhận diện biển số 51A-123.45 (98.2%, 142ms)',
      licensePlate: '51A-123.45',
      timestamp: new Date(nowMs - 4 * 60_000 - 15_000).toISOString(),
      status: 'INFO',
    },
    {
      id: 'ACT-006',
      type: 'GATE_CLOSED',
      title: 'Đã đóng thanh chắn cổng chung',
      description: 'Cảm biến IR-G2 xác nhận vùng an toàn thông thoáng',
      licensePlate: '30E-684.22',
      timestamp: new Date(nowMs - 21 * 60_000).toISOString(),
      status: 'INFO',
    },
    {
      id: 'ACT-005',
      type: 'SLOT_CHANGED',
      title: 'Cập nhật cảm biến vị trí A03',
      description: 'Cảm biến IR-S3 phát hiện có phương tiện tại vị trí A03',
      licensePlate: '30E-684.22',
      slotId: 'A03',
      timestamp: activeSession2Entry,
      status: 'INFO',
    },
    {
      id: 'ACT-004',
      type: 'PAYMENT_COMPLETED',
      title: 'Hoàn tất thanh toán mô phỏng',
      description: 'Thu phí lượt gửi xe 5.000đ qua QR mô phỏng cho phiên SES-T-026',
      licensePlate: '51G-889.10',
      slotId: 'A02',
      timestamp: new Date(nowMs - 34 * 60_000).toISOString(),
      status: 'SUCCESS',
    },
    {
      id: 'ACT-003',
      type: 'VEHICLE_EXIT',
      title: 'Xe rời bãi thành công',
      description: 'Phương tiện 51G-889.10 đã qua cổng chung và giải phóng vị trí A02',
      licensePlate: '51G-889.10',
      slotId: 'A02',
      timestamp: new Date(nowMs - 34 * 60_000 - 10_000).toISOString(),
      status: 'SUCCESS',
    },
    {
      id: 'ACT-002',
      type: 'RECOGNITION_FAILED',
      title: 'Lỗi nhận diện biển số',
      description: 'Độ tin cậy 41% — yêu cầu xe căn chỉnh lại trước camera cổng',
      timestamp: new Date(nowMs - 55 * 60_000).toISOString(),
      status: 'WARNING',
    },
    {
      id: 'ACT-001',
      type: 'GATE_OPENED',
      title: 'Mở thanh chắn cổng chung',
      description: 'Mở Servo 90° cho xe 43A-512.79 ra khỏi bãi',
      licensePlate: '43A-512.79',
      timestamp: new Date(nowMs - 72 * 60_000).toISOString(),
      status: 'INFO',
    },
  ]

  const notifications: NotificationItem[] = [
    {
      id: 'NOTI-1',
      title: 'Xe 51A-123.45 đã vào vị trí A01',
      message: 'Nhận diện mô phỏng thành công (98.2%), còn trống 2/4 vị trí.',
      timestamp: new Date(nowMs - 4 * 60_000).toISOString(),
      severity: 'SUCCESS',
      read: false,
    },
    {
      id: 'NOTI-2',
      title: 'Cảnh báo nhận diện biển số thất bại',
      message: 'Lượt quét lúc trước đạt độ tin cậy thấp (41%), hệ thống giữ nguyên trạng thái đóng cổng.',
      timestamp: new Date(nowMs - 55 * 60_000).toISOString(),
      severity: 'WARNING',
      read: false,
    },
    {
      id: 'NOTI-3',
      title: 'Hệ thống đang chạy Simulation Mode',
      message: 'Dữ liệu thiết bị và Camera AI đang ở chế độ mô phỏng. Sẵn sàng tích hợp FastAPI cổng 8888.',
      timestamp: new Date(nowMs - 120 * 60_000).toISOString(),
      severity: 'INFO',
      read: true,
    },
  ]

  const users: UserAccount[] = [
    {
      id: 'USR-01',
      fullName: 'Quản trị viên Hệ thống',
      email: 'admin@smartparking.vn',
      role: 'ADMIN',
      avatarInitials: 'AD',
      status: 'ACTIVE',
      lastLoginAt: nowIso,
    },
    {
      id: 'USR-02',
      fullName: 'Nguyễn Văn Vận Hành',
      email: 'operator@smartparking.vn',
      role: 'OPERATOR',
      avatarInitials: 'OP',
      status: 'ACTIVE',
      lastLoginAt: makeIsoOffset(0, 8, 10),
    },
    {
      id: 'USR-03',
      fullName: 'Trần Minh Giám Sát',
      email: 'viewer@smartparking.vn',
      role: 'VIEWER',
      avatarInitials: 'GS',
      status: 'ACTIVE',
      lastLoginAt: makeIsoOffset(1, 16, 45),
    },
  ]

  return {
    slots,
    vehicles,
    sessions,
    alprLogs,
    payments,
    devices,
    activities,
    notifications,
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
    lcd: buildLcdState('IN', 2, 4, '51A-123.45'),
    settings: {
      baseFeeVnd: 5000,
      hourlyFeeVnd: 5000,
      monthlyFreeExit: true,
      autoSimulatePassageDelayMs: 2200,
      simulationMode: (import.meta.env?.VITE_USE_MOCK ?? 'true') !== 'false',
      apiBaseUrl: import.meta.env?.VITE_API_BASE_URL ?? 'http://localhost:8888',
      wsUrl: import.meta.env?.VITE_WS_URL ?? 'ws://localhost:8888/ws',
    },
    users,
  }
}
