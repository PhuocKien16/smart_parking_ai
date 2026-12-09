import { buildLcdState } from './lcdUtils'
import type { ParkingDomainState } from './types'
import { API_CONFIG } from '@/services/config'

export function createEmptyDomainState(): ParkingDomainState {
  return {
    slots: [], vehicles: [], sessions: [], alprLogs: [], payments: [], devices: [], activities: [], notifications: [], users: [],
    gate: { stage: 'IDLE', barrierOpen: false, entrySensorTriggered: false, safetySensorBlocked: false,
      pendingDirection: null, pendingPlate: null, pendingSlotId: null, pendingSessionId: null,
      pendingConfidence: 0, pendingVehicleColor: '#334155', startedAt: null, lastError: null, eventId: null },
    lcd: buildLcdState('OFFLINE', 0),
    settings: { baseFeeVnd: 0, hourlyFeeVnd: 0, monthlyFreeExit: false, autoSimulatePassageDelayMs: 2200,
      simulationMode: false, apiBaseUrl: API_CONFIG.baseUrl, wsUrl: API_CONFIG.wsUrl },
  }
}
