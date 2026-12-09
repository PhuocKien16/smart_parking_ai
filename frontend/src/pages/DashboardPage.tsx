import { Calendar } from 'lucide-react'
import { CameraAiPanel } from '@/components/dashboard/CameraAiPanel'
import { DeviceStatusPanel } from '@/components/dashboard/DeviceStatusPanel'
import { KpiCards } from '@/components/dashboard/KpiCards'
import { ParkingLot2D } from '@/components/dashboard/ParkingLot2D'
import { RecentActivityPanel } from '@/components/dashboard/RecentActivityPanel'
import { TrafficChartPanel } from '@/components/dashboard/TrafficChartPanel'
import type { DateRangeFilter } from '@/domain/types'
import { useDashboardSummaryQuery } from '@/services/apiClient'
import { useParkingStore } from '@/store/useParkingStore'

export function DashboardPage() {
  const dateRange = useParkingStore((s) => s.dateRange)
  const setDateRange = useParkingStore((s) => s.setDateRange)
  const { data, isLoading, error, refetch } = useDashboardSummaryQuery(dateRange)

  return (
    <div className="space-y-5">
      {/* Page Heading Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Tổng quan bãi đỗ xe
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Giám sát hoạt động, phương tiện và thiết bị thông minh theo thời gian thực
          </p>
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 shadow-card">
            <Calendar className="h-4 w-4 text-slate-400" />
            <select
              aria-label="Chọn khoảng thời gian thống kê"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
              className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="day" className="dark:bg-slate-900">Hôm nay (theo khung giờ)</option>
              <option value="week" className="dark:bg-slate-900">7 ngày gần đây</option>
              <option value="month" className="dark:bg-slate-900">30 ngày gần đây</option>
            </select>
          </div>
        </div>
      </div>

      {/* Row 1: 4 Primary KPI Cards */}
      {error && <p role="alert" className="text-sm text-red-600">{error.message} <button className="underline" onClick={() => void refetch()}>Thử lại</button></p>}
      {data && <KpiCards kpi={data.kpi} />}

      {/* Row 2: Parking 2D (60%) + Camera AI (40%) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ParkingLot2D />
        </div>
        <div className="lg:col-span-5">
          <CameraAiPanel />
        </div>
      </div>

      {/* Row 3: Traffic Analytics Chart (60%) + Device Monitoring & LCD 1602 (40%) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TrafficChartPanel
            data={data?.traffic ?? []}
            range={dateRange}
            onRangeChange={setDateRange}
            isLoading={isLoading}
          />
        </div>
        <div className="lg:col-span-5">
          <DeviceStatusPanel />
        </div>
      </div>

      {/* Row 4: Recent Activity Section */}
      <RecentActivityPanel />
    </div>
  )
}
