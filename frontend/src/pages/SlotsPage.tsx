import { ParkingSquare, Radio } from 'lucide-react'
import { ParkingLot2D } from '@/components/dashboard/ParkingLot2D'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime, formatDurationMinutes, getMinutesBetween } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

export function SlotsPage() {
  const slots = useParkingStore((s) => s.slots)
  const sessions = useParkingStore((s) => s.sessions)
  const toggleSlotSensor = useParkingStore((s) => s.toggleSlotSensor)
  const triggerGateRecognition = useParkingStore((s) => s.triggerGateRecognition)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Quản lý vị trí đỗ xe</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Theo dõi 4 vị trí vật lý A01–A04, cảm biến IR-S1..S4 và phiên gửi xe được gán qua Camera AI
        </p>
      </div>

      <ParkingLot2D />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {slots.map((slot) => {
          const activeSession = slot.activeSessionId
            ? sessions.find((s) => s.id === slot.activeSessionId)
            : null

          return (
            <Card key={slot.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2">
                  <ParkingSquare className="h-4 w-4 text-[#059669]" />
                  {slot.label}
                </CardTitle>
                <Badge variant={slot.occupied ? 'danger' : 'default'}>
                  {slot.occupied ? 'Có xe' : 'Còn trống'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                  <div>
                    <div className="text-slate-500">Cảm biến IR</div>
                    <div className="mt-0.5 flex items-center gap-1 font-mono font-semibold">
                      <Radio className="h-3.5 w-3.5 text-emerald-600" />
                      {slot.sensorId} ({slot.sensorStatus})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Biển số gán từ phiên AI</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                      {activeSession
                        ? activeSession.licensePlate
                        : slot.occupied
                          ? 'Chưa gán (chỉ có tín hiệu IR)'
                          : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Thời gian đỗ</div>
                    <div className="mt-0.5 font-medium">
                      {activeSession
                        ? formatDurationMinutes(getMinutesBetween(activeSession.entryTime))
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Cập nhật gần nhất</div>
                    <div className="mt-0.5">{formatDateTime(slot.updatedAt)}</div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="outline" onClick={() => toggleSlotSensor(slot.id)}>
                    Đảo trạng thái {slot.sensorId}
                  </Button>
                  {activeSession && (
                    <Button
                      size="sm"
                      onClick={() =>
                        triggerGateRecognition({
                          direction: 'EXIT',
                          plateInput: activeSession.licensePlate,
                        })
                      }
                    >
                      Đưa xe ra cổng
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
