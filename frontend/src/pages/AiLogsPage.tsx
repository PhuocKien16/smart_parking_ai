import { useState } from 'react'
import { BrainCircuit } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime } from '@/lib/utils'
import { API_CONFIG } from '@/services/config'
import { useParkingStore } from '@/store/useParkingStore'

export function AiLogsPage() {
  const alprLogs = useParkingStore((s) => s.alprLogs)
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'NEEDS_REVIEW' | 'FAILED'>('ALL')

  const filtered = alprLogs.filter((l) =>
    statusFilter === 'ALL' ? true : l.status === statusFilter,
  )
  const successCount = alprLogs.filter((l) => l.status === 'SUCCESS').length
  const accuracy = alprLogs.length > 0 ? ((successCount / alprLogs.length) * 100).toFixed(1) : '0.0'
  const avgMs =
    alprLogs.length > 0
      ? Math.round(alprLogs.reduce((sum, l) => sum + l.processingMs, 0) / alprLogs.length)
      : 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Nhật ký AI (ALPR Logs)</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Theo dõi toàn bộ lượt nhận diện thành công và thất bại kèm độ tin cậy &amp; thời gian suy luận
          </p>
        </div>
        <Badge variant={API_CONFIG.useMock ? 'demo' : 'default'}>
          {API_CONFIG.useMock ? 'DEMO DATA' : 'POSTGRESQL LOGS'}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Tổng lượt quét AI</div>
          <div className="mt-1 text-2xl font-bold">{alprLogs.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Tỷ lệ nhận diện thành công</div>
          <div className="mt-1 text-2xl font-bold text-[#059669]">{accuracy}%</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Thời gian xử lý trung bình</div>
          <div className="mt-1 font-mono text-2xl font-bold">{avgMs} ms</div>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <CardTitle className="flex items-center gap-2">
            <BrainCircuit className="h-4 w-4 text-[#059669]" />
            Chi tiết nhật ký nhận diện ({filtered.length})
          </CardTitle>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['ALL', 'SUCCESS', 'NEEDS_REVIEW', 'FAILED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-md border px-2.5 py-1 font-medium ${
                  statusFilter === st
                    ? 'border-[#059669] bg-emerald-50 dark:bg-emerald-950/60 text-[#059669]'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                {st === 'ALL'
                  ? 'Tất cả'
                  : st === 'SUCCESS'
                    ? 'Thành công'
                    : st === 'NEEDS_REVIEW'
                      ? 'Chờ duyệt'
                      : 'Thất bại'}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Mã log</th>
                  <th className="py-2.5 px-3">Biển số</th>
                  <th className="py-2.5 px-3">Hướng</th>
                  <th className="py-2.5 px-3">Độ tin cậy</th>
                  <th className="py-2.5 px-3">Xử lý</th>
                  <th className="py-2.5 px-3">Trạng thái / Ghi chú</th>
                  <th className="py-2.5 pl-3">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-500">Chưa có kết quả nhận diện phù hợp.</td></tr>}
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono text-slate-500">{log.id}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                      {log.licensePlate ?? 'Không đọc được'}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant={log.direction === 'ENTRY' ? 'info' : 'secondary'}>
                        {log.direction}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold">
                      {(log.confidence * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 font-mono">{log.processingMs} ms</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            log.status === 'SUCCESS'
                              ? 'default'
                              : log.status === 'NEEDS_REVIEW'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {log.status === 'SUCCESS'
                            ? 'Thành công'
                            : log.status === 'NEEDS_REVIEW'
                              ? 'Cần duyệt'
                              : 'Thất bại'}
                        </Badge>
                        {log.errorReason && (
                          <span className="text-[11px] text-slate-500">{log.errorReason}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 text-slate-500">{formatDateTime(log.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
