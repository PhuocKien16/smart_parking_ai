import { useState } from 'react'
import { CreditCard, Receipt } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { deriveKpiSummary } from '@/domain/parkingEngine'
import type { PaymentRecord } from '@/domain/types'
import { formatDateTime, formatVnd } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'

export function PaymentsPage() {
  const state = useParkingStore()
  const kpi = deriveKpiSummary(state)
  const [receipt, setReceipt] = useState<PaymentRecord | null>(null)

  const totalRevenueAll = state.payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.amountVnd, 0)

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Quản lý thanh toán</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Đối soát hóa đơn thu phí gắn 1-1 với các lượt gửi xe đã hoàn tất (nhất quán tuyệt đối với KPI doanh thu)
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Doanh thu hôm nay</div>
          <div className="mt-1 text-2xl font-bold text-[#059669]">{formatVnd(kpi.todayRevenueVnd)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Tổng doanh thu (7 ngày)</div>
          <div className="mt-1 text-2xl font-bold">{formatVnd(totalRevenueAll)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Số giao dịch đã thanh toán</div>
          <div className="mt-1 text-2xl font-bold">
            {state.payments.filter((p) => p.status === 'PAID').length}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#059669]" />
            Danh sách giao dịch thanh toán gần nhất
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 pr-3">Mã GD</th>
                  <th className="py-2.5 px-3">Mã phiên</th>
                  <th className="py-2.5 px-3">Biển số</th>
                  <th className="py-2.5 px-3">Phương thức</th>
                  <th className="py-2.5 px-3">Số tiền</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                  <th className="py-2.5 px-3">Thời điểm</th>
                  <th className="py-2.5 pl-3 text-right">Biên lai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.payments.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-500">Chưa có giao dịch thanh toán.</td></tr>}
                {state.payments.slice(0, 35).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 pr-3 font-mono text-slate-500">{p.id}</td>
                    <td className="py-2.5 px-3 font-mono">{p.sessionId}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                      {p.licensePlate}
                    </td>
                    <td className="py-2.5 px-3">
                      {p.method === 'SIMULATED_QR'
                        ? 'QR mô phỏng'
                        : p.method === 'CASH'
                          ? 'Tiền mặt'
                          : 'Vé tháng'}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#059669]">
                      {formatVnd(p.amountVnd)}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant={p.status === 'PAID' ? 'default' : 'warning'}>
                        {p.status === 'PAID' ? 'Đã thanh toán' : 'Chờ thu'}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {p.paidAt ? formatDateTime(p.paidAt) : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setReceipt(p)}>
                        <Receipt className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!receipt} onOpenChange={(open) => !open && setReceipt(null)}>
        <DialogContent>
          {receipt && (
            <>
              <DialogHeader>
                <DialogTitle>Biên lai gửi xe điện tử (Mô phỏng)</DialogTitle>
                <DialogDescription>Mã giao dịch: {receipt.id}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Biển số:</span>
                  <span className="font-bold">{receipt.licensePlate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Vị trí đỗ:</span>
                  <span>{receipt.slotId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Phiên liên kết:</span>
                  <span>{receipt.sessionId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Thời điểm thu:</span>
                  <span>{receipt.paidAt ? formatDateTime(receipt.paidAt) : '—'}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 text-sm font-bold text-[#059669]">
                  <span>Tổng thanh toán:</span>
                  <span>{formatVnd(receipt.amountVnd)}</span>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
