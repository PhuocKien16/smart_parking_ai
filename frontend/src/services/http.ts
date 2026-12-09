import { API_CONFIG } from './config'

let token = typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem('parking-access-token')
export function getAccessToken() { return token }
export function setAccessToken(value: string | null) {
  token = value
  if (typeof sessionStorage !== 'undefined') {
    if (value) sessionStorage.setItem('parking-access-token', value)
    else sessionStorage.removeItem('parking-access-token')
  }
}
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message) }
}
export async function apiRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_CONFIG.baseUrl}${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new ApiError('Không thể kết nối Backend. Kiểm tra dịch vụ tại cổng 8888.', 0, 'CONNECTION_FAILED')
  }
  const json = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = typeof json?.detail === 'string' ? json.detail : null
    throw new ApiError(json?.error?.message ?? detail ?? `API trả về lỗi ${response.status}.`, response.status, json?.error?.code)
  }
  if (!json || !Object.prototype.hasOwnProperty.call(json, 'data')) {
    throw new ApiError('Backend trả về dữ liệu không đúng contract.', 502, 'INVALID_RESPONSE')
  }
  return json.data as T
}
