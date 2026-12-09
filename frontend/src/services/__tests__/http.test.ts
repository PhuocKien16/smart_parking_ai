import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiRequest, setAccessToken } from '../http'

afterEach(() => { vi.unstubAllGlobals(); setAccessToken(null) })

describe('Real API transport', () => {
  it('sends authorization and JSON mutations to port 8888', async () => {
    setAccessToken('test-token')
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { id: 'server-id' } })))
    vi.stubGlobal('fetch', fetcher)
    expect(await apiRequest('/api/v1/vehicles', 'POST', { licensePlate: '51A12345' })).toEqual({ id: 'server-id' })
    expect(fetcher).toHaveBeenCalledWith('http://localhost:8888/api/v1/vehicles', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      body: JSON.stringify({ licensePlate: '51A12345' }),
    }))
  })

  it('propagates business errors instead of producing mock data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'PARKING_FULL', message: 'Bãi đầy.' } }), { status: 409 })))
    await expect(apiRequest('/api/v1/gate/recognize')).rejects.toMatchObject({ status: 409, code: 'PARKING_FULL' })
  })

  it('reports unreachable backend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(apiRequest('/api/v1/state')).rejects.toMatchObject({ status: 0, code: 'CONNECTION_FAILED' })
  })

  it.each(['not json', JSON.stringify({ fake: 'data' })])('rejects invalid success payloads', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)))
    await expect(apiRequest('/api/v1/state')).rejects.toBeInstanceOf(ApiError)
  })
})
