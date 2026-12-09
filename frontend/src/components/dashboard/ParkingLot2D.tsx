import { useState } from 'react'
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Radio,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { ParkingSlot, SlotId } from '@/domain/types'
import { cn, formatDateTime, formatDurationMinutes, getMinutesBetween } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

function TopDownCarSvg({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 64 96" className="h-16 w-11 drop-shadow-sm" aria-hidden="true">
      {/* Tires */}
      <rect x="6" y="16" width="6" height="16" rx="2" fill="#0F172A" />
      <rect x="52" y="16" width="6" height="16" rx="2" fill="#0F172A" />
      <rect x="6" y="64" width="6" height="16" rx="2" fill="#0F172A" />
      <rect x="52" y="64" width="6" height="16" rx="2" fill="#0F172A" />
      {/* Body */}
      <rect x="10" y="6" width="44" height="84" rx="12" fill={color} />
      {/* Headlights */}
      <rect x="14" y="8" width="10" height="4" rx="1.5" fill="#FEF08A" />
      <rect x="40" y="8" width="10" height="4" rx="1.5" fill="#FEF08A" />
      {/* Taillights */}
      <rect x="15" y="85" width="9" height="3.5" rx="1" fill="#F87171" />
      <rect x="40" y="85" width="9" height="3.5" rx="1" fill="#F87171" />
      {/* Windshield & cabin */}
      <path d="M16 26 Q32 21 48 26 L45 40 L19 40 Z" fill="#CBD5E1" fillOpacity="0.88" />
      <rect x="18" y="42" width="28" height="20" rx="5" fill="#0F172A" fillOpacity="0.22" />
      <path d="M19 64 L45 64 L47 74 Q32 77 17 74 Z" fill="#94A3B8" fillOpacity="0.8" />
    </svg>
  )
}

export function ParkingLot2D() {
  const slots = useParkingStore((s) => s.slots)
  const sessions = useParkingStore((s) => s.sessions)
  const gate = useParkingStore((s) => s.gate)
  const triggerGateRecognition = useParkingStore((s) => s.triggerGateRecognition)
  const setSafetySensor = useParkingStore((s) => s.setSafetySensor)
  const confirmPassage = useParkingStore((s) => s.confirmPassage)
  const cancelGateProcess = useParkingStore((s) => s.cancelGateProcess)
  const toggleSlotSensor = useParkingStore((s) => s.toggleSlotSensor)

  const [selectedSlotId, setSelectedSlotId] = useState<SlotId | null>(null)

  const selectedSlot: ParkingSlot | null =
    slots.find((s) => s.id === selectedSlotId) ?? null

  const selectedSession = selectedSlot?.activeSessionId
    ? sessions.find((ses) => ses.id === selectedSlot.activeSessionId) ?? null
    : null

  const isGateBusy = gate.stage !== 'IDLE'

  return (
    <>
      <Card className="flex h-full flex-col">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-2">
            <CardTitle>Sơ đồ bãi đỗ xe</CardTitle>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#059669] animate-pulse" />
              Realtime
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/20 border border-emerald-500" />
              Trống
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500/20 border border-rose-500" />
              Có xe
            </span>
          </div>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col justify-between gap-3">
          {/* Interactive 2D Parking Lot Canvas */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950/70 p-3.5">
            {/* 4 Parking Bays Row */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {slots.map((slot) => {
                const activeSession = slot.activeSessionId
                  ? sessions.find((ses) => ses.id === slot.activeSessionId)
                  : null
                const isPendingTarget = gate.pendingSlotId === slot.id && gate.stage === 'GATE_OPEN_ENTRY'

                return (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={cn(
                      'group relative flex flex-col items-center justify-between rounded-xl border-2 px-2 py-2.5 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 min-h-[144px]',
                      slot.occupied
                        ? 'border-rose-300/90 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 hover:border-rose-400'
                        : isPendingTarget
                          ? 'border-amber-400 dark:border-amber-600 bg-amber-50/70 dark:bg-amber-950/30'
                          : 'border-emerald-300/90 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 hover:border-emerald-500',
                    )}
                  >
                    {/* Top row: Slot ID + IR Sensor dot */}
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">
                        {slot.id}
                      </span>
                      <span
                        title={`Cảm biến ${slot.sensorId}: ${slot.sensorStatus}`}
                        className="inline-flex items-center gap-1 rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 text-[9.5px] font-mono text-slate-500 dark:text-slate-400 border border-slate-200/80 dark:border-slate-700"
                      >
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            slot.sensorStatus === 'ONLINE'
                              ? 'bg-emerald-500'
                              : slot.sensorStatus === 'WARNING'
                                ? 'bg-amber-500'
                                : 'bg-red-500',
                          )}
                        />
                        {slot.sensorId}
                      </span>
                    </div>

                    {/* Center visual: Car SVG or P mark */}
                    <div className="my-1.5 flex h-[68px] items-center justify-center">
                      {slot.occupied ? (
                        <TopDownCarSvg color={slot.vehicleColor} />
                      ) : (
                        <div
                          className={cn(
                            'flex h-11 w-11 items-center justify-center rounded-xl border-2 border-dashed text-xl font-extrabold',
                            isPendingTarget
                              ? 'border-amber-400 text-amber-600 dark:text-amber-400'
                              : 'border-emerald-400/80 text-[#059669]',
                          )}
                        >
                          P
                        </div>
                      )}
                    </div>

                    {/* Footer status + plate if session assigned */}
                    <div className="w-full space-y-0.5">
                      <div
                        className={cn(
                          'text-[11px] font-semibold',
                          slot.occupied
                            ? 'text-rose-600 dark:text-rose-400'
                            : isPendingTarget
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[#059669]',
                        )}
                      >
                        {slot.occupied
                          ? 'Có xe'
                          : isPendingTarget
                            ? 'Đang dẫn vào...'
                            : 'Trống'}
                      </div>
                      {slot.occupied && (
                        <div className="truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">
                          {activeSession ? activeSession.licensePlate : 'IR: Chưa gán biển'}
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Internal Driving Lane + Directional Markings */}
            <div className="relative my-3 flex items-center justify-between rounded-lg bg-slate-200/80 dark:bg-slate-900 px-4 py-2 border border-dashed border-slate-300 dark:border-slate-700">
              <span className="text-[10.5px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Làn di chuyển nội bộ
              </span>
              <div className="flex items-center gap-3 text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                <span>← A01 • A02</span>
                <span className="text-slate-400">|</span>
                <span>A03 • A04 →</span>
              </div>
            </div>

            {/* Shared Entry/Exit Gate & Barrier Visualization */}
            <div className="flex flex-col items-center justify-between gap-2.5 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 px-3 py-2.5 sm:flex-row">
              <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                {/* Gate Sensor IR-G1 */}
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold border',
                      gate.entrySensorTriggered
                        ? 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
                    )}
                  >
                    <Radio className="h-3 w-3" /> IR-G1
                  </span>
                  <span className="mt-0.5 text-[9.5px] text-slate-400">Trước cổng</span>
                </div>

                {/* Animated Barrier Arm SVG */}
                <div className="flex flex-col items-center">
                  <svg viewBox="0 0 110 38" className="h-9 w-28" aria-label="Thanh chắn cổng chung">
                    {/* Direction arrows */}
                    <path d="M55 34 L55 5 M50 10 L55 4 L60 10" stroke="#64748B" strokeWidth="1.6" fill="none" />
                    {/* Servo housing */}
                    <rect x="6" y="14" width="14" height="18" rx="3" fill="#334155" />
                    <circle cx="13" cy="20" r="3" fill={gate.barrierOpen ? '#10B981' : '#EF4444'} />
                    {/* Barrier bar */}
                    <g
                      style={{
                        transformOrigin: '16px 20px',
                        transform: gate.barrierOpen ? 'rotate(-36deg)' : 'rotate(0deg)',
                        transition: 'transform 280ms ease',
                      }}
                    >
                      <rect x="16" y="17" width="84" height="6" rx="3" fill="#DC2626" />
                      <rect x="28" y="17" width="12" height="6" fill="#FFFFFF" />
                      <rect x="52" y="17" width="12" height="6" fill="#FFFFFF" />
                      <rect x="76" y="17" width="12" height="6" fill="#FFFFFF" />
                    </g>
                  </svg>
                  <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
                    Cổng chung ({gate.barrierOpen ? 'Đang mở 90°' : 'Đang đóng 0°'})
                  </span>
                </div>

                {/* Safety Sensor IR-G2 */}
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold border',
                      gate.safetySensorBlocked
                        ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300',
                    )}
                  >
                    {gate.safetySensorBlocked ? (
                      <ShieldAlert className="h-3 w-3" />
                    ) : (
                      <ShieldCheck className="h-3 w-3" />
                    )}
                    IR-G2
                  </span>
                  <span className="mt-0.5 text-[9.5px] text-slate-400">
                    {gate.safetySensorBlocked ? 'Có xe dưới cổng' : 'Thông thoáng'}
                  </span>
                </div>
              </div>

              {/* Gate Live Controls */}
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {!isGateBusy ? (
                  <>
                    <Button
                      size="sm"
                      onClick={() => triggerGateRecognition({ direction: 'ENTRY' })}
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      Xe vào
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => triggerGateRecognition({ direction: 'EXIT' })}
                    >
                      <ArrowUpFromLine className="h-3.5 w-3.5" />
                      Xe ra
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant={gate.safetySensorBlocked ? 'warning' : 'outline'}
                      onClick={() => setSafetySensor(!gate.safetySensorBlocked)}
                    >
                      {gate.safetySensorBlocked ? 'Giải phóng IR-G2' : 'Chặn lại IR-G2'}
                    </Button>
                    <Button size="sm" onClick={() => confirmPassage()}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Xác nhận qua cổng
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => cancelGateProcess()}>
                      <XCircle className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Pending gate workflow status bar */}
          {isGateBusy && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Đang xử lý <strong>{gate.pendingDirection === 'ENTRY' ? 'XE VÀO' : 'XE RA'}</strong>:{' '}
                  <strong className="font-mono">{gate.pendingPlate}</strong>
                  {gate.pendingSlotId ? ` (${gate.pendingSlotId})` : ''} —{' '}
                  {gate.safetySensorBlocked
                    ? 'Cảm biến IR-G2 đang phát hiện xe dưới thanh chắn (chưa thể đóng cổng).'
                    : 'IR-G2 đã thông thoáng, bấm "Xác nhận qua cổng" để đóng barrier & chốt phiên.'}
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Slot Detail Dialog */}
      <Dialog open={!!selectedSlot} onOpenChange={(open) => !open && setSelectedSlotId(null)}>
        <DialogContent>
          {selectedSlot && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>Chi tiết vị trí đỗ {selectedSlot.id}</span>
                  <Badge variant={selectedSlot.occupied ? 'danger' : 'default'}>
                    {selectedSlot.occupied ? 'Đang có xe' : 'Còn trống'}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  Cảm biến hồng ngoại vật lý {selectedSlot.sensorId} • Cập nhật lúc{' '}
                  {formatDateTime(selectedSlot.updatedAt)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-slate-500">Mã vị trí</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                      {selectedSlot.id}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Trạng thái cảm biến IR</div>
                    <div className="mt-0.5 font-semibold text-emerald-600">
                      {selectedSlot.sensorId} • {selectedSlot.sensorStatus}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Biển số được gán</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                      {selectedSession
                        ? selectedSession.licensePlate
                        : selectedSlot.occupied
                          ? 'Chưa gán (IR chỉ báo vật thể)'
                          : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Thời gian đỗ</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {selectedSession
                        ? formatDurationMinutes(getMinutesBetween(selectedSession.entryTime))
                        : '—'}
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-slate-500">Phiên gửi xe liên kết</div>
                    <div className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                      {selectedSession
                        ? `${selectedSession.id} (Vào lúc ${formatDateTime(selectedSession.entryTime)})`
                        : 'Không có phiên đang hoạt động liên kết'}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 p-2.5 text-xs text-sky-800 dark:text-sky-200">
                  <strong>Nguyên tắc cảm biến:</strong> Cảm biến IR chỉ xác nhận sự hiện diện vật lý
                  của phương tiện tại ô đỗ, không suy diễn biển số xe. Biển số chỉ được gán thông qua
                  Camera AI tại cổng chung.
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleSlotSensor(selectedSlot.id)}
                  >
                    {selectedSlot.occupied
                      ? `Mô phỏng tắt ${selectedSlot.sensorId} (Trống)`
                      : `Mô phỏng bật ${selectedSlot.sensorId} (Có vật thể)`}
                  </Button>
                  {selectedSession && (
                    <Button
                      size="sm"
                      onClick={() => {
                        triggerGateRecognition({
                          direction: 'EXIT',
                          plateInput: selectedSession.licensePlate,
                        })
                        setSelectedSlotId(null)
                      }}
                    >
                      Đưa xe {selectedSession.licensePlate} ra cổng
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
