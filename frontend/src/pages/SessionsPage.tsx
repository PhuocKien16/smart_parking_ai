import { useState } from 'react'
import { ArrowUpFromLine } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime, formatDurationMinutes, formatVnd, getMinutesBetween } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

export function SessionsPage() {
  const sessions = useParkingStore((s) => s.sessions)
  const triggerGateRecognition = useParkingStore((s) => s.triggerGateRecognition)
  const [tab, setTab] = useState<'ACTIVE' | 'COMPLETED'>('ACTIVE')

  const activeList = sessions.filter((s) => s.status === 'ACTIVE')
  const completedList = sessions.filter((s) => s.status === 'COMPLETED')
  const rows = tab === 'ACTIVE' ? activeList : completedList.slice(0, 40)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Lượt gửi xe</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Quản lý phiên gửi xe đang hoạt động và các phiên đã hoàn tất (không cho phép trùng phiên)
        </p>
      </div>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <CardTitle>Danh sách phiên gửi xe</CardTitle>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('ACTIVE')}
              className={`rounded-md px-3 py-1 font-medium ${
                tab === 'ACTIVE'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Đang hoạt động ({activeList.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('COMPLETED')}
              className={`rounded-md px-3 py-1 font-medium ${
                tab === 'COMPLETED'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Đã hoàn tất ({completedList.length})
            </button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Mã phiên</th>
                  <th className="py-2.5 px-3">Biển số</th>
                  <th className="py-2.5 px-3">Vị trí</th>
                  <th className="py-2.5 px-3">Giờ vào</th>
                  <th className="py-2.5 px-3">Thời lượng</th>
                  <th className="py-2.5 px-3">Phí dự kiến / thực thu</th>
                  <th className="py-2.5 pl-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-500">Chưa có phiên gửi xe phù hợp.</td></tr>}
                {rows.map((ses) => {
                  const mins =
                    ses.status === 'ACTIVE'
                      ? getMinutesBetween(ses.entryTime)
                      : ses.durationMinutes
                  return (
                    <tr key={ses.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3 font-mono text-slate-500">{ses.id}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                        {ses.licensePlate}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant="secondary">{ses.slotId}</Badge>
                      </td>
                      <td className="py-2.5 px-3">{formatDateTime(ses.entryTime)}</td>
                      <td className="py-2.5 px-3">{formatDurationMinutes(mins)}</td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#059669]">
                        {formatVnd(ses.feeVnd)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        {ses.status === 'ACTIVE' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              triggerGateRecognition({
                                direction: 'EXIT',
                                plateInput: ses.licensePlate,
                              })
                            }
                          >
                            <ArrowUpFromLine className="h-3.5 w-3.5" />
                            Mở cổng ra
                          </Button>
                        ) : (
                          <Badge variant="default">Hoàn tất</Badge>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
