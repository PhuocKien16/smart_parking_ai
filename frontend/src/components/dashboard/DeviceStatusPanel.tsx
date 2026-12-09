import { useState } from 'react'
import { ChevronRight, Cpu } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { DeviceId, DeviceInfo, DeviceStatus } from '@/domain/types'
import { cn, formatDateTime, formatTime } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'
import { Lcd1602Preview } from './Lcd1602Preview'

function statusLabel(device: DeviceInfo, barrierOpen: boolean): string {
  if (device.id === 'servo_barrier' && device.status === 'ONLINE') {
    return barrierOpen ? 'Đang mở' : 'Đóng'
  }
  if (device.status === 'ONLINE') return 'Online'
  if (device.status === 'WARNING') return 'Cảnh báo'
  return 'Offline'
}

export function DeviceStatusPanel() {
  const devices = useParkingStore((s) => s.devices)
  const gate = useParkingStore((s) => s.gate)
  const setDeviceStatus = useParkingStore((s) => s.setDeviceStatus)

  const [selectedId, setSelectedId] = useState<DeviceId | null>(null)
  const selected = devices.find((d) => d.id === selectedId) ?? null

  const onlineCount = devices.filter((d) => d.status === 'ONLINE').length

  return (
    <>
      <Card className="flex h-full flex-col">
        <CardHeader className="pb-2">
          <div>
            <CardTitle>Trạng thái thiết bị</CardTitle>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {onlineCount}/{devices.length} thiết bị trực tuyến • Click để xem / kiểm thử lỗi
            </p>
          </div>
          <Badge variant={onlineCount === devices.length ? 'default' : 'warning'}>
            {onlineCount === devices.length ? 'Ổn định' : 'Kiểm tra'}
          </Badge>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col justify-between gap-3">
          {/* Compact Device List */}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {devices.map((device) => (
              <li key={device.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(device.id)}
                  className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-md px-1.5 -mx-1.5 transition-colors"
                >
                  <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                    {device.name}
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline font-mono text-[10px] text-slate-400">
                      {formatTime(device.lastSyncAt)}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 font-semibold',
                        device.status === 'ONLINE' && 'text-[#059669]',
                        device.status === 'WARNING' && 'text-[#D97706]',
                        device.status === 'OFFLINE' && 'text-[#DC2626]',
                      )}
                    >
                      <span
                        className={cn(
                          'h-2 w-2 rounded-full',
                          device.status === 'ONLINE' && 'bg-[#059669]',
                          device.status === 'WARNING' && 'bg-[#D97706]',
                          device.status === 'OFFLINE' && 'bg-[#DC2626]',
                        )}
                      />
                      {statusLabel(device, gate.barrierOpen)}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {/* Realistic Green LCD 1602 Preview */}
          <Lcd1602Preview compact />
        </CardContent>
      </Card>

      {/* Device Detail Dialog */}
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-[#059669]" />
                  <span>{selected.name}</span>
                  <Badge
                    variant={
                      selected.status === 'ONLINE'
                        ? 'default'
                        : selected.status === 'WARNING'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {selected.status}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  Chế độ mô phỏng (Simulation Mode) — không giả lập thông số phần cứng thực tế.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
                  <div className="col-span-2">
                    <span className="text-slate-500">Mô tả cấu hình</span>
                    <div className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                      {selected.detail}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500">Chân GPIO / Endpoint</span>
                    <div className="mt-0.5 font-mono font-semibold">{selected.gpioOrEndpoint}</div>
                  </div>
                  <div>
                    <span className="text-slate-500">Đồng bộ gần nhất</span>
                    <div className="mt-0.5 font-mono">{formatDateTime(selected.lastSyncAt)}</div>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500">Ảnh hưởng vận hành cổng tự động</span>
                    <div className="mt-0.5 font-medium">
                      {selected.requiredForGate
                        ? 'Bắt buộc trực tuyến — Nếu Offline, hệ thống tự động khóa mở cổng.'
                        : 'Thiết bị phụ trợ / giám sát.'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-300">
                    Kiểm thử trạng thái thiết bị (Simulation Mode):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['ONLINE', 'WARNING', 'OFFLINE'] as DeviceStatus[]).map((st) => (
                      <Button
                        key={st}
                        size="sm"
                        variant={selected.status === st ? 'default' : 'outline'}
                        onClick={() => setDeviceStatus(selected.id, st)}
                      >
                        Đặt {st}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
