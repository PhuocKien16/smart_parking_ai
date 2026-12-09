import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useParkingStore } from '@/store/useParkingStore'
import { API_CONFIG } from './config'
import { getAccessToken } from './http'

const REALTIME_EVENT_TYPES = new Set([
  'invalidate',
  'parking_slot_updated',
  'device_status_updated',
  'recognition_event',
  'parking_session_updated',
  'dashboard_stats_updated',
])

export function useBackendConnection() {
  const userId = useParkingStore((s) => s.currentUser?.id)
  const client = useQueryClient()

  useEffect(() => {
    void useParkingStore.getState().restoreSession()
  }, [])

  useEffect(() => {
    if (API_CONFIG.useMock || !userId) return
    let disposed = false
    let socket: WebSocket | null = null
    let reconnectTimer: ReturnType<typeof setTimeout>

    const refresh = () => {
      void useParkingStore.getState().refreshFromApi()
      void client.invalidateQueries({ queryKey: ['dashboard-summary'] })
      void client.invalidateQueries({ queryKey: ['analytics-traffic'] })
      void client.invalidateQueries({ queryKey: ['analytics-revenue'] })
    }

    function connect() {
      if (disposed || !getAccessToken()) return
      socket = new WebSocket(API_CONFIG.wsUrl)
      socket.onopen = () => socket?.send(JSON.stringify({ token: getAccessToken() }))
      socket.onmessage = (event) => {
        useParkingStore.setState({ wsConnected: true })
        try {
          const parsed = JSON.parse(String(event.data)) as { type?: string }
          if (!parsed?.type || REALTIME_EVENT_TYPES.has(parsed.type)) {
            refresh()
          }
        } catch {
          refresh()
        }
      }
      socket.onerror = () => socket?.close()
      socket.onclose = () => {
        useParkingStore.setState({ wsConnected: false })
        if (!disposed) reconnectTimer = setTimeout(connect, 5000)
      }
    }

    refresh()
    connect()
    const pollTimer = setInterval(refresh, 5000)
    return () => {
      disposed = true
      clearInterval(pollTimer)
      clearTimeout(reconnectTimer)
      if (socket) {
        socket.onclose = null
        socket.close()
      }
      useParkingStore.setState({ wsConnected: false })
      client.removeQueries({ queryKey: ['dashboard-summary'] })
      client.removeQueries({ queryKey: ['analytics-traffic'] })
      client.removeQueries({ queryKey: ['analytics-revenue'] })
    }
  }, [userId, client])
}
