export type SlotId = 'A01' | 'A02' | 'A03' | 'A04'

export type DeviceStatus = 'ONLINE' | 'OFFLINE' | 'WARNING'

export type DeviceId =
  | 'esp32'
  | 'camera_ai'
  | 'ir_slots'
  | 'ir_gate'
  | 'servo_barrier'
  | 'lcd_1602'
  | 'backend_api'
  | 'websocket'

export type GateDirection = 'ENTRY' | 'EXIT'

export type GateStage =
  | 'IDLE'
  | 'SCANNING'
  | 'GATE_OPEN_ENTRY'
  | 'GATE_OPEN_EXIT'

export type SessionStatus = 'ACTIVE' | 'COMPLETED'

export type PaymentStatus = 'PAID' | 'PENDING'

export type PaymentMethod = 'SIMULATED_QR' | 'CASH' | 'MONTHLY_PASS'

export type RecognitionStatus = 'SUCCESS' | 'FAILED' | 'NEEDS_REVIEW'

export type DateRangeFilter = 'day' | 'week' | 'month'

export type UserRole = 'ADMIN' | 'STAFF' | 'OPERATOR' | 'VIEWER'

export type ActivityEventType =
  | 'VEHICLE_ENTRY'
  | 'VEHICLE_EXIT'
  | 'PLATE_RECOGNIZED'
  | 'RECOGNITION_FAILED'
  | 'GATE_OPENED'
  | 'GATE_CLOSED'
  | 'SLOT_CHANGED'
  | 'DEVICE_DISCONNECTED'
  | 'PAYMENT_COMPLETED'
  | 'PRICING_UPDATED'
  | 'DEVICE_UPDATED'
  | 'VEHICLE_REGISTERED'
  | 'RECOGNITION_REVIEW_REQUIRED'
  | 'USER_ROLE_UPDATED'
  | 'DEMO_DATA_SEEDED'
  | 'DEMO_DATA_CLEARED'
  | 'LEGACY_IMPORTED'

export interface ParkingSlot {
  id: SlotId
  label: string
  sensorId: string
  occupied: boolean
  sensorStatus: DeviceStatus
  /** Session ID liên kết từ quá trình Camera AI check-in (KHÔNG suy diễn từ IR) */
  activeSessionId: string | null
  /** Màu minh họa xe trong chế độ 2D */
  vehicleColor: string
  updatedAt: string
}

export interface Vehicle {
  id: string
  licensePlate: string
  ownerName: string
  phone: string
  vehicleType: 'CAR' | 'SUV' | 'EV'
  ticketType: 'VISITOR' | 'MONTHLY'
  color: string
  notes?: string
  createdAt: string
}

export interface ParkingSession {
  id: string
  licensePlate: string
  slotId: SlotId
  entryTime: string
  exitTime: string | null
  durationMinutes: number
  feeVnd: number
  status: SessionStatus
  entryConfidence: number
  exitConfidence?: number
  paymentId?: string
}

export interface ALPRLog {
  id: string
  licensePlate: string | null
  confidence: number
  direction: GateDirection
  timestamp: string
  processingMs: number
  status: RecognitionStatus
  errorReason?: string
  sessionId?: string
  isSimulated: boolean
  vehicleColor: string
}

export interface PaymentRecord {
  id: string
  sessionId: string
  licensePlate: string
  slotId: SlotId
  amountVnd: number
  method: PaymentMethod
  status: PaymentStatus
  createdAt: string
  paidAt: string | null
}

export interface DeviceInfo {
  id: DeviceId
  name: string
  category: 'CONTROLLER' | 'VISION' | 'SENSOR' | 'ACTUATOR' | 'DISPLAY' | 'NETWORK'
  status: DeviceStatus
  detail: string
  gpioOrEndpoint: string
  requiredForGate: boolean
  lastSyncAt: string | null
  isSimulated: boolean
}

export interface ActivityLog {
  id: string
  type: ActivityEventType
  title: string
  description: string
  licensePlate?: string
  slotId?: SlotId
  timestamp: string
  status: 'SUCCESS' | 'WARNING' | 'ERROR' | 'INFO'
  metadata?: Record<string, string | number | boolean>
}

export interface NotificationItem {
  id: string
  title: string
  message: string
  timestamp: string
  severity: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS'
  read: boolean
}

export interface GateProcessState {
  /** Persistent server event ID for passage confirmation in real API mode. */
  eventId?: string | null
  recognitionId?: string | null
  needsManualReview?: boolean
  stage: GateStage
  barrierOpen: boolean
  /** Cảm biến cổng trước thanh chắn (IR-G1) */
  entrySensorTriggered: boolean
  /** Cảm biến vùng an toàn dưới/sau thanh chắn (IR-G2) — true nghĩa là chưa thông thoáng */
  safetySensorBlocked: boolean
  /** Xe đang chờ xác nhận đi qua cổng (chưa chốt phiên gửi xe) */
  pendingDirection: GateDirection | null
  pendingPlate: string | null
  pendingSlotId: SlotId | null
  pendingSessionId: string | null
  pendingConfidence: number
  pendingVehicleColor: string
  startedAt: string | null
  lastError: string | null
}

export interface LCDState {
  line1: string
  line2: string
  mode:
    | 'READY'
    | 'IN'
    | 'OUT'
    | 'SCANNING'
    | 'FULL'
    | 'PLATE_ERROR'
    | 'OFFLINE'
  updatedAt: string
}

export interface UserAccount {
  id: string
  fullName: string
  email: string
  role: UserRole
  avatarInitials: string
  status: 'ACTIVE' | 'INACTIVE'
  lastLoginAt: string | null
}

export interface PricingSettings {
  baseFeeVnd: number
  hourlyFeeVnd: number
  monthlyFreeExit: boolean
  autoSimulatePassageDelayMs: number
  simulationMode: boolean
  apiBaseUrl: string
  wsUrl: string
}

export interface ParkingDomainState {
  syncedAt?: string | null
  slots: ParkingSlot[]
  vehicles: Vehicle[]
  sessions: ParkingSession[]
  alprLogs: ALPRLog[]
  payments: PaymentRecord[]
  devices: DeviceInfo[]
  activities: ActivityLog[]
  notifications: NotificationItem[]
  gate: GateProcessState
  lcd: LCDState
  settings: PricingSettings
  users: UserAccount[]
}

export interface OperationResult {
  ok: boolean
  code?:
    | 'GATE_BUSY'
    | 'PARKING_FULL'
    | 'DUPLICATE_ACTIVE_SESSION'
    | 'DEVICE_OFFLINE'
    | 'PASSAGE_NOT_CLEAR'
    | 'PLATE_RECOGNITION_FAILED'
    | 'ACTIVE_SESSION_NOT_FOUND'
    | 'NO_PENDING_GATE_ACTION'
  message: string
  nextState: ParkingDomainState
}
