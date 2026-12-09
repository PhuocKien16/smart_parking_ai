import { BarChart3 } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { TrafficPoint } from '@/domain/parkingEngine'
import type { DateRangeFilter } from '@/domain/types'
import { cn, formatVnd } from '@/lib/utils'

interface TrafficChartPanelProps {
  data: TrafficPoint[]
  range: DateRangeFilter
  onRangeChange: (range: DateRangeFilter) => void
  isLoading?: boolean
}

const RANGE_OPTIONS: Array<{ value: DateRangeFilter; label: string }> = [
  { value: 'day', label: 'Ngày' },
  { value: 'week', label: 'Tuần' },
  { value: 'month', label: 'Tháng' },
]

export function TrafficChartPanel({
  data,
  range,
  onRangeChange,
  isLoading = false,
}: TrafficChartPanelProps) {
  const hasTraffic = data.some((d) => d.incoming > 0 || d.outgoing > 0)

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-2">
        <div>
          <CardTitle>Lưu lượng phương tiện</CardTitle>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Thống kê lượt xe vào và xe ra từ dữ liệu phiên gửi xe
          </p>
        </div>

        {/* Day / Week / Month Selector */}
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-0.5">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onRangeChange(opt.value)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                range === opt.value
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="flex-1 pt-2">
        {isLoading ? (
          <div className="flex h-[250px] items-center justify-center">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
          </div>
        ) : !hasTraffic ? (
          <div className="flex h-[250px] flex-col items-center justify-center gap-2 text-center text-slate-400">
            <BarChart3 className="h-8 w-8 opacity-50" />
            <p className="text-xs font-medium">Chưa có dữ liệu phương tiện trong khoảng thời gian này</p>
          </div>
        ) : (
          <div className="h-[255px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#CBD5E1" strokeOpacity={0.45} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null
                    const row = payload[0].payload as TrafficPoint
                    return (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-lg">
                        <div className="mb-1 font-semibold text-slate-900 dark:text-white">{label}</div>
                        <div className="flex items-center justify-between gap-4 text-emerald-600">
                          <span>Xe vào:</span>
                          <span className="font-mono font-bold">{row.incoming} lượt</span>
                        </div>
                        <div className="flex items-center justify-between gap-4 text-slate-500 dark:text-slate-300">
                          <span>Xe ra:</span>
                          <span className="font-mono font-bold">{row.outgoing} lượt</span>
                        </div>
                        <div className="mt-1 border-t border-slate-100 dark:border-slate-800 pt-1 flex items-center justify-between gap-4 text-slate-700 dark:text-slate-200">
                          <span>Doanh thu:</span>
                          <span className="font-mono font-semibold">{formatVnd(row.revenueVnd)}</span>
                        </div>
                      </div>
                    )
                  }}
                />
                <Legend
                  verticalAlign="top"
                  align="left"
                  height={32}
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ paddingBottom: 8 }}
                  formatter={(val) => (
                    <span className="text-xs text-slate-600 dark:text-slate-300">{val}</span>
                  )}
                />
                <Bar
                  dataKey="incoming"
                  name="Xe vào"
                  fill="#059669"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="outgoing"
                  name="Xe ra"
                  fill="#CBD5E1"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
