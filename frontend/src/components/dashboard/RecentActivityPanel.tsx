import { useState } from 'react'
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CreditCard,
  DoorClosed,
  DoorOpen,
  Eye,
  ParkingSquare,
  ScanLine,
  WifiOff,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { ActivityEventType, ActivityLog } from '@/domain/types'
import { cn, formatDateTime, formatTime } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

function getEventIcon(type: ActivityEventType) {
  switch (type) {
    case 'VEHICLE_ENTRY':
      return ArrowDownToLine
    case 'VEHICLE_EXIT':
      return ArrowUpFromLine
    case 'PLATE_RECOGNIZED':
      return ScanLine
    case 'RECOGNITION_FAILED':
      return AlertTriangle
    case 'GATE_OPENED':
      return DoorOpen
    case 'GATE_CLOSED':
      return DoorClosed
    case 'SLOT_CHANGED':
      return ParkingSquare
    case 'DEVICE_DISCONNECTED':
      return WifiOff
    case 'PAYMENT_COMPLETED':
      return CreditCard
    default:
      return AlertTriangle
  }
}

const FILTER_OPTIONS: Array<{ value: 'ALL' | ActivityEventType; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'VEHICLE_ENTRY', label: 'Xe vào' },
  { value: 'VEHICLE_EXIT', label: 'Xe ra' },
  { value: 'PLATE_RECOGNIZED', label: 'AI Biển số' },
  { value: 'PAYMENT_COMPLETED', label: 'Thanh toán' },
  { value: 'DEVICE_DISCONNECTED', label: 'Thiết bị' },
]

export function RecentActivityPanel() {
  const activities = useParkingStore((s) => s.activities)
  const [filter, setFilter] = useState<'ALL' | ActivityEventType>('ALL')
  const [selected, setSelected] = useState<ActivityLog | null>(null)

  const visible = activities
    .filter((a) => (filter === 'ALL' ? true : a.type === filter))
    .slice(0, 10)

  return (
    <>
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="flex-wrap gap-2 pb-3">
          <div>
            <CardTitle>Hoạt động gần đây</CardTitle>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Nhật ký thời gian thực các sự kiện ra/vào, nhận diện AI, thanh chắn, cảm biến và thanh toán
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilter(opt.value)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium border transition-colors',
                  filter === opt.value
                    ? 'border-[#059669] bg-emerald-50 dark:bg-emerald-950/60 text-[#059669]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-semibold">Sự kiện</th>
                  <th className="py-2.5 px-3 font-semibold">Biển số / Vị trí</th>
                  <th className="py-2.5 px-3 font-semibold">Thời gian</th>
                  <th className="py-2.5 px-3 font-semibold">Trạng thái</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visible.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">Chưa có hoạt động phù hợp.</td></tr>}
                {visible.map((act) => {
                  const Icon = getEventIcon(act.type)
                  return (
                    <tr
                      key={act.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-start gap-2.5">
                          <div
                            className={cn(
                              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                              act.status === 'SUCCESS' && 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60',
                              act.status === 'WARNING' && 'bg-amber-50 text-amber-600 dark:bg-amber-950/60',
                              act.status === 'ERROR' && 'bg-red-50 text-red-600 dark:bg-red-950/60',
                              act.status === 'INFO' && 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <div>
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              {act.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {act.description}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {act.licensePlate ? (
                            <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono font-semibold text-slate-800 dark:text-slate-100">
                              {act.licensePlate}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                          {act.slotId && <Badge variant="secondary">{act.slotId}</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatTime(act.timestamp)}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge
                          variant={
                            act.status === 'SUCCESS'
                              ? 'default'
                              : act.status === 'WARNING'
                                ? 'warning'
                                : act.status === 'ERROR'
                                  ? 'danger'
                                  : 'info'
                          }
                        >
                          {act.status === 'SUCCESS'
                            ? 'Thành công'
                            : act.status === 'WARNING'
                              ? 'Cảnh báo'
                              : act.status === 'ERROR'
                                ? 'Lỗi'
                                : 'Thông tin'}
                        </Badge>
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setSelected(act)}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.title}</DialogTitle>
                <DialogDescription>
                  Mã sự kiện: {selected.id} • {formatDateTime(selected.timestamp)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2.5 text-xs">
                <p className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200">
                  {selected.description}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                    <div className="text-slate-500">Loại sự kiện</div>
                    <div className="mt-0.5 font-mono font-semibold">{selected.type}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                    <div className="text-slate-500">Biển số / Vị trí</div>
                    <div className="mt-0.5 font-mono font-semibold">
                      {selected.licensePlate ?? '—'} {selected.slotId ? `(${selected.slotId})` : ''}
                    </div>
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
