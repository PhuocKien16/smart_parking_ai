import { useState } from 'react'
import { Download, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { formatDateTime, formatDurationMinutes, formatVnd } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

export function HistoryPage() {
  const sessions = useParkingStore((s) => s.sessions)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED'>('ALL')

  const filtered = sessions.filter((s) => {
    const matchQ =
      s.licensePlate.toLowerCase().includes(query.toLowerCase()) ||
      s.slotId.toLowerCase().includes(query.toLowerCase()) ||
      s.id.toLowerCase().includes(query.toLowerCase())
    const matchSt = statusFilter === 'ALL' ? true : s.status === statusFilter
    return matchQ && matchSt
  })

  const exportCsv = () => {
    const header = 'MaPhien,BienSo,ViTri,GioVao,GioRa,ThoiLuongPhut,PhiVND,TrangThai\n'
    const body = filtered
      .map(
        (s) =>
          `${s.id},${s.licensePlate},${s.slotId},${s.entryTime},${s.exitTime ?? ''},${s.durationMinutes},${s.feeVnd},${s.status}`,
      )
      .join('\n')
    const blob = new Blob([`\uFEFF${header}${body}`], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `lich-su-ra-vao-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Lịch sử ra/vào</h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Tra cứu toàn bộ lượt phương tiện đã và đang lưu thông qua cổng chung
          </p>
        </div>
        <Button variant="outline" onClick={exportCsv}>
          <Download className="h-4 w-4" />
          Xuất CSV
        </Button>
      </div>

      <Card>
        <CardHeader className="flex-wrap gap-2">
          <CardTitle>Tổng số bản ghi: {filtered.length}</CardTitle>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm biển số, mã phiên, vị trí..."
                className="pl-8 w-60"
              />
            </div>
            <select
              aria-label="Lọc trạng thái phiên"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'COMPLETED')}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-medium"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="ACTIVE">Đang trong bãi</option>
              <option value="COMPLETED">Đã rời bãi</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Biển số</th>
                  <th className="py-2.5 px-3">Vị trí</th>
                  <th className="py-2.5 px-3">Giờ vào</th>
                  <th className="py-2.5 px-3">Giờ ra</th>
                  <th className="py-2.5 px-3">Thời lượng</th>
                  <th className="py-2.5 px-3">Phí gửi xe</th>
                  <th className="py-2.5 pl-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-500">Chưa có lịch sử gửi xe phù hợp.</td></tr>}
                {filtered.slice(0, 50).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono font-bold text-slate-900 dark:text-white">
                      {s.licensePlate}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant="secondary">{s.slotId}</Badge>
                    </td>
                    <td className="py-2.5 px-3">{formatDateTime(s.entryTime)}</td>
                    <td className="py-2.5 px-3">{s.exitTime ? formatDateTime(s.exitTime) : '—'}</td>
                    <td className="py-2.5 px-3">{formatDurationMinutes(s.durationMinutes)}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold">{formatVnd(s.feeVnd)}</td>
                    <td className="py-2.5 pl-3">
                      <Badge variant={s.status === 'ACTIVE' ? 'info' : 'default'}>
                        {s.status === 'ACTIVE' ? 'Đang đỗ' : 'Đã ra'}
                      </Badge>
                    </td>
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
