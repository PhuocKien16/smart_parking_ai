import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParkingDomainState } from '@/domain/types'

beforeEach(() => { vi.resetModules(); vi.stubEnv('VITE_USE_MOCK', 'false') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

async function realStore() {
  const { useParkingStore } = await import('@/store/useParkingStore')
  const { setAccessToken } = await import('../http')
  setAccessToken('test-token')
  const empty = (await import('@/domain/emptyState')).createEmptyDomainState()
  const state: ParkingDomainState = {
    ...empty,
    slots: (['A01', 'A02', 'A03', 'A04'] as const).map((id) => ({
      id, label: id, occupied: false, sensorId: id, sensorStatus: 'ONLINE', activeSessionId: null,
      vehicleColor: '#334155', updatedAt: new Date().toISOString(),
    })),
  }
  return { useParkingStore, state }
}

describe('Zustand Real API integration', () => {
  it('starts without mock records and rejects demo impersonation', async () => {
    const { useParkingStore } = await realStore()
    const store = useParkingStore.getState()
    expect(store.currentUser).toBeNull()
    expect(store.sessions).toEqual([])
    expect(store.vehicles).toEqual([])
    expect(store.slots).toEqual([])
    expect(store.loginDemoUser('admin@smartparking.vn')).toBe(false)
  })

  it('hydrates from the API and does not mutate locally on failed writes', async () => {
    const { useParkingStore, state } = await realStore()
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ data: state })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'duplicate' } }), { status: 409 }))
    vi.stubGlobal('fetch', fetcher)
    await useParkingStore.getState().refreshFromApi()
    expect(useParkingStore.getState().connection).toBe('online')
    expect(await useParkingStore.getState().addVehicle({ licensePlate: '51A12345', ownerName: '', phone: '', vehicleType: 'CAR', ticketType: 'VISITOR', color: '#334155' })).toBe(false)
    expect(useParkingStore.getState().vehicles).toEqual([])
    expect(useParkingStore.getState().lastToast?.type).toBe('error')
  })

  it('shows offline status without restoring seed data after disconnect', async () => {
    const { useParkingStore, state } = await realStore()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ data: state }))).mockRejectedValueOnce(new TypeError('offline')))
    await useParkingStore.getState().refreshFromApi()
    await useParkingStore.getState().refreshFromApi()
    expect(useParkingStore.getState().connection).toBe('offline')
    expect(useParkingStore.getState().sessions).toEqual([])
    expect(useParkingStore.getState().slots).toEqual(state.slots)
    useParkingStore.getState().logout()
    expect(useParkingStore.getState().slots).toEqual([])
  })

  it('uses persistent gate event ID and hydrates confirmed state from server', async () => {
    const { useParkingStore, state } = await realStore()
    const serverState = { ...state, gate: { ...state.gate, eventId: 'persistent-event' } }
    useParkingStore.setState({ ...serverState, connection: 'online' })
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ data: { ok: true } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: state })))
    vi.stubGlobal('fetch', fetcher)
    const result = await useParkingStore.getState().confirmPassage('CASH')
    expect(result.ok).toBe(true)
    expect(fetcher.mock.calls[0][0]).toContain('/api/v1/gate/events/persistent-event/confirm')
    expect(useParkingStore.getState().sessions).toEqual([])
  })

  it('clears authenticated state after 401', async () => {
    const { useParkingStore } = await realStore()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'expired' }), { status: 401 })))
    await useParkingStore.getState().refreshFromApi()
    expect(useParkingStore.getState().currentUser).toBeNull()
    expect(useParkingStore.getState().dataLoaded).toBe(false)
  })
})
