import { afterEach, describe, expect, it, vi } from 'vitest'
import { parkingApi } from '../apiClient'
import { setAccessToken } from '../http'

afterEach(() => {
  vi.unstubAllGlobals()
  setAccessToken(null)
})

describe('Phase 2 parkingApi contract', () => {
  it('calls canonical Phase 2.4 REST endpoints on port 8888', async () => {
    setAccessToken('jwt-token')
    const fetcher = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ data: { ok: true } }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetcher)

    await parkingApi.getHealth()
    await parkingApi.getDashboardOverview('day')
    await parkingApi.getParkingSlots()
    await parkingApi.getParkingSlotById('A01')
    await parkingApi.getVehicles()
    await parkingApi.getParkingSessions()
    await parkingApi.getActiveParkingSessions()
    await parkingApi.getRecognitionLogs()
    await parkingApi.getGateEvents()
    await parkingApi.getDevicesStatus()
    await parkingApi.getPayments()
    await parkingApi.getTrafficAnalytics('week')
    await parkingApi.getRevenueAnalytics('month')
    await parkingApi.reviewRecognition('rec-1', { decision: 'APPROVE', licensePlate: '51A-123.45' })

    const calledUrls = fetcher.mock.calls.map((call) => String(call[0]))
    expect(calledUrls).toEqual([
      'http://localhost:8888/api/v1/health',
      'http://localhost:8888/api/v1/dashboard/overview?range=day',
      'http://localhost:8888/api/v1/parking-slots',
      'http://localhost:8888/api/v1/parking-slots/A01',
      'http://localhost:8888/api/v1/vehicles',
      'http://localhost:8888/api/v1/parking-sessions',
      'http://localhost:8888/api/v1/parking-sessions/active',
      'http://localhost:8888/api/v1/recognition-logs',
      'http://localhost:8888/api/v1/gate-events',
      'http://localhost:8888/api/v1/devices/status',
      'http://localhost:8888/api/v1/payments',
      'http://localhost:8888/api/v1/analytics/traffic?range=week',
      'http://localhost:8888/api/v1/analytics/revenue?range=month',
      'http://localhost:8888/api/v1/recognition-logs/rec-1/manual-review',
    ])
  })
})
