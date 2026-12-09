import { describe, expect, it } from 'vitest'
import { buildLcdState, formatLcdLine } from '../lcdUtils'
import {
  cancelPendingGate,
  confirmVehiclePassage,
  deriveKpiSummary,
  deriveTrafficSeries,
  initiateGateRecognition,
  setSafetySensorBlocked,
  toggleSlotIrSensor,
  updateDeviceStatus,
} from '../parkingEngine'
import { createInitialDomainState } from '../seedData'

describe('Smart Parking AI — Business Logic & Invariants', () => {
  it('luôn giữ đúng 4 vị trí đỗ xe A01–A04 và KPI nhất quán với dữ liệu gốc', () => {
    const state = createInitialDomainState()
    expect(state.slots.map((s) => s.id)).toEqual(['A01', 'A02', 'A03', 'A04'])

    const kpi = deriveKpiSummary(state)
    expect(kpi.totalSlots).toBe(4)
    expect(kpi.availableSlots).toBe(2)
    expect(kpi.occupiedSlots).toBe(2)
    expect(kpi.todayEntries).toBe(28)
    expect(kpi.todayRevenueVnd).toBe(140000)

    const traffic = deriveTrafficSeries(state.sessions, state.payments, 'week')
    expect(traffic).toHaveLength(7)
    expect(traffic[traffic.length - 1].incoming).toBe(28)
  })

  it('không cho phép xử lý đồng thời 2 phương tiện tại cổng chung', () => {
    const state = createInitialDomainState()
    const first = initiateGateRecognition(state, {
      direction: 'ENTRY',
      plateInput: '51G-889.10',
    })
    expect(first.ok).toBe(true)
    expect(first.nextState.gate.stage).toBe('GATE_OPEN_ENTRY')

    const second = initiateGateRecognition(first.nextState, {
      direction: 'ENTRY',
      plateInput: '43A-512.79',
    })
    expect(second.ok).toBe(false)
    expect(second.code).toBe('GATE_BUSY')
  })

  it('không chốt phiên gửi xe trước khi xác nhận phương tiện đi qua cổng và vùng an toàn thông thoáng', () => {
    const state = createInitialDomainState()
    const initialSessionsCount = state.sessions.length

    const opened = initiateGateRecognition(state, {
      direction: 'ENTRY',
      plateInput: '51G-889.10',
    })
    expect(opened.ok).toBe(true)
    // Chưa được tạo phiên gửi xe mới khi mới mở cổng
    expect(opened.nextState.sessions.length).toBe(initialSessionsCount)
    expect(opened.nextState.gate.safetySensorBlocked).toBe(true)

    // Thử đóng/xác nhận khi cảm biến an toàn IR-G2 vẫn đang bị chắn -> PHẢI TỪ CHỐI
    const blockedClose = confirmVehiclePassage(opened.nextState)
    expect(blockedClose.ok).toBe(false)
    expect(blockedClose.code).toBe('PASSAGE_NOT_CLEAR')
    expect(blockedClose.nextState.gate.barrierOpen).toBe(true)

    // Xác nhận vùng an toàn thông thoáng -> đóng cổng và chốt phiên ACTIVE
    const cleared = setSafetySensorBlocked(opened.nextState, false)
    const confirmed = confirmVehiclePassage(cleared)
    expect(confirmed.ok).toBe(true)
    expect(confirmed.nextState.gate.stage).toBe('IDLE')
    expect(confirmed.nextState.gate.barrierOpen).toBe(false)
    expect(confirmed.nextState.sessions.length).toBe(initialSessionsCount + 1)
    expect(confirmed.nextState.slots.find((s) => s.id === 'A02')?.occupied).toBe(true)
  })

  it('không tạo phiên gửi xe đang hoạt động trùng lặp cho cùng biển số', () => {
    const state = createInitialDomainState()
    const res = initiateGateRecognition(state, {
      direction: 'ENTRY',
      plateInput: '51A-123.45', // Đã có phiên ACTIVE ở A01
    })
    expect(res.ok).toBe(false)
    expect(res.code).toBe('DUPLICATE_ACTIVE_SESSION')
    expect(res.nextState.gate.barrierOpen).toBe(false)
  })

  it('từ chối xe vào khi bãi đỗ xe đã đầy (0/4 trống) và cập nhật LCD PARKING FULL', () => {
    let state = createInitialDomainState()
    // Đưa thêm 2 xe vào lấp đầy A02 và A04
    for (const plate of ['51G-889.10', '43A-512.79']) {
      const openRes = initiateGateRecognition(state, { direction: 'ENTRY', plateInput: plate })
      expect(openRes.ok).toBe(true)
      const clearState = setSafetySensorBlocked(openRes.nextState, false)
      const doneRes = confirmVehiclePassage(clearState)
      expect(doneRes.ok).toBe(true)
      state = doneRes.nextState
    }

    expect(deriveKpiSummary(state).availableSlots).toBe(0)

    const fifthCar = initiateGateRecognition(state, {
      direction: 'ENTRY',
      plateInput: '51K-345.67',
    })
    expect(fifthCar.ok).toBe(false)
    expect(fifthCar.code).toBe('PARKING_FULL')
    expect(fifthCar.nextState.gate.barrierOpen).toBe(false)
    expect(fifthCar.nextState.lcd.line1).toBe('PARKING FULL')
    expect(fifthCar.nextState.lcd.line2).toBe('FREE: 0/4')
  })

  it('không tự động mở cổng khi thiết bị bắt buộc (ESP32 / Camera / Servo) đang OFFLINE', () => {
    const state = createInitialDomainState()
    const offlineState = updateDeviceStatus(state, 'esp32', 'OFFLINE')
    expect(offlineState.lcd.line1).toBe('SYSTEM OFFLINE')

    const res = initiateGateRecognition(offlineState, {
      direction: 'ENTRY',
      plateInput: '51G-889.10',
    })
    expect(res.ok).toBe(false)
    expect(res.code).toBe('DEVICE_OFFLINE')
    expect(res.nextState.gate.barrierOpen).toBe(false)
  })

  it('không suy diễn biển số xe trực tiếp từ cảm biến IR vị trí', () => {
    const state = createInitialDomainState()
    const toggled = toggleSlotIrSensor(state, 'A02')
    const slotA02 = toggled.slots.find((s) => s.id === 'A02')
    expect(slotA02?.occupied).toBe(true)
    expect(slotA02?.activeSessionId).toBeNull()
  })

  it('hoàn tất luồng xe ra cập nhật phiên COMPLETED, giải phóng ô và tăng doanh thu nhất quán', () => {
    const state = createInitialDomainState()
    const kpiBefore = deriveKpiSummary(state)

    const exitOpen = initiateGateRecognition(state, {
      direction: 'EXIT',
      plateInput: '51A-123.45',
    })
    expect(exitOpen.ok).toBe(true)
    expect(exitOpen.nextState.lcd.line1).toBe('OUT:51A-123.45')

    const cleared = setSafetySensorBlocked(exitOpen.nextState, false)
    const completed = confirmVehiclePassage(cleared)
    expect(completed.ok).toBe(true)

    const kpiAfter = deriveKpiSummary(completed.nextState)
    expect(kpiAfter.availableSlots).toBe(kpiBefore.availableSlots + 1)
    expect(kpiAfter.todayRevenueVnd).toBeGreaterThan(kpiBefore.todayRevenueVnd)
    expect(completed.nextState.slots.find((s) => s.id === 'A01')?.occupied).toBe(false)
  })

  it('hủy lượt qua cổng bị chặn khi vùng an toàn chưa thông thoáng và thành công khi đã thông thoáng', () => {
    const state = createInitialDomainState()
    const opened = initiateGateRecognition(state, { direction: 'ENTRY', plateInput: '51G-889.10' })
    const failCancel = cancelPendingGate(opened.nextState)
    expect(failCancel.ok).toBe(false)

    const cleared = setSafetySensorBlocked(opened.nextState, false)
    const okCancel = cancelPendingGate(cleared)
    expect(okCancel.ok).toBe(true)
    expect(okCancel.nextState.gate.stage).toBe('IDLE')
    expect(okCancel.nextState.gate.barrierOpen).toBe(false)
  })

  it('LCD 1602 luôn giới hạn tối đa 16 ký tự mỗi dòng ở mọi trạng thái', () => {
    expect(formatLcdLine('SMART PARKING AI VERY LONG TEXT').length).toBeLessThanOrEqual(16)
    const modes = ['READY', 'IN', 'OUT', 'SCANNING', 'FULL', 'PLATE_ERROR', 'OFFLINE'] as const
    for (const mode of modes) {
      const lcd = buildLcdState(mode, 2, 4, '51A-123.45')
      expect(lcd.line1.length).toBeLessThanOrEqual(16)
      expect(lcd.line2.length).toBeLessThanOrEqual(16)
    }
  })
})
