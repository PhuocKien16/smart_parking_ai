export const API_CONFIG = {
  baseUrl: (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8888').replace(/\/$/, ''),
  wsUrl: import.meta.env.VITE_WS_URL || 'ws://localhost:8888/ws',
  useMock: (import.meta.env.VITE_USE_MOCK ?? 'true') !== 'false',
}
