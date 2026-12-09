import { ArrowLeftRight, CheckCircle2, ParkingSquare, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { Card } from '@/components/ui/card'
import type { KpiSummary } from '@/domain/parkingEngine'
import { cn, formatVnd } from '@/lib/utils'

interface KpiCardsProps {
  kpi: KpiSummary
}

function MiniSparkline({ values, stroke }: { values: number[]; stroke: string }) {
  if (!values.length) return null
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const range = Math.max(1, max - min)
  const w = 64
  const h = 24
  const points = values
    .map((v, idx) => {
      const x = (idx / Math.max(1, values.length - 1)) * w
      const y = h - ((v - min) / range) * (h - 4) - 2
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

export function KpiCards({ kpi }: KpiCardsProps) {
  const entriesPositive = kpi.entriesTrendPercent >= 0
  const revenuePositive = kpi.revenueTrendPercent >= 0

  return (
    <section
      aria-label="Chỉ số tổng quan bãi đỗ xe"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* Card 1: Tổng vị trí */}
      <Card className="p-4 hover:shadow-card-hover">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tổng vị trí đỗ xe</p>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {String(kpi.totalSlots).padStart(2, '0')}
            </div>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#059669]">
            <ParkingSquare className="h-[18px] w-[18px]" />
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Sức chứa tối đa (A01–A04)</span>
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Đang đỗ: {kpi.occupiedSlots}
          </span>
        </div>
      </Card>

      {/* Card 2: Vị trí còn trống */}
      <Card className="p-4 hover:shadow-card-hover">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Vị trí còn trống</p>
            <div
              className={cn(
                'mt-1.5 text-2xl font-bold tracking-tight tabular-nums',
                kpi.availableSlots === 0
                  ? 'text-[#DC2626]'
                  : kpi.availableSlots === 1
                    ? 'text-[#D97706]'
                    : 'text-[#059669]',
              )}
            >
              {String(kpi.availableSlots).padStart(2, '0')}
            </div>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#059669]">
            <CheckCircle2 className="h-[18px] w-[18px]" />
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            {kpi.occupancyPercent}% sức chứa khả dụng
          </span>
          <span
            className={cn(
              'font-semibold',
              kpi.availableSlots === 0 ? 'text-[#DC2626]' : 'text-[#059669]',
            )}
          >
            {kpi.availableSlots === 0 ? 'Bãi đầy' : 'Sẵn sàng'}
          </span>
        </div>
      </Card>

      {/* Card 3: Lượt xe hôm nay */}
      <Card className="p-4 hover:shadow-card-hover">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Lượt xe hôm nay</p>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {kpi.todayEntries}
            </div>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#059669]">
            <ArrowLeftRight className="h-[18px] w-[18px]" />
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span
            className={cn(
              'inline-flex items-center gap-1 font-medium',
              entriesPositive ? 'text-[#059669]' : 'text-[#DC2626]',
            )}
          >
            {entriesPositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {entriesPositive ? '+' : ''}
            {kpi.entriesTrendPercent}% so với hôm qua
          </span>
          <MiniSparkline values={kpi.entrySparkline} stroke="#059669" />
        </div>
      </Card>

      {/* Card 4: Doanh thu hôm nay */}
      <Card className="p-4 hover:shadow-card-hover">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Doanh thu hôm nay</p>
            <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatVnd(kpi.todayRevenueVnd)}
            </div>
          </div>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#059669]">
            <Wallet className="h-[18px] w-[18px]" />
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <span
            className={cn(
              'inline-flex items-center gap-1 font-medium',
              revenuePositive ? 'text-[#059669]' : 'text-[#DC2626]',
            )}
          >
            {revenuePositive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            {revenuePositive ? '+' : ''}
            {kpi.revenueTrendPercent}% so với hôm qua
          </span>
          <MiniSparkline values={kpi.revenueSparkline} stroke="#059669" />
        </div>
      </Card>
    </section>
  )
}
