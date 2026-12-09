import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { TrafficChartPanel } from '@/components/dashboard/TrafficChartPanel'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { deriveTrafficSeries } from '@/domain/parkingEngine'
import { formatVnd } from '@/lib/utils'
import { useParkingStore } from '@/store/useParkingStore'
import {
  useDashboardSummaryQuery,
  useRevenueAnalyticsQuery,
  useTrafficAnalyticsQuery,
  API_CONFIG,
} from '@/services/apiClient'

export function AnalyticsPage() {
  const sessions = useParkingStore((s) => s.sessions)
  const payments = useParkingStore((s) => s.payments)
  const dateRange = useParkingStore((s) => s.dateRange)
  const setDateRange = useParkingStore((s) => s.setDateRange)

  const { data, error, isLoading } = useDashboardSummaryQuery(dateRange)
  const trafficQuery = useTrafficAnalyticsQuery(dateRange)
  const revenueQuery = useRevenueAnalyticsQuery(dateRange)

  const traffic = API_CONFIG.useMock
    ? deriveTrafficSeries(sessions, payments, dateRange)
    : (data?.traffic ?? []).map((point, idx) => ({
        label: trafficQuery.data?.series[idx]?.label ?? point.label,
        incoming: trafficQuery.data?.series[idx]?.incoming ?? point.incoming,
        outgoing: trafficQuery.data?.series[idx]?.outgoing ?? point.outgoing,
        revenueVnd: revenueQuery.data?.series[idx]?.revenueVnd ?? point.revenueVnd,
      }))

  const slotUsage = (['A01', 'A02', 'A03', 'A04'] as const).map((id) => ({
    slotId: id,
    count:
      !API_CONFIG.useMock && trafficQuery.data
        ? (trafficQuery.data.slotUsage.find((u) => u.slotId === id)?.sessionsCount ?? 0)
        : sessions.filter((s) => s.slotId === id).length,
  }))

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Thống kê &amp; Phân tích</h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Báo cáo lưu lượng phương tiện, doanh thu và tần suất khai thác từng vị trí đỗ
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {error && <p role="alert" className="text-sm text-red-600">{error.message}</p>}
        <TrafficChartPanel data={traffic} range={dateRange} onRangeChange={setDateRange} isLoading={isLoading} />

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Xu hướng doanh thu (VNĐ)</CardTitle>
              <p className="mt-0.5 text-xs text-slate-500">
                Tổng hợp từ các giao dịch đã thanh toán trong cùng khoảng thời gian
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[255px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={traffic} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#CBD5E1" strokeOpacity={0.45} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val) => [formatVnd(Number(val)), 'Doanh thu']}
                    contentStyle={{ borderRadius: 8, fontSize: 12 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenueVnd"
                    stroke="#059669"
                    strokeWidth={2}
                    fill="#059669"
                    fillOpacity={0.14}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tần suất khai thác theo từng vị trí đỗ (A01–A04)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {slotUsage.map((item) => {
              const pct = sessions.length > 0 ? Math.round((item.count / sessions.length) * 100) : 0
              return (
                <div
                  key={item.slotId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4"
                >
                  <div className="font-mono text-xs font-bold text-slate-500">Vị trí {item.slotId}</div>
                  <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                    {item.count} lượt
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-[#059669]" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">{pct}% tổng lưu lượng</div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
